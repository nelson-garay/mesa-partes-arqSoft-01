/** Puerto CalendarioInstitucional (T048, research D9): horario de atención y días no hábiles. */
export interface HorarioAtencion {
  /** 1 = lunes … 7 = domingo */
  dias: number[];
  /** HH:MM, hora de Lima */
  inicio: string;
  /** HH:MM, hora de Lima (excluida: a las 16:00 ya está cerrado) */
  fin: string;
}

export interface CalendarioInstitucional {
  readonly horario: HorarioAtencion;
  /** AAAA-MM-DD en hora de Lima */
  esNoHabil(fecha: string): boolean;
}
