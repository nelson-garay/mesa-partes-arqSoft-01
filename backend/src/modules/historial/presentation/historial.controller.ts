/**
 * HistorialController (T081): traduce HTTP a los casos de uso de la verificación de integridad y
 * arma las respuestas Verificacion del contrato (las secuencias, como números).
 */
import type { Request, Response } from 'express';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UsuarioEnSesion } from '../../../shared/http/sesion.js';
import type { RevisarAlertaUseCase } from '../application/revisar-alerta.use-case.js';
import type { SolicitarVerificacionUseCase } from '../application/solicitar-verificacion.use-case.js';
import type { AlertaIntegridad } from '../domain/alerta-integridad.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import type { VerificacionIntegridad } from '../domain/verificacion-integridad.js';
import { esquemaId } from './historial.schema.js';

const aNumero = (valor: bigint | null) => (valor === null ? null : Number(valor));

/** contracts/openapi.yaml › Verificacion */
export function aVerificacionJson(v: VerificacionIntegridad) {
  return {
    id: v.id,
    origen: v.origen,
    estado: v.estado,
    iniciadaEn: v.iniciadaEn?.toISOString() ?? null,
    finalizadaEn: v.finalizadaEn?.toISOString() ?? null,
    eventosVerificados: v.eventosVerificados,
    primeraSecuenciaAfectada: aNumero(v.primeraSecuenciaAfectada),
  };
}

/** contracts/openapi.yaml › AlertaIntegridad */
export function aAlertaJson(a: AlertaIntegridad) {
  return {
    id: a.id,
    verificacionId: a.verificacionId,
    creadaEn: a.creadaEn.toISOString(),
    estado: a.estado,
    primeraSecuenciaAfectada: aNumero(a.primeraSecuenciaAfectada),
    hallazgos: a.hallazgos,
  };
}

function usuarioDe(req: Request): UsuarioEnSesion {
  if (!req.usuario) throw new Error('La ruta requiere el middleware de autenticación');
  return req.usuario;
}

function idDe(req: Request, recurso: string): string {
  const resultado = esquemaId.safeParse(req.params);
  if (!resultado.success) throw new NoEncontradoError(`${recurso} no existe.`);
  return resultado.data.id;
}

export class HistorialController {
  constructor(
    private readonly solicitar: SolicitarVerificacionUseCase,
    private readonly revisar: RevisarAlertaUseCase,
    private readonly verificaciones: Pick<RepositorioVerificaciones, 'obtener'>,
  ) {}

  solicitarVerificacion = async (req: Request, res: Response): Promise<void> => {
    const v = await this.solicitar.ejecutar({ usuarioId: usuarioDe(req).id });
    res.status(202).location(`/api/v1/historial/verificaciones/${v.id}`).json(aVerificacionJson(v));
  };

  obtenerVerificacion = async (req: Request, res: Response): Promise<void> => {
    const v = await this.verificaciones.obtener(idDe(req, 'La verificación'));
    if (!v) throw new NoEncontradoError('La verificación no existe.');
    res.json(aVerificacionJson(v));
  };

  revisarAlerta = async (req: Request, res: Response): Promise<void> => {
    const usuario = usuarioDe(req);
    await this.revisar.ejecutar({
      alertaId: idDe(req, 'La alerta de integridad'),
      actor: {
        tipo: 'USUARIO',
        id: usuario.id,
        nombreUsuario: usuario.nombreUsuario,
        rol: usuario.rol,
        areaId: usuario.areaId,
        areaNombre: usuario.areaNombre,
      },
    });
    res.status(204).end();
  };
}
