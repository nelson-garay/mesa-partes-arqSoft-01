/**
 * RecepcionController (T089, T104): las rutas del personal. Todas pasan antes por la autenticación
 * y por `requerirRol('OPERADOR_MESA_PARTES')`, así que `req.usuario` existe. El actor de los
 * eventos sale de la sesión (el adaptador de historial lo toma del contexto de la petición).
 */
import { unlink } from 'node:fs/promises';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { DatosInvalidosError, NoAutenticadoError } from '../../../shared/errores.js';
import type { ConsultarCargoUseCase } from '../application/consultar-cargo.use-case.js';
import type { ConsultarBandejaUseCase } from '../application/consultar-bandeja.use-case.js';
import type { ConsultarExpedienteUseCase } from '../application/consultar-expediente.use-case.js';
import type { DescargarDocumentoUseCase } from '../application/descargar-documento.use-case.js';
import type { MarcarRevisadoUseCase } from '../application/marcar-revisado.use-case.js';
import type { ReenviarCargoUseCase } from '../application/reenviar-cargo.use-case.js';
import type { GenerarCargoUseCase } from '../application/generar-cargo.use-case.js';
import type {
  OperadorEnSesion,
  RegistrarPresencialUseCase,
} from '../application/registrar-presencial.use-case.js';
import type { SubirAdjuntoUseCase } from '../application/subir-adjunto.use-case.js';
import { aCargoJson } from './cargo.mapper.js';
import {
  esquemaCampoAdjuntoPersonal,
  type esquemaFiltrosBandeja,
  type RegistroPresencialEntrada,
} from './recepcion.schema.js';
import type { ArchivoSubido } from './subida.middleware.js';

export interface DependenciasControladorRecepcion {
  subirAdjunto: SubirAdjuntoUseCase;
  registrarPresencial: RegistrarPresencialUseCase;
  consultarCargo: Pick<ConsultarCargoUseCase, 'datos'>;
  generarCargo: GenerarCargoUseCase;
  consultarBandeja: ConsultarBandejaUseCase;
  consultarExpediente: ConsultarExpedienteUseCase;
  descargarDocumento: DescargarDocumentoUseCase;
  marcarRevisado: MarcarRevisadoUseCase;
  reenviarCargo: ReenviarCargoUseCase;
}

/** El usuario de la sesión; si falta, la autenticación no corrió (nunca debería ocurrir). */
export function operadorDe(req: Request): OperadorEnSesion {
  const u = req.usuario;
  if (!u) throw new NoAutenticadoError();
  return {
    id: u.id,
    nombreUsuario: u.nombreUsuario,
    rol: u.rol,
    areaId: u.areaId,
    areaNombre: u.areaNombre,
  };
}

const parametros = <T>(res: Response) => (res.locals.validado as { params: T }).params;

export class RecepcionController {
  constructor(private readonly d: DependenciasControladorRecepcion) {}

  subirAdjunto = async (req: Request, res: Response): Promise<void> => {
    const operador = operadorDe(req);
    const archivo = res.locals.archivoSubido as ArchivoSubido;
    const campos = esquemaCampoAdjuntoPersonal.safeParse(req.body);
    if (!campos.success) {
      await unlink(archivo.path).catch(() => undefined);
      throw new DatosInvalidosError(
        'clase',
        'Indique la clase del adjunto: SOLICITUD, DOCUMENTO, VOUCHER o DIGITALIZADO.',
      );
    }
    const a = await this.d.subirAdjunto.ejecutar({
      id: archivo.id,
      dueno: { tipo: 'USUARIO', id: operador.id },
      clase: campos.data.clase,
      nombreOriginal: archivo.originalname,
    });
    res.status(201).json({
      id: a.id,
      clase: a.clase,
      nombre: a.nombreOriginal,
      tipo: a.tipoMime,
      tamanoBytes: a.tamanoBytes,
      huella: a.sha256.toString('hex'),
      expiraEn: a.expiraEn.toISOString(),
    });
  };

