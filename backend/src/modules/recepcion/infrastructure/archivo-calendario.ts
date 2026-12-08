/**
 * Calendario institucional (T049, research D9): el horario de config.recepcion y los días no
 * hábiles de config/dias-no-habiles.txt (una fecha AAAA-MM-DD por línea, con su motivo). Se carga
 * al arrancar; el instituto edita el archivo sin cambiar código.
 */
import { readFile } from 'node:fs/promises';
import type { CalendarioInstitucional, HorarioAtencion } from '../domain/calendario.port.js';

const LINEA = /^(\d{4}-\d{2}-\d{2})(?:\s+(.*))?$/;

export function leerDiasNoHabiles(texto: string): Map<string, string> {
  const dias = new Map<string, string>();
  texto.split(/\r?\n/).forEach((cruda, i) => {
    const linea = cruda.trim();
    if (linea === '' || linea.startsWith('#')) return;
    const m = LINEA.exec(linea);
    if (!m || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`))) {
      throw new Error(`dias-no-habiles.txt, línea ${i + 1}: use "AAAA-MM-DD motivo" ("${linea}")`);
    }
    dias.set(m[1]!, m[2] ?? '');
  });
  return dias;
}

export class ArchivoCalendario implements CalendarioInstitucional {
  private constructor(
    readonly horario: HorarioAtencion,
    private readonly diasNoHabiles: Map<string, string>,
  ) {}

  static async cargar(ruta: string, horario: HorarioAtencion): Promise<ArchivoCalendario> {
    return new ArchivoCalendario(horario, leerDiasNoHabiles(await readFile(ruta, 'utf8')));
  }

  static enMemoria(horario: HorarioAtencion, diasNoHabiles: string[] = []): ArchivoCalendario {
    return new ArchivoCalendario(horario, new Map(diasNoHabiles.map((d) => [d, ''])));
  }

  esNoHabil(fecha: string): boolean {
    return this.diasNoHabiles.has(fecha);
  }
}
