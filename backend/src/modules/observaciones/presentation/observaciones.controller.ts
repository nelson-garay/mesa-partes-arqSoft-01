/**
 * ObservacionesController: preparación, registrar y listar observaciones. Las rutas pasan antes por la
 * autenticación y por `requerirRol` (Mesa de Partes nunca observa, FR-003).
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { AvisoVista } from '../application/estado-aviso.js';
import type { DescargarDocumentoSubsanacionUseCase } from '../application/descargar-documento-subsanacion.js';
import type {
  DocumentoListado,
  ListarObservacionesUseCase,
} from '../application/listar-observaciones.js';
import type { PrepararObservacionUseCase } from '../application/preparar-observacion.js';
import type { RegistrarObservacionUseCase } from '../application/registrar-observacion.js';
import type { Observacion } from '../domain/observacion.js';
import type { NuevaObservacionEntrada } from './observaciones.schema.js';

function usuarioDe(req: Request) {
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

const validado = <T>(res: Response) => res.locals.validado as T;

const avisoJson = (a: AvisoVista) => ({
  estado: a.estado,
  ...(a.intentos === undefined ? {} : { intentos: a.intentos }),
  ...(a.enviadoEn === undefined ? {} : { enviadoEn: a.enviadoEn?.toISOString() ?? null }),
});

/** contracts/openapi.yaml › Observacion. */
const observacionJson = (o: Observacion, aviso: AvisoVista) => ({
  id: o.id,
  expedienteId: o.expedienteId,
  numero: o.numero,
  motivo: o.motivo,
  area: o.areaNombre,
  registradaEn: o.registradaEn.toISOString(),
  aviso: avisoJson(aviso),
});

/** contracts/openapi.yaml › DocumentoDeSubsanacion. */
const documentoJson = (d: DocumentoListado) => ({
  id: d.id,
  orden: d.orden,
  accion: d.accion,
  clase: d.clase,
  nombre: d.nombreOriginal,
  tipoMime: d.tipoMime,
  tamanoBytes: d.tamanoBytes,
  incorporadoEn: d.incorporadoEn.toISOString(),
  huella: d.sha256.toString('hex'),
  reemplaza: d.reemplaza,
});

export class ObservacionesController {
  constructor(
    private readonly d: {
      preparar: PrepararObservacionUseCase;
      registrar: RegistrarObservacionUseCase;
      listar: ListarObservacionesUseCase;
      descargar: DescargarDocumentoSubsanacionUseCase;
    },
  ) {}

  preparacion = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    res.status(200).json(await this.d.preparar.ejecutar(expedienteId, usuarioDe(req)));
  };

  registrar = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    const cuerpo = req.body as NuevaObservacionEntrada;
    const r = await this.d.registrar.ejecutar({
      expedienteId,
      usuario: usuarioDe(req),
      claveIdempotencia: res.locals.claveIdempotencia as string,
      motivo: cuerpo.motivo,
    });
    res.status(r.repetida ? 200 : 201).json(observacionJson(r.observacion, r.aviso));
  };

  listar = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    const lista = await this.d.listar.ejecutar(expedienteId, usuarioDe(req));
    res.status(200).json({
      observaciones: lista.map((x) => ({
        ...observacionJson(x.observacion, x.aviso),
        vigente: x.vigente,
        subsanacion: x.subsanacion
          ? {
              id: x.subsanacion.id,
              recibidaEn: x.subsanacion.recibidaEn.toISOString(),
              documentos: x.subsanacion.documentos.map(documentoJson),
            }
          : null,
      })),
    });
  };

  descargar = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId, subsanacionId, documentoId } = validado<{
      params: { expedienteId: string; subsanacionId: string; documentoId: string };
    }>(res).params;
    const archivo = await this.d.descargar.ejecutar({
      expedienteId,
      subsanacionId,
      documentoId,
      usuario: usuarioDe(req),
    });
    const ascii = archivo.nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res
      .status(200)
      .type(archivo.tipoMime)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(archivo.nombre)}`,
      )
      .send(archivo.contenido);
  };
}
