// Escenario de las pruebas de integración de Respuestas (005): un ingreso derivado a un área que ya
// recibió la atención, con la sesión de su personal.
import { randomUUID } from 'node:crypto';
import { confirmarRecepcion, crearArea, type SesionDePersonal } from '../soporte/personal.js';
import { iniciarEscenario } from '../derivacion/soporte.js';

export async function iniciarEscenarioRespuestas() {
  const e = await iniciarEscenario();

  /** Un ingreso derivado para ATENCION al área `destino`, con la recepción ya confirmada. */
  async function expedienteEnAtencion(): Promise<{
    expedienteId: string;
    derivacionId: string;
    secretaria: SesionDePersonal;
  }> {
    const expedienteId = await e.ingreso();
    const { derivacionId } = await e.derivarA(expedienteId, e.destino, 'ATENCION');
    const secretaria = await e.personalDe(e.destino);
    const recibida = await confirmarRecepcion(secretaria, derivacionId);
    if (recibida.status !== 200) throw new Error(`Confirmar respondió ${recibida.status}`);
    return { expedienteId, derivacionId, secretaria };
  }

  return {
    ...e,
    expedienteEnAtencion,
    nuevaClave: () => randomUUID(),
    areaNueva: () => crearArea(e.base),
  };
}

export type EscenarioRespuestas = Awaited<ReturnType<typeof iniciarEscenarioRespuestas>>;
