/**
 * Periodo del reporte (T007; data-model › Periodo; research D7; aprobación G): un día, un mes o un año
 * de calendario de Lima, con su rango semiabierto [desde, hasta). Las fechas son de calendario, sin
 * zona: la base de datos las convierte a instantes con `AT TIME ZONE 'America/Lima'`. No depende del
 * reloj ni de ningún módulo.
 */
import { DatosInvalidosError } from '../../../shared/errores.js';

export type TipoPeriodo = 'DIA' | 'MES' | 'ANIO';

export const TIPOS_DE_PERIODO: readonly TipoPeriodo[] = ['DIA', 'MES', 'ANIO'];

export const ANIO_MINIMO = 2000;
export const ANIO_MAXIMO = 2100;

export interface Periodo {
  tipo: TipoPeriodo;
  /** `AAAA-MM-DD`, `AAAA-MM` o `AAAA`, según el tipo. */
  valor: string;
  /** Fecha de calendario `AAAA-MM-DD`, incluida. */
  desde: string;
  /** Fecha de calendario `AAAA-MM-DD`, excluida (inicio del periodo siguiente). */
  hasta: string;
}

/** Lima es UTC−5 todo el año (sin horario de verano). */
const DESFASE_LIMA_HORAS = 5;

// Solo dígitos ASCII y sin relleno: `\d` de JavaScript ya es ASCII, y `$` sin `m` no admite `\n`.
const FORMATOS: Record<TipoPeriodo, RegExp> = {
  DIA: /^(\d{4})-(\d{2})-(\d{2})$/,
  MES: /^(\d{4})-(\d{2})$/,
  ANIO: /^(\d{4})$/,
};

const AYUDA: Record<TipoPeriodo, string> = {
  DIA: 'Use el formato AAAA-MM-DD.',
  MES: 'Use el formato AAAA-MM.',
  ANIO: 'Use el formato AAAA.',
};

const invalido = (mensaje: string) => new DatosInvalidosError('valor', mensaje);

const dosDigitos = (n: number) => String(n).padStart(2, '0');
const fecha = (anio: number, mes: number, dia: number) =>
  `${String(anio).padStart(4, '0')}-${dosDigitos(mes)}-${dosDigitos(dia)}`;

/** Días del mes (febrero bisiesto incluido), con aritmética de calendario sin zona. */
function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Construye el periodo o falla con `DatosInvalidosError` (400) sobre el campo `valor`. */
export function crearPeriodo(tipo: TipoPeriodo, valor: string): Periodo {
  const formato = FORMATOS[tipo];
  if (!formato) throw new DatosInvalidosError('periodo', 'El tipo de periodo no es válido.');
  const partes = formato.exec(valor);
  if (!partes) throw invalido(`El valor no corresponde al periodo elegido. ${AYUDA[tipo]}`);

  const anio = Number(partes[1]);
  const mes = tipo === 'ANIO' ? 1 : Number(partes[2]);
  const dia = tipo === 'DIA' ? Number(partes[3]) : 1;

  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
    throw invalido(`El año debe estar entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`);
  }
  if (mes < 1 || mes > 12) throw invalido('El mes debe estar entre 01 y 12.');
  if (dia < 1 || dia > diasDelMes(anio, mes)) throw invalido('El día no existe en ese mes.');

  const desde = fecha(anio, mes, dia);
  let hasta: string;
  if (tipo === 'DIA') {
    const siguiente = new Date(Date.UTC(anio, mes - 1, dia + 1));
    hasta = fecha(siguiente.getUTCFullYear(), siguiente.getUTCMonth() + 1, siguiente.getUTCDate());
  } else if (tipo === 'MES') {
    hasta = mes === 12 ? fecha(anio + 1, 1, 1) : fecha(anio, mes + 1, 1);
  } else {
    hasta = fecha(anio + 1, 1, 1);
  }
  return { tipo, valor, desde, hasta };
}

/** Los extremos del rango como instantes: las 00:00 de Lima de `desde` y de `hasta`. */
export function instantesEnLima(periodo: Periodo): { desde: Date; hasta: Date } {
  const aInstante = (texto: string) => new Date(`${texto}T0${DESFASE_LIMA_HORAS}:00:00.000Z`);
  return { desde: aInstante(periodo.desde), hasta: aInstante(periodo.hasta) };
}
