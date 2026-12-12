/**
 * RespuestasController (T031): preparación, subida de documentos, registrar y listar respuestas
 * y descargar un documento de respuesta. Las rutas pasan antes por la autenticación y por
 * `requerirRol`.
 */
import type { Request, Response } from 'express';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { DescargarDocumentoRespuestaUseCase } from '../application/descargar-documento-respuesta.use-case.js';
import type { AvisoVista } from '../application/estado-aviso.js';
import type { ListarRespuestasUseCase } from '../application/listar-respuestas.use-case.js';
import type { PrepararRespuestaUseCase } from '../application/preparar-respuesta.use-case.js';
import type {
  RegistrarRespuestaUseCase,
  ResultadoRegistrarRespuesta,
} from '../application/registrar-respuesta.use-case.js';
import type { SubirDocumentoRespuestaUseCase } from '../application/subir-documento-respuesta.use-case.js';
import type { DocumentoRespuesta } from '../domain/documento-respuesta.js';
import type { Respuesta } from '../domain/respuesta.js';
import type { NuevaRespuestaEntrada } from './respuestas.schema.js';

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

/** contracts/openapi.yaml › RespuestaDelArea. */
const respuestaJson = (
  r: Respuesta,
  documentos: DocumentoRespuesta[],
  aviso: AvisoVista,
  responsable: string,
) => ({
  id: r.id,
  expedienteId: r.expedienteId,
  corrigeId: r.corrigeId,
  area: r.areaNombre,
  responsable,
  registradaEn: r.registradaEn.toISOString(),
  texto: r.texto,
  documentos: documentos.map((d) => ({
    id: d.id,
    nombre: d.nombreOriginal,
    tipoMime: d.tipoMime,
    tamanoBytes: d.tamanoBytes,
  })),
  aviso: avisoJson(aviso),
});

export class RespuestasController {
  constructor(
    private readonly d: {
      preparar: PrepararRespuestaUseCase;
      subirDocumento: SubirDocumentoRespuestaUseCase;
      registrar: RegistrarRespuestaUseCase;
      listar: ListarRespuestasUseCase;
      descargarDocumento: DescargarDocumentoRespuestaUseCase;
    },
  ) {}

  preparacion = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    res.status(200).json(await this.d.preparar.ejecutar(expedienteId, usuarioDe(req)));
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

  registrar = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    const cuerpo = req.body as NuevaRespuestaEntrada;
    const usuario = usuarioDe(req);
    const r: ResultadoRegistrarRespuesta = await this.d.registrar.ejecutar({
      expedienteId,
      usuario,
      claveIdempotencia: res.locals.claveIdempotencia as string,
      texto: cuerpo.texto,
      adjuntoIds: cuerpo.adjuntos ?? [],
      corrigeId: cuerpo.corrigeId ?? null,
    });
    res
      .status(r.repetida ? 200 : 201)
      .json(respuestaJson(r.respuesta, r.documentos, r.aviso, usuario.nombreUsuario));
  };

  listar = async (req: Request, res: Response): Promise<void> => {
    const { expedienteId } = validado<{ params: { expedienteId: string } }>(res).params;
    const lista = await this.d.listar.ejecutar(expedienteId, usuarioDe(req));
    res
      .status(200)
      .json(lista.map((x) => respuestaJson(x.respuesta, x.documentos, x.aviso, x.responsable)));
  };

  descargarDocumento = async (req: Request, res: Response): Promise<void> => {
    const p = validado<{
      params: { expedienteId: string; respuestaId: string; documentoId: string };
    }>(res).params;
    const d = await this.d.descargarDocumento.ejecutar({ ...p, usuario: usuarioDe(req) });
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
}