  registrarPresencial = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as RegistroPresencialEntrada;
    const a = cuerpo.administrado;
    const resultado = await this.d.registrarPresencial.ejecutar({
      usuario: operadorDe(req),
      claveIdempotencia: res.locals.claveIdempotencia as string,
      ingreso:
        'tipoTramiteId' in cuerpo.ingreso
          ? { tipoTramiteId: cuerpo.ingreso.tipoTramiteId }
          : {
              fueraDelCatalogo: {
                clase: cuerpo.ingreso.claseDocumento,
                asunto: cuerpo.ingreso.asunto,
              },
            },
      administrado: {
        tipoDocumento: a.tipoDocumento,
        numeroDocumento: a.numeroDocumento,
        nombres: a.nombres,
        apellidos: a.apellidos,
        ...(a.correo ? { correo: a.correo } : {}),
        ...(a.telefono ? { telefono: a.telefono } : {}),
        ...(a.entidad ? { razonSocial: a.entidad.razonSocial, ruc: a.entidad.ruc } : {}),
      },
      adjuntoIds: cuerpo.adjuntos,
    });
    const cargo = aCargoJson(await this.d.consultarCargo.datos(resultado.expediente.id));
    if (resultado.repetido) {
      res.status(200).json(cargo);
      return;
    }
    res
      .status(201)
      .location(`/api/v1/recepcion/expedientes/${cargo.id}`)
      .json({ ...cargo, claveConsulta: resultado.claveConsulta });
  };

  cargoConClave = async (req: Request, res: Response): Promise<void> => {
    const { id } = parametros<{ id: string }>(res);
    const { claveConsulta } = req.body as { claveConsulta: string };
    enviarPdf(res, await this.d.generarCargo.conClave(id, claveConsulta));
  };

  bandeja = async (_req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaFiltrosBandeja> };
    const { tamanoPagina, ...resto } = query;
    const r = await this.d.consultarBandeja.ejecutar({
      ...resto,
      ...(tamanoPagina ? { tamano: tamanoPagina } : {}),
    });
    res.status(200).json({
      total: r.total,
      elementos: r.elementos.map((e) => ({
        id: e.id,
        codigo: e.codigo,
        canal: e.canal,
        recibidoEn: e.recibidoEn.toISOString(),
        tipoTramite: e.tipoTramite,
        claseDocumento: e.claseDocumento,
        administrado: e.administrado,
        revisado: e.revisado,
        derivado: e.derivado,
      })),
    });
  };

  detalle = async (req: Request, res: Response): Promise<void> => {
    const { id } = parametros<{ id: string }>(res);
    const {
      expediente: c,
      revisadoPor,
      envios,
      documentosDisponibles,
    } = await this.d.consultarExpediente.ejecutar(id, operadorDe(req).areaId);
    const a = c.administrado;
    res.status(200).json({
      ...aCargoJson(c),
      datosAdministrado: {
        tipoDocumento: a.tipoDocumento,
        numeroDocumento: a.numeroDocumento,
        nombres: a.nombres,
        apellidos: a.apellidos,
        correo: a.correo ?? null,
        correoVerificado: a.correoVerificado ?? false,
        telefono: a.telefono ?? null,
        razonSocial: a.razonSocial ?? null,
        ruc: a.ruc ?? null,
      },
      revision:
        c.canal === 'VIRTUAL'
          ? {
              revisado: Boolean(c.revisadoEn),
              revisadoEn: c.revisadoEn ? c.revisadoEn.toISOString() : null,
              revisadoPor,
            }
          : null,
      derivado: Boolean(c.derivadoEn),
      derivadoEn: c.derivadoEn ? c.derivadoEn.toISOString() : null,
      documentosDisponibles,
      envios: envios.map((e) => ({
        id: e.id,
        estado: e.estado,
        intentos: e.intentos,
        ultimoError: e.ultimoError,
        causa: e.causa,
        creadoEn: e.creadoEn.toISOString(),
        enviadoEn: e.enviadoEn ? e.enviadoEn.toISOString() : null,
        fallidoEn: e.fallidoEn ? e.fallidoEn.toISOString() : null,
        incluyeClave: e.incluyeClave,
      })),
    });
  };

  descargarDocumento = async (req: Request, res: Response): Promise<void> => {
    const { id, documentoId } = parametros<{ id: string; documentoId: string }>(res);
    const d = await this.d.descargarDocumento.ejecutar({
      expedienteId: id,
      documentoId,
      areaId: operadorDe(req).areaId,
    });
    // El nombre lo eligió el administrado: va codificado y nunca se interpreta como carpeta.
    const nombre = d.nombre.replace(/["\\]/g, '_');
    res
      .status(200)
      .type(d.tipoMime)
      .setHeader('Cache-Control', 'no-store')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Digest', `sha-256=${d.sha256.toString('base64')}`)
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(nombre)}"; filename*=UTF-8''${encodeURIComponent(d.nombre)}`,
      )
      .send(d.contenido);
  };

  marcarRevisado = async (req: Request, res: Response): Promise<void> => {
    const { id } = parametros<{ id: string }>(res);
    await this.d.marcarRevisado.ejecutar({ id, usuarioId: operadorDe(req).id });
    res.status(204).end();
  };

  reenviar = async (_req: Request, res: Response): Promise<void> => {
    const { id, envioId } = parametros<{ id: string; envioId: string }>(res);
    const r = await this.d.reenviarCargo.ejecutar({ expedienteId: id, envioId });
    res.status(202).json({
      id: r.envioId,
      estado: 'PENDIENTE',
      intentos: 0,
      ultimoError: null,
      causa: null,
      creadoEn: new Date().toISOString(),
      enviadoEn: null,
      fallidoEn: null,
      incluyeClave: false,
    });
  };

  reimprimirCargo = async (_req: Request, res: Response): Promise<void> => {
    const { id } = parametros<{ id: string }>(res);
    enviarPdf(res, await this.d.generarCargo.reimprimir(id));
  };
}

function enviarPdf(res: Response, pdf: Buffer): void {
  res
    .status(200)
    .type('application/pdf')
    .setHeader('Cache-Control', 'no-store')
    .setHeader('Content-Disposition', 'attachment; filename="cargo-de-recepcion.pdf"')
    .send(pdf);
}
