/**
 * DerivacionController (T073, T102, T124, T143): preparación, derivar y devolver (con Idempotency-Key),
 * subida del documento y, desde la historia 2, la bandeja del área, la recepción, el expediente
 * visto desde el área y las descargas. Las rutas pasan antes por la autenticación y por `requerirRol`.
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { ArchivoVista } from '../application/archivo-vista.js';
import type { ArchivarExpedienteUseCase } from '../application/archivar-expediente.use-case.js';
import type { ConsultarArchivadosUseCase } from '../application/consultar-archivados.use-case.js';
import type { PrepararArchivoUseCase } from '../application/preparar-archivo.use-case.js';
import type { ConfirmarRecepcionUseCase } from '../application/confirmar-recepcion.use-case.js';
import type {
  ConsultarBandejaUseCase,
  ItemBandejaArea,
} from '../application/consultar-bandeja.use-case.js';
import type { ConsultarDerivacionUseCase } from '../application/consultar-derivacion.use-case.js';
import type {
  ConsultarEnviadosUseCase,
  ItemEnviado,
} from '../application/consultar-enviados.use-case.js';
import type {
  ConsultarExpedienteAreaUseCase,
  ExpedienteVistoPorArea,
} from '../application/consultar-expediente-area.use-case.js';
import type { ConsultarRecorridoUseCase } from '../application/consultar-recorrido.use-case.js';
import type { DevolverDerivacionUseCase } from '../application/devolver-derivacion.use-case.js';
import type { DescargarDocumentoAreaUseCase } from '../application/descargar-documento-area.use-case.js';
import type { DescargarDocumentoDerivacionUseCase } from '../application/descargar-documento-derivacion.use-case.js';
import type { DerivacionVista } from '../application/derivar-expediente.command.js';
import type { DerivarExpedienteUseCase } from '../application/derivar-expediente.use-case.js';
import type { PrepararDerivacionUseCase } from '../application/preparar-derivacion.use-case.js';
import type { SubirDocumentoDerivacionUseCase } from '../application/subir-documento-derivacion.use-case.js';
import type { ArchivoDescargado } from '../domain/consulta-expedientes.port.js';
import type {
  ArchivarEntrada,
  DerivarEntrada,
  DevolverEntrada,
  FiltrosArchivadosEntrada,
  FiltrosBandejaAreaEntrada,
  FiltrosEnviadosEntrada,
} from './derivacion.schema.js';

function usuarioDe(req: Request) {
  const u = req.usuario;
  if (!u) throw new NoAutenticadoError();
  return { id: u.id, nombreUsuario: u.nombreUsuario, rol: u.rol, areaId: u.areaId };
}

const validado = <T>(res: Response) => res.locals.validado as T;
const expedienteDe = (res: Response) =>
  validado<{ params: { expedienteId: string } }>(res).params.expedienteId;
const derivacionDe = (res: Response) =>
  validado<{ params: { derivacionId: string } }>(res).params.derivacionId;

const aJson = (d: DerivacionVista) => ({
  id: d.id,
  operacionId: d.operacionId,
  expedienteId: d.expedienteId,
  expedienteCodigo: d.expedienteCodigo,
  areaOrigen: d.areaOrigen,
  areaDestino: d.areaDestino,
  responsable: d.responsable,
  creadaEn: d.creadaEn.toISOString(),
  indicaciones: d.indicaciones,
  finalidad: d.finalidad,
  esDevolucion: d.esDevolucion,
  devuelveId: d.devuelveId,
  derivaDesdeId: d.derivaDesdeId,
  estado: d.estado,
  recibida: d.recibida ? { en: d.recibida.en.toISOString(), por: d.recibida.por } : null,
  cerrada: d.cerrada ? { ...d.cerrada, en: d.cerrada.en.toISOString() } : null,
  documento: d.documento,
});

/** contracts/openapi.yaml › ItemBandejaArea. */
const itemJson = (d: ItemBandejaArea) => ({
  ...aJson(d),
  tipoTramite: d.tipoTramite,
  claseDocumento: d.claseDocumento,
  administrado: d.administrado,
});

/** contracts/openapi.yaml › Derivacion, con el motivo si fue devuelta (FR-031). */
const enviadoJson = (d: ItemEnviado) => ({
  ...aJson(d),
  tipoTramite: d.tipoTramite,
  claseDocumento: d.claseDocumento,
  motivoDevolucion: d.motivoDevolucion,
});

/** contracts/openapi.yaml › ArchivoDelExpediente. */
const archivoJson = (a: ArchivoVista) => ({
  expedienteId: a.expedienteId,
  archivadoEn: a.archivadoEn.toISOString(),
  area: a.area,
  archivadoPor: a.archivadoPor,
  titulo: a.titulo,
  motivo: a.motivo,
});

