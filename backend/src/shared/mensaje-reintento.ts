/** Mensajes de "intente de nuevo a las HH:MM" en hora de Lima (Principio V). */
const HORA_LIMA = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const horaDeLima = (instante: Date): string => HORA_LIMA.format(instante);

export const mensajeReintento = (mensaje: string, reintentarEn: Date): string =>
  `${mensaje} Vuelva a intentarlo a las ${horaDeLima(reintentarEn)}.`;
