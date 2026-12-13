/**
 * Quién puede observar (FR-001, FR-003, FR-004, FR-005; ADR-027). Copia de `PoliticaRespuesta`: el
 * mismo criterio de competencia (el área con una derivación de ATENCIÓN recibida; D-03 sigue
 * [PENDIENTE]), más «ya hay una vigente». Se evalúa con el bloqueo por expediente ya tomado.
 */
import {
  ExpedienteArchivadoError,
  ObservacionYaVigenteError,
  SinCompetenciaObservacionError,
} from '../../../shared/errores.js';
import type { EstadoParaActuar } from './compuerta-expediente.port.js';

export type MotivoNoPuedeObservar =
  | 'ROL_SIN_PERMISO'
  | 'SOLO_CONOCIMIENTO'
  | 'SIN_ATENCION_VIGENTE'
  | 'EXPEDIENTE_ARCHIVADO'
  | 'OBSERVACION_YA_VIGENTE';

const ROLES_QUE_OBSERVAN = ['USUARIO_AREA', 'DIRECCION_GENERAL'];

const MENSAJES: Record<'ROL_SIN_PERMISO' | 'SOLO_CONOCIMIENTO' | 'SIN_ATENCION_VIGENTE', string> = {
  ROL_SIN_PERMISO: 'Su rol no puede observar expedientes.',
  SOLO_CONOCIMIENTO: 'Su área tiene este expediente solo para conocimiento: no puede observarlo.',
  SIN_ATENCION_VIGENTE:
    'Su área no tiene la atención vigente de este expediente (confirme su recepción si está pendiente).',
};

export class PoliticaObservacion {
  /**
   * Orden: rol → competencia → archivado → ya vigente. Un área sin competencia recibe 403 aunque el
   * expediente esté archivado o tenga una vigente, para no revelarle su estado.
   */
  motivoNoPuede(
    usuario: { rol: string },
    estado: EstadoParaActuar,
    contexto: { yaHayVigente: boolean },
  ): MotivoNoPuedeObservar | null {
    if (!ROLES_QUE_OBSERVAN.includes(usuario.rol)) return 'ROL_SIN_PERMISO';
    if (!estado.atencionVigente) {
      return estado.soloConocimiento ? 'SOLO_CONOCIMIENTO' : 'SIN_ATENCION_VIGENTE';
    }
    if (estado.archivado) return 'EXPEDIENTE_ARCHIVADO';
    return contexto.yaHayVigente ? 'OBSERVACION_YA_VIGENTE' : null;
  }

  exigirPuedeObservar(
    usuario: { rol: string },
    estado: EstadoParaActuar,
    contexto: { yaHayVigente: boolean },
  ): void {
    const motivo = this.motivoNoPuede(usuario, estado, contexto);
    if (motivo === null) return;
    if (motivo === 'EXPEDIENTE_ARCHIVADO') throw new ExpedienteArchivadoError();
    if (motivo === 'OBSERVACION_YA_VIGENTE') throw new ObservacionYaVigenteError();
    throw new SinCompetenciaObservacionError(motivo, MENSAJES[motivo]);
  }
}