/** contracts/openapi.yaml › DetalleParaArea. */
const detalleJson = (
  e: ExpedienteVistoPorArea,
  vigentes: DerivacionVista[],
  archivo: ArchivoVista | null,
) => {
  const a = e.administrado;
  return {
    expedienteId: e.id,
    codigo: e.codigo,
    canal: e.canal,
    recibidoEn: e.recibidoEn.toISOString(),
    fechaPresentacion: e.fechaPresentacion,
    tipoTramite: e.condiciones?.nombreTipo ?? null,
    condiciones: e.condiciones
      ? { ...e.condiciones, gratuito: Number(e.condiciones.costo) === 0 }
      : null,
    claseDocumento: e.claseDocumento,
    asunto: e.asunto,
    ...(e.sinVoucher === undefined ? {} : { sinVoucher: e.sinVoucher }),
    administrado: {
      tipoDocumento: a.tipoDocumento,
      numeroDocumento: a.numeroDocumento,
      nombres: a.nombres,
      apellidos: a.apellidos,
      ...(a.correo ? { correo: a.correo } : {}),
      ...(a.telefono ? { telefono: a.telefono } : {}),
      ...(a.razonSocial && a.ruc ? { entidad: { razonSocial: a.razonSocial, ruc: a.ruc } } : {}),
    },
    documentos: e.documentos.map((d) => ({
      id: d.id,
      clase: d.clase,
      nombre: d.nombreOriginal,
      tipo: d.tipoMime,
      tamanoBytes: d.tamanoBytes,
      huella: d.sha256.toString('hex'),
      incorporadoEn: d.incorporadoEn.toISOString(),
    })),
    derivacionesVigentes: vigentes.map(aJson),
    // 005: nulo, o el acto de archivo; un expediente archivado es de solo lectura (RN-04).
    archivo: archivo ? archivoJson(archivo) : null,
  };
};

/** Como en Recepción: huella en Digest, nombre codificado y nada en caché. */
function enviarArchivo(res: Response, d: ArchivoDescargado): void {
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
}

export class DerivacionController {
  constructor(
    private readonly d: {
      preparar: PrepararDerivacionUseCase;
      derivar: DerivarExpedienteUseCase;
      subirDocumento: SubirDocumentoDerivacionUseCase;
      bandeja: ConsultarBandejaUseCase;
      confirmarRecepcion: ConfirmarRecepcionUseCase;
      devolver: DevolverDerivacionUseCase;
      consultarDerivacion: ConsultarDerivacionUseCase;
      consultarExpediente: ConsultarExpedienteAreaUseCase;
      enviados: ConsultarEnviadosUseCase;
      recorrido: ConsultarRecorridoUseCase;
      descargarDocumento: DescargarDocumentoAreaUseCase;
      descargarDocumentoDerivacion: DescargarDocumentoDerivacionUseCase;
      prepararArchivo: PrepararArchivoUseCase;
      archivar: ArchivarExpedienteUseCase;
      archivados: ConsultarArchivadosUseCase;
    },
  ) {}

