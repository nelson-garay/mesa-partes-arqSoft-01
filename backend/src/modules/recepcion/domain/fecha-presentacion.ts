/**
 * Fecha de presentación (T048; FR-015, research D9; data-model.md › expediente.fecha_presentacion,
 * expediente.regla_fecha_presentacion). El modo vigente está PENDIENTE de D-01 (Director).
 *
 * Interpretación de SIGUIENTE_DIA_HABIL (pendiente de validación junto con D-01): la fecha es la
 * del primer momento de atención en o después de la recepción. Dentro del horario de un día
 * hábil, el mismo día; antes de abrir un día hábil, ese mismo día; después del cierre o en un
 * día no hábil, el siguiente día hábil.
 */
import type { CalendarioInstitucional } from './calendario.port.js';

export type ModoFechaPresentacion = 'MISMA_FECHA' | 'SIGUIENTE_DIA_HABIL';
export type CanalIngreso = 'VIRTUAL' | 'PRESENCIAL';

const ZONA = 'America/Lima';
const partesLima = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});
const DIA_SEMANA: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function enLima(instante: Date) {
  const p = Object.fromEntries(partesLima.formatToParts(instante).map((x) => [x.type, x.value]));
  return {
    fecha: `${p.year}-${p.month}-${p.day}`,
    hora: `${p.hour}:${p.minute}`,
    diaSemana: DIA_SEMANA[p.weekday!]!,
  };
}

/** AAAA-MM-DD de un instante en America/Lima. */
export const fechaEnLima = (instante: Date): string => enLima(instante).fecha;
/** Año de un instante en America/Lima (el del código del expediente). */
export const anioEnLima = (instante: Date): number => Number(enLima(instante).fecha.slice(0, 4));

/** Día siguiente de una fecha AAAA-MM-DD (aritmética de calendario, sin zona horaria). */
function diaSiguiente(fecha: string): { fecha: string; diaSemana: number } {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const dia = d.getUTCDay();
  return { fecha: d.toISOString().slice(0, 10), diaSemana: dia === 0 ? 7 : dia };
}

export class CalculadoraFechaPresentacion {
  constructor(
    private readonly modo: ModoFechaPresentacion,
    private readonly calendario: CalendarioInstitucional,
  ) {}

  calcular(recibidoEn: Date, canal: CanalIngreso): { fecha: string; regla: ModoFechaPresentacion } {
    const local = enLima(recibidoEn);
    // El presencial se recibe en horario: siempre la fecha de recepción (research D9).
    if (this.modo === 'MISMA_FECHA' || canal === 'PRESENCIAL') {
      return { fecha: local.fecha, regla: 'MISMA_FECHA' };
    }
    const { horario } = this.calendario;
    const habil = (fecha: string, diaSemana: number) =>
      horario.dias.includes(diaSemana) && !this.calendario.esNoHabil(fecha);

    if (habil(local.fecha, local.diaSemana) && local.hora < horario.fin) {
      return { fecha: local.fecha, regla: 'SIGUIENTE_DIA_HABIL' };
    }
    let actual = { fecha: local.fecha, diaSemana: local.diaSemana };
    for (let i = 0; i < 366; i += 1) {
      actual = diaSiguiente(actual.fecha);
      if (habil(actual.fecha, actual.diaSemana)) {
        return { fecha: actual.fecha, regla: 'SIGUIENTE_DIA_HABIL' };
      }
    }
    throw new Error(
      'No hay ningún día hábil en el próximo año: revise el calendario institucional',
    );
  }
}
