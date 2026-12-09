/**
 * DerivacionController (T073): preparación, derivar (con Idempotency-Key) y subida del documento.
 * Las rutas pasan antes por la autenticación y por `requerirRol`.
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { DerivacionVista } from '../application/derivar-expediente.command.js';
import type { DerivarExpedienteUseCase } from '../application/derivar-expediente.use-case.js';
import type { PrepararDerivacionUseCase } from '../application/preparar-derivacion.use-case.js';
import type { SubirDocumentoDerivacionUseCase } from '../application/subir-documento-derivacion.use-case.js';
import type { DerivarEntrada } from './derivacion.schema.js';

function usuarioDe(req: Request) {
  const u = req.usuario;
  if (!u) throw new NoAutenticadoError();
  return { id: u.id, nombreUsuario: u.nombreUsuario, rol: u.rol, areaId: u.areaId };
}

const expedienteDe = (res: Response) =>
  (res.locals.validado as { params: { expedienteId: string } }).params.expedienteId;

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

export class DerivacionController {
  constructor(
    private readonly d: {
      preparar: PrepararDerivacionUseCase;
      derivar: DerivarExpedienteUseCase;
      subirDocumento: SubirDocumentoDerivacionUseCase;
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
    res
      .status(r.repetida ? 200 : 201)
      .json({ operacionId: r.operacionId, derivaciones: r.derivaciones.map(aJson) });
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
}
