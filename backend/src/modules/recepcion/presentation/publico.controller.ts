/**
 * PublicoController (T076; research D6, D8, D12). NUNCA lee `req.sesion` ni `usuarioActual()`: la
 * cookie del personal puede llegar a estas rutas, pero aquí no existe (los eventos llevan el actor
 * ANONIMO o ADMINISTRADO que arma el caso de uso).
 */
import { unlink } from 'node:fs/promises';
import type { Request, Response } from 'express';
import { DatosInvalidosError } from '../../../shared/errores.js';
import type { ConfirmarCodigoUseCase } from '../application/confirmar-codigo.use-case.js';
import type { ConsultarCargoUseCase } from '../application/consultar-cargo.use-case.js';
import type { TipoTramitePublico } from '../application/listar-tipos-publicos.js';
import type { PresentarVirtualUseCase } from '../application/presentar-virtual.use-case.js';
import type { SolicitarCodigoUseCase } from '../application/solicitar-codigo.use-case.js';
import type { SubirAdjuntoUseCase } from '../application/subir-adjunto.use-case.js';
import type { AvisoDatos } from '../domain/aviso-datos.js';
import { aCargoJson } from './cargo.mapper.js';
import {
  esquemaCampoAdjuntoPublico,
  type PresentacionVirtualEntrada,
} from './publico.schema.js';
import type { ArchivoSubido } from './subida.middleware.js';

export interface DependenciasControladorPublico {
  aviso: AvisoDatos;
  listarTipos: () => Promise<TipoTramitePublico[]>;
  solicitarCodigo: SolicitarCodigoUseCase;
  confirmarCodigo: ConfirmarCodigoUseCase;
  subirAdjunto: SubirAdjuntoUseCase;
  presentar: PresentarVirtualUseCase;
  consultarCargo: ConsultarCargoUseCase;
}

export class PublicoController {
  constructor(private readonly d: DependenciasControladorPublico) {}

  aviso = (_req: Request, res: Response): void => {
    res.json(this.d.aviso);
  };

  tiposTramite = async (_req: Request, res: Response): Promise<void> => {
    res.json(await this.d.listarTipos());
  };

  solicitarCodigo = async (req: Request, res: Response): Promise<void> => {
    const { correo } = req.body as { correo: string };
    const r = await this.d.solicitarCodigo.ejecutar({ correo, ip: req.ip ?? '0.0.0.0' });
    res.status(202).json({ id: r.id, codigoExpiraEn: r.codigoExpiraEn.toISOString() });
  };

  confirmarCodigo = async (req: Request, res: Response): Promise<void> => {
    const { codigoVerificacion } = req.body as { codigoVerificacion: string };
    const r = await this.d.confirmarCodigo.ejecutar({
      id: (res.locals.validado as { params: { id: string } }).params.id,
      codigo: codigoVerificacion,
    });
    res.json({ tokenEnvio: r.tokenEnvio, tokenExpiraEn: r.tokenExpiraEn.toISOString() });
  };

  subirAdjunto = async (req: Request, res: Response): Promise<void> => {
    const archivo = res.locals.archivoSubido as ArchivoSubido;
    const campos = esquemaCampoAdjuntoPublico.safeParse(req.body);
    if (!campos.success) {
      // El archivo ya está escrito: si la forma no es válida, no debe quedar nada.
      await unlink(archivo.path).catch(() => undefined);
      throw new DatosInvalidosError(
        'clase',
        'Indique la clase del adjunto: SOLICITUD, DOCUMENTO o VOUCHER.',
      );
    }
    const a = await this.d.subirAdjunto.ejecutar({
      id: archivo.id,
      dueno: { tipo: 'TOKEN', tokenHash: res.locals.tokenHash as Buffer },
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

  presentar = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as PresentacionVirtualEntrada;
    const a = cuerpo.administrado;
    const resultado = await this.d.presentar.ejecutar({
      tokenEnvio: String(req.headers['x-token-envio']),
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
      // El correo que llegue en el formulario se ignora: se usa el verificado (research D6).
      administrado: {
        tipoDocumento: a.tipoDocumento,
        numeroDocumento: a.numeroDocumento,
        nombres: a.nombres,
        apellidos: a.apellidos,
        ...(a.telefono ? { telefono: a.telefono } : {}),
        ...(a.entidad ? { razonSocial: a.entidad.razonSocial, ruc: a.entidad.ruc } : {}),
      },
      adjuntoIds: cuerpo.adjuntos,
    });
    const cargo = aCargoJson(await this.d.consultarCargo.datos(resultado.expediente.id));
    if (resultado.repetido) {
      // Ya se entregó la clave: no se vuelve a mostrar (FR-017).
      res.status(200).json(cargo);
      return;
    }
    res
      .status(201)
      .location(`/api/v1/publico/expedientes/${cargo.id}`)
      .json({ ...cargo, claveConsulta: resultado.claveConsulta });
  };

  cargoPdf = async (req: Request, res: Response): Promise<void> => {
    const { id } = (res.locals.validado as { params: { id: string } }).params;
    const { claveConsulta } = req.body as { claveConsulta: string };
    const pdf = await this.d.consultarCargo.pdfConClave(id, claveConsulta);
    res
      .status(200)
      .type('application/pdf')
      .setHeader('Cache-Control', 'no-store')
      .setHeader('Content-Disposition', 'attachment; filename="cargo-de-recepcion.pdf"')
      .send(pdf);
  };
}
