/**
 * ConsultaController (T065; ADR-016). Solo dos respuestas de error, siempre con el mismo cuerpo
 * (`problem+json`) y las mismas cabeceras: 401 CONSULTA_NO_AUTORIZADA y 429 CONSULTA_BLOQUEADA. El
 * 429 va SIN `Retry-After` ni `reintentarEn` (el tiempo de cada límite revelaría cuál se alcanzó) y
 * sin eco del código. La clave solo está en el cuerpo de la petición.
 */
import type { Request, RequestHandler, Response } from 'express';
import { responderProblema } from '../../../shared/http/errores.middleware.js';
import type { ConsultarSeguimientoUseCase } from '../application/consultar-seguimiento.use-case.js';
import type { ResultadoDeAutenticacion } from '../application/autenticador-consulta.js';
import type { DescargarDocumentoRespuestaUseCase } from '../application/descargar-documento-respuesta.use-case.js';
import type { SubsanarUseCase } from '../application/subsanar.use-case.js';
import type { SeguimientoPublico } from '../domain/seguimiento-publico.js';
import {
  MENSAJE_BLOQUEADO,
  MENSAJE_DOCUMENTO_NO_DISPONIBLE,
  MENSAJE_NO_AUTORIZADO,
} from '../domain/textos-publicos.js';
import {
  esquemaCredenciales,
  esquemaDeclaraciones,
  esquemaDocumentoId,
} from './consulta.schema.js';
import { DatosInvalidosError } from '../../../shared/errores.js';
import type { ArchivoSubido } from '../../recepcion/index.js';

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
  // 004: ausente si no hay una observación vigente (FR-015); sin huella ni datos del personal.
  ...(s.observacion
    ? {
        observacion: {
          desde: aIsoLima(s.observacion.desde),
          motivo: s.observacion.motivo,
          documentos: s.observacion.documentos.map((d) => ({
            id: d.id,
            nombre: d.nombre,
            clase: d.clase,
            presentadoEn: aIsoLima(d.presentadoEn),
          })),
        },
      }
    : {}),
});

/** Cabeceras comunes de toda respuesta de consulta (FR-018): nada se guarda ni se filtra por Referer. */
/** Cuerpo de las respuestas `401` y `429` de la consulta, reutilizado por la subsanación (SC-007). */
export const responderNoAutenticado = (res: Response, motivo: 'DENEGADO' | 'BLOQUEADO') =>
  motivo === 'BLOQUEADO'
    ? responderProblema(res, 429, 'CONSULTA_BLOQUEADA', MENSAJE_BLOQUEADO)
    : responderProblema(res, 401, 'CONSULTA_NO_AUTORIZADA', MENSAJE_NO_AUTORIZADO);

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
      /** 004: sin él, la ruta de subsanación no se monta. */
      subsanar?: SubsanarUseCase;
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

  /**
   * POST /publico/seguimiento/subsanacion. El gancho de la subida ya autenticó (antes de escribir el
   * primer archivo) y dejó el resultado en `res.locals`; aquí solo se arma la subsanación. Si algo falla
   * antes de entregarla al caso de uso, se quitan los temporales (ADR-026, punto 6).
   */
  subsanar: RequestHandler = async (req, res) => {
    const caso = this.d.subsanar;
    if (!caso) throw new Error('La subsanación no está habilitada');
    const archivos = (res.locals.archivosSubidos ?? []) as ArchivoSubido[];
    const recibidos = archivos.map((a) => ({
      id: a.id,
      nombreOriginal: a.originalname,
      sha256: a.sha256,
    }));
    try {
      const auth = res.locals.autenticacionSubsanacion as ResultadoDeAutenticacion | undefined;
      if (auth?.tipo !== 'ACIERTO') throw new Error('La subsanación llegó sin autenticar');
      const resultado = await caso.ejecutar({
        expediente: { id: auth.expediente.id, codigo: auth.expediente.codigo },
        claveIdempotencia: res.locals.claveIdempotencia as string,
        declaraciones: declaracionesDe(req.body),
        archivos: recibidos,
      });
      res.status(resultado.repetida ? 200 : 201).json({
        codigo: auth.expediente.codigo,
        recibidaEn: aIsoLima(resultado.recibidaEn),
        documentos: resultado.documentos,
      });
    } catch (error) {
      await caso.descartar(recibidos);
      throw error;
    }
  };
}

function declaracionesDe(cuerpo: unknown) {
  const crudo = (cuerpo as { declaraciones?: unknown } | undefined)?.declaraciones;
  let valor: unknown;
  try {
    valor = typeof crudo === 'string' ? JSON.parse(crudo) : undefined;
  } catch {
    valor = undefined;
  }
  const r = esquemaDeclaraciones.safeParse(valor);
  if (!r.success) {
    throw new DatosInvalidosError(
      'declaraciones',
      'Envíe un arreglo JSON con una declaración por archivo.',
    );
  }
  return r.data;
}
