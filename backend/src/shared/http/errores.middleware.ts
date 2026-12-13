/**
 * Traducción de errores a problem+json (T036, RFC 9457; contracts/openapi.yaml › Problema).
 * Los errores inesperados responden 500 sin revelar su mensaje y se registran en el log.
 */
import type { ErrorRequestHandler, Response } from 'express';
import type { Logger } from 'pino';
import {
  AccesoDenegadoError,
  ArchivoRechazadoError,
  AuditoriaNoDisponibleError,
  CargaMuyGrandeError,
  ConflictoVersionError,
  CodigoVerificacionError,
  ContrasenaRechazadaError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  DemasiadasPeticionesError,
  DocumentoAlteradoError,
  ErrorDelSistema,
  FaltaIdempotencyKeyError,
  EnvioInvalidoError,
  FiltroNoPermitidoError,
  FaltaIfMatchError,
  NoAutenticadoError,
  NoEncontradoError,
  ReglaNegocioError,
  RequisitoFaltanteError,
} from '../errores.js';

const TITULOS: Record<number, string> = {
  400: 'Entrada inválida',
  401: 'No autenticado',
  403: 'Acceso denegado',
  404: 'No encontrado',
  409: 'Conflicto con una regla de negocio',
  412: 'El registro fue modificado',
  413: 'La petición es demasiado grande',
  422: 'No se puede procesar',
  428: 'Falta la versión del registro',
  429: 'Demasiadas peticiones',
  500: 'Error interno',
  503: 'Servicio no disponible',
};

export function responderProblema(
  res: Response,
  status: number,
  codigo: string,
  detail: string,
  extra: Record<string, unknown> = {},
): void {
  res
    .status(status)
    .type('application/problem+json')
    .json({
      type: `urn:mesa-partes:problema:${codigo.toLowerCase()}`,
      title: TITULOS[status] ?? 'Error',
      status,
      detail,
      codigo,
      ...extra,
    });
}

function estadoHttp(error: ErrorDelSistema): number {
  if (error instanceof DatosInvalidosError) return 400;
  if (error instanceof FiltroNoPermitidoError) return 400;
  if (error instanceof EnvioInvalidoError) return 400;
  if (error instanceof NoAutenticadoError) return 401;
  if (error instanceof AccesoDenegadoError) return 403;
  if (error instanceof NoEncontradoError) return 404;
  if (error instanceof ReglaNegocioError) return 409;
  if (error instanceof ConflictoVersionError) return 412;
  if (error instanceof ContrasenaRechazadaError) return 422;
  if (error instanceof CodigoVerificacionError) return 422;
  if (error instanceof DemasiadasPeticionesError) return 429;
  if (error instanceof FaltaIdempotencyKeyError) return 428;
  if (error instanceof ArchivoRechazadoError) return 422;
  if (error instanceof RequisitoFaltanteError) return 422;
  if (error instanceof CargaMuyGrandeError) return 413;
  if (error instanceof DocumentoAlteradoError) return 500;
  if (error instanceof FaltaIfMatchError) return 428;
  if (error instanceof AuditoriaNoDisponibleError) return 503;
  return 500;
}

export function manejadorErrores(logger?: Pick<Logger, 'error'>): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ErrorDelSistema) {
      const extra: Record<string, unknown> = {};
      if (error instanceof DatosInvalidosError) extra.errores = error.errores;
      if (error instanceof ContrasenaRechazadaError) {
        extra.motivos = error.motivos;
        extra.minimo = error.minimo;
      }
      if (error instanceof ReglaNegocioError && error.detalle) extra.detalle = error.detalle;
      if (error instanceof DerivacionCambioEstadoError) extra.estadoActual = error.estadoActual;
      if (error instanceof ArchivoRechazadoError) {
        extra.motivo = error.motivo;
        if (error.entrada) extra.entrada = error.entrada;
      }
      if (error instanceof CodigoVerificacionError)
        extra.intentosRestantes = error.intentosRestantes;
      if (error instanceof DemasiadasPeticionesError) {
        extra.reintentarEn = error.reintentarEn.toISOString();
        res.setHeader(
          'Retry-After',
          String(Math.max(1, Math.ceil((error.reintentarEn.getTime() - Date.now()) / 1000))),
        );
      }
      if (error instanceof CargaMuyGrandeError) {
        extra.motivo = error.codigo;
        extra.maximoMb = error.maximoMb;
      }
      if (error instanceof DocumentoAlteradoError) {
        logger?.error(
          { ruta: error.ruta, faltante: error.faltante },
          'Documento alterado o faltante',
        );
      }
      responderProblema(res, estadoHttp(error), error.codigo, error.message, extra);
      return;
    }

    // Errores de express.json(): JSON mal formado o cuerpo demasiado grande.
    const conEstado = error as { status?: number; type?: string };
    if (conEstado.type === 'entity.parse.failed') {
      responderProblema(
        res,
        400,
        'ENTRADA_INVALIDA',
        'El cuerpo de la petición no es un JSON válido.',
      );
      return;
    }
    if (conEstado.type === 'entity.too.large') {
      responderProblema(
        res,
        413,
        'PETICION_MUY_GRANDE',
        'El cuerpo de la petición es demasiado grande.',
      );
      return;
    }

    logger?.error({ err: error }, 'Error no controlado');
    responderProblema(
      res,
      500,
      'ERROR_INTERNO',
      'Ocurrió un error inesperado. Intente nuevamente.',
    );
  };
}
