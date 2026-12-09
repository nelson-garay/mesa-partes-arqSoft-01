/**
 * PrepararDerivacionUseCase (T069, T120, T141; FR-001 a FR-003, historias 1, 3 y 4): lo que necesita el
 * diálogo de derivar. Para Mesa de Partes es el ingreso, o la devolución recibida si el expediente ya se derivó; para un área, la derivación suya desde la
 * que se deriva (`desdeDerivacionId`) o el motivo por el que no puede. Solo lee: no registra eventos ni cambia nada. `personalActivo` alimenta el aviso de área
 * sin personal (propuesta, pendiente de validación).
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import { FINALIDADES } from '../domain/finalidad.js';
import type { MotivoNoPuedeDerivar, PoliticaDerivacion } from '../domain/politica-derivacion.js';
import type { ResumenExpediente } from '../domain/resumen-expediente.js';

export class PrepararDerivacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'vigentesDeArea'>;
      expedientes: Pick<ConsultaExpedientes, 'obtener'>;
      areas: Pick<ConsultaAreas, 'obtener' | 'listarActivas'>;
      personal: Pick<ConsultaPersonal, 'activosPorArea'>;
      politica: PoliticaDerivacion;
    },
  ) {}

  async ejecutar(expedienteId: string, usuario: { rol: string; areaId: string }) {
    const e = await this.deps.expedientes.obtener(expedienteId);
    if (!e) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    // El operador prepara el ingreso; cualquier otro rol, la derivación desde su área.
    const delIngreso = usuario.rol === 'OPERADOR_MESA_PARTES';
    const { motivo, desdeId } = await this.motivo(e, usuario, delIngreso);
    const activas = (await this.deps.areas.listarActivas()).filter((a) => a.id !== usuario.areaId);
    const personal = await this.deps.personal.activosPorArea(activas.map((a) => a.id));
    return {
      expedienteId: e.id,
      codigo: e.codigo,
      puedeDerivar: motivo === null,
      motivoNoPuede: motivo,
      desdeDerivacionId: desdeId,
      esIngreso: !e.derivadoEn,
      // La sugerencia y la revisión son del ingreso (FR-002, FR-032).
      revisionPendiente: delIngreso && e.canal === 'VIRTUAL' && !e.revisadoEn,
      ...(delIngreso ? await this.sugerencia(e) : { areaSugerida: null, avisoSugerencia: null }),
      admiteVariosDestinos: false,
      finalidadesPermitidas: [...FINALIDADES],
      areasActivas: activas.map((a) => ({ ...a, personalActivo: personal.get(a.id) ?? 0 })),
    };
  }

  private async motivo(
    e: ResumenExpediente,
    usuario: { rol: string; areaId: string },
    delIngreso: boolean,
  ): Promise<{ motivo: MotivoNoPuedeDerivar | null; desdeId: string | null }> {
    const { politica, repositorio } = this.deps;
    // Un ingreso ya derivado solo se vuelve a derivar desde una devolución recibida (H4-E3).
    if (delIngreso && !e.derivadoEn) {
      return { motivo: politica.motivoNoPuedeDerivar(usuario, e), desdeId: null };
    }
    const vigentes = await repositorio.vigentesDeArea(e.id, usuario.areaId);
    return delIngreso
      ? politica.motivoNoPuedeDerivarDevolucion(vigentes)
      : politica.motivoNoPuedeDerivarDesdeArea(usuario, vigentes);
  }

  private async sugerencia(e: ResumenExpediente) {
    if (!e.areaDestinoId) {
      return { areaSugerida: null, avisoSugerencia: 'SIN_SUGERENCIA_FUERA_DE_CATALOGO' as const };
    }
    const area = await this.deps.areas.obtener(e.areaDestinoId);
    if (!area?.activa) {
      return { areaSugerida: null, avisoSugerencia: 'AREA_SUGERIDA_INACTIVA' as const };
    }
    return { areaSugerida: { id: area.id, nombre: area.nombre }, avisoSugerencia: null };
  }
}