  preparacion = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.d.preparar.ejecutar(expedienteDe(res), usuarioDe(req)));
  };

  derivar = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as DerivarEntrada;
    const r = await this.d.derivar.ejecutar({
      expedienteId: expedienteDe(res),
      usuario: usuarioDe(req),
      claveIdempotencia: res.locals.claveIdempotencia as string,
      destinos: cuerpo.destinos,
      ...(cuerpo.desdeDerivacionId ? { desdeDerivacionId: cuerpo.desdeDerivacionId } : {}),
      ...(cuerpo.documentoTemporalId ? { documentoTemporalId: cuerpo.documentoTemporalId } : {}),
    });
    res.status(r.repetida ? 200 : 201).json({
      operacionId: r.operacionId,
      derivaciones: r.derivaciones.map(aJson),
      cerrada: r.cerrada ? aJson(r.cerrada) : null,
    });
  };

  subirAdjunto = async (req: Request, res: Response): Promise<void> => {
    const archivo = res.locals.archivoSubido as { id: string; originalname: string };
    const a = await this.d.subirDocumento.ejecutar(
      { id: archivo.id, nombreOriginal: archivo.originalname },
      usuarioDe(req).id,
    );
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

  bandeja = async (req: Request, res: Response): Promise<void> => {
    const { tamanoPagina, ...resto } = validado<{ query: FiltrosBandejaAreaEntrada }>(res).query;
    const r = await this.d.bandeja.ejecutar({
      usuario: usuarioDe(req),
      filtros: {
        vista: resto.vista,
        pagina: resto.pagina,
        tamano: tamanoPagina,
        ...(resto.estado ? { estado: resto.estado } : {}),
        ...(resto.finalidad ? { finalidad: resto.finalidad } : {}),
        ...(resto.desde ? { desde: resto.desde } : {}),
        ...(resto.hasta ? { hasta: resto.hasta } : {}),
        ...(resto.codigo ? { codigo: resto.codigo } : {}),
      },
    });
    res.status(200).json({ total: r.total, elementos: r.elementos.map(itemJson) });
  };

  enviados = async (req: Request, res: Response): Promise<void> => {
    const { tamanoPagina, ...resto } = validado<{ query: FiltrosEnviadosEntrada }>(res).query;
    const r = await this.d.enviados.ejecutar({
      usuario: usuarioDe(req),
      filtros: {
        pagina: resto.pagina,
        tamano: tamanoPagina,
        ...(resto.estado ? { estado: resto.estado } : {}),
        ...(resto.desde ? { desde: resto.desde } : {}),
        ...(resto.hasta ? { hasta: resto.hasta } : {}),
        ...(resto.codigo ? { codigo: resto.codigo } : {}),
      },
    });
    res.status(200).json({ total: r.total, elementos: r.elementos.map(enviadoJson) });
  };

  recorrido = async (req: Request, res: Response): Promise<void> => {
    const r = await this.d.recorrido.ejecutar({
      expedienteId: expedienteDe(res),
      usuario: usuarioDe(req),
    });
    res
      .status(200)
      .json({ codigo: r.codigo, completo: r.completo, derivaciones: r.derivaciones.map(aJson) });
  };

  verDerivacion = async (req: Request, res: Response): Promise<void> => {
    const d = await this.d.consultarDerivacion.ejecutar({
      derivacionId: derivacionDe(res),
      usuario: usuarioDe(req),
    });
    res.status(200).json(aJson(d));
  };

  confirmarRecepcion = async (req: Request, res: Response): Promise<void> => {
    const d = await this.d.confirmarRecepcion.ejecutar({
      derivacionId: derivacionDe(res),
      usuario: usuarioDe(req),
    });
    res.status(200).json(aJson(d));
  };

  devolver = async (req: Request, res: Response): Promise<void> => {
    const r = await this.d.devolver.ejecutar({
      derivacionId: derivacionDe(res),
      usuario: usuarioDe(req),
      claveIdempotencia: res.locals.claveIdempotencia as string,
      motivo: (req.body as DevolverEntrada).motivo,
    });
    res.status(r.repetida ? 200 : 201).json({
      operacionId: r.operacionId,
      derivaciones: r.derivaciones.map(aJson),
      cerrada: aJson(r.cerrada),
    });
  };

  expediente = async (req: Request, res: Response): Promise<void> => {
    const r = await this.d.consultarExpediente.ejecutar({
      expedienteId: expedienteDe(res),
      usuario: usuarioDe(req),
    });
    res.status(200).json(detalleJson(r.expediente, r.derivacionesVigentes, r.archivo));
  };

  descargarDocumento = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId, documentoId } = validado<{
      params: { expedienteId: string; documentoId: string };
    }>(res).params;
    enviarArchivo(
      res,
      await this.d.descargarDocumento.ejecutar({
        expedienteId,
        documentoId,
        usuario: usuarioDe(req),
      }),
    );
  };

  descargarDocumentoDerivacion = async (req: Request, res: Response): Promise<void> => {
    const { operacionId } = validado<{ params: { operacionId: string } }>(res).params;
    enviarArchivo(
      res,
      await this.d.descargarDocumentoDerivacion.ejecutar({ operacionId, usuario: usuarioDe(req) }),
    );
  };

  // ---- 005 · Archivo (T093)

  prepararArchivo = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.d.prepararArchivo.ejecutar(expedienteDe(res), usuarioDe(req)));
  };

  archivar = async (req: Request, res: Response): Promise<void> => {
    const r = await this.d.archivar.ejecutar({
      expedienteId: expedienteDe(res),
      usuario: usuarioDe(req),
      motivo: (req.body as ArchivarEntrada).motivo,
    });
    res.status(r.repetida ? 200 : 201).json(archivoJson(r.archivo));
  };

  archivados = async (req: Request, res: Response): Promise<void> => {
    const { tamanoPagina, ...resto } = validado<{ query: FiltrosArchivadosEntrada }>(res).query;
    const r = await this.d.archivados.ejecutar({
      usuario: usuarioDe(req),
      filtros: {
        pagina: resto.pagina,
        tamano: tamanoPagina,
        ...(resto.desde ? { desde: resto.desde } : {}),
        ...(resto.hasta ? { hasta: resto.hasta } : {}),
        ...(resto.codigo ? { codigo: resto.codigo } : {}),
      },
    });
    res.status(200).json({
      total: r.total,
      pagina: resto.pagina,
      tamanoPagina,
      items: r.elementos.map((e) => ({
        expedienteId: e.expedienteId,
        codigo: e.codigo,
        tipoTramite: e.tipoTramite,
        administrado: e.administrado,
        archivadoEn: e.archivadoEn.toISOString(),
        area: e.area,
        archivadoPor: e.archivadoPor,
      })),
    });
  };
}
