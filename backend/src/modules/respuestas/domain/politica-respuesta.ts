/**
 * Quién puede responder (T020; FR-001, H1-E4, H1-E5, H1-E9). Valor inicial de la regla de
 * competencia (configurable, [PENDIENTE] D-03): el área con una derivación de ATENCIÓN recibida
 * sobre el expediente. Se evalúa con el bloqueo por expediente ya tomado (research D11).
 */
import { ExpedienteArchivadoError, SinCompetenciaRespuestaError } from '../../../shared/errores.js';
import type { EstadoParaActuar } from './compuerta-expediente.port.js';

export type MotivoNoPuedeResponder =
  'ROL_SIN_PERMISO' | 'SOLO_CONOCIMIENTO' | 'SIN_ATENCION_VIGENTE' | 'EXPEDIENTE_ARCHIVADO';

const ROLES_QUE_RESPONDEN = ['USUARIO_AREA', 'DIRECCION_GENERAL'];

const MENSAJES: Record<Exclude<MotivoNoPuedeResponder, 'EXPEDIENTE_ARCHIVADO'>, string> = {
  ROL_SIN_PERMISO: 'Su rol no puede responder expedientes.',
  SOLO_CONOCIMIENTO: 'Su área tiene este expediente solo para conocimiento: no puede responderlo.',
  SIN_ATENCION_VIGENTE:
    'Su área no tiene la atención vigente de este expediente (confirme su recepción si está pendiente).',
};

export class PoliticaRespuesta {
  /**
   * Orden: rol → competencia → archivado. Un área sin competencia recibe 403 aunque el
   * expediente esté archivado, para no revelarle su estado.
   */
  motivoNoPuede(usuario: { rol: string }, estado: EstadoParaActuar): MotivoNoPuedeResponder | null {
    if (!ROLES_QUE_RESPONDEN.includes(usuario.rol)) return 'ROL_SIN_PERMISO';
    if (!estado.atencionVigente) {
      return estado.soloConocimiento ? 'SOLO_CONOCIMIENTO' : 'SIN_ATENCION_VIGENTE';
    }
    return estado.archivado ? 'EXPEDIENTE_ARCHIVADO' : null;
  }

  exigirPuedeResponder(usuario: { rol: string }, estado: EstadoParaActuar): void {
    const motivo = this.motivoNoPuede(usuario, estado);
    if (motivo === null) return;
    if (motivo === 'EXPEDIENTE_ARCHIVADO') throw new ExpedienteArchivadoError();
    throw new SinCompetenciaRespuestaError(motivo, MENSAJES[motivo]);
  }
}
