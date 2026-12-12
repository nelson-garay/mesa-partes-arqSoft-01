/**
 * ConsultaController (T065; ADR-016). Solo dos respuestas de error, siempre con el mismo cuerpo
 * (`problem+json`) y las mismas cabeceras: 401 CONSULTA_NO_AUTORIZADA y 429 CONSULTA_BLOQUEADA. El
 * 429 va SIN `Retry-After` ni `reintentarEn` (el tiempo de cada límite revelaría cuál se alcanzó) y
 * sin eco del código. La clave solo está en el cuerpo de la petición.
 */
import type { Request, RequestHandler, Response } from 'express';
import { responderProblema } from '../../../shared/http/errores.middleware.js';
import type { ConsultarSeguimientoUseCase } from '../application/consultar-seguimiento.use-case.js';
import type { DescargarDocumentoRespuestaUseCase } from '../application/descargar-documento-respuesta.use-case.js';
import type { SeguimientoPublico } from '../domain/seguimiento-publico.js';
import {
  MENSAJE_BLOQUEADO,
  MENSAJE_DOCUMENTO_NO_DISPONIBLE,
  MENSAJE_NO_AUTORIZADO,
} from '../domain/textos-publicos.js';
import { esquemaCredenciales, esquemaDocumentoId } from './consulta.schema.js';

/** Lima es UTC-5 todo el año (sin horario de verano). */
const aIsoLima = (d: Date) =>
  new Date(d.getTime() - 5 * 3_600_000).toISOString().replace('Z', '-05:00');

const aJson = (s: SeguimientoPublico) => ({
  codigo: s.codigo,
  estado: s.estado,
  estadoTexto: s.estadoTexto,
  areaActual: s.areaActual,
  tipoTramite: s.tipoTramite,
  recibidoEn: aIsoLima(s.recibidoEn),
  recorrido: s.recorrido.map((p) => ({ en: aIsoLima(p.en), area: p.area, texto: p.texto })),
  respuestas: s.respuestas.map((r) => ({
    id: r.id,
    area: r.area,
    en: aIsoLima(r.en),
    texto: r.texto,
    documentos: r.documentos,
  })),
});

/** Cabeceras comunes de toda respuesta de consulta (FR-018): nada se guarda ni se filtra por Referer. */
export const cabecerasDeConsulta: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
};

const noAutorizado = (res: Response) =>
  responderProblema(res, 401, 'CONSULTA_NO_AUTORIZADA', MENSAJE_NO_AUTORIZADO);
const bloqueado = (res: Response) =>
  responderProblema(res, 429, 'CONSULTA_BLOQUEADA', MENSAJE_BLOQUEADO);

const credenciales = (req: Request) => esquemaCredenciales.parse(req.body);

export class ConsultaController {
  constructor(
    private readonly d: {
      consultar: ConsultarSeguimientoUseCase;
      descargar: DescargarDocumentoRespuestaUseCase;
    },
  ) {}

  consultar: RequestHandler = async (req, res) => {
    const r = await this.d.consultar.ejecutar({
      ...credenciales(req),
      origen: res.locals.origenConsulta as string,
    });
    if (r.tipo === 'NO_AUTORIZADO') return noAutorizado(res);
    if (r.tipo === 'BLOQUEADO') return bloqueado(res);
    res.status(200).json(aJson(r.seguimiento));
  };

  descargar: RequestHandler = async (req, res) => {
    const documentoId = esquemaDocumentoId.catch('').parse(req.params.documentoId);
    const r = await this.d.descargar.ejecutar({
      ...credenciales(req),
      origen: res.locals.origenConsulta as string,
      documentoId,
    });
    if (r.tipo === 'NO_AUTORIZADO') return noAutorizado(res);
    if (r.tipo === 'BLOQUEADO') return bloqueado(res);
    if (r.tipo === 'ALTERADO') {
      return responderProblema(
        res,
        502,
        'DOCUMENTO_NO_DISPONIBLE',
        MENSAJE_DOCUMENTO_NO_DISPONIBLE,
      );
    }
    const ascii = r.nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res
      .status(200)
      .type(r.tipoMime)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(r.nombre)}`,
      )
      .send(r.contenido);
  };
}
