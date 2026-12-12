/**
 * Todo el lenguaje que ve el administrado (T053; research D6, FR-013). Los nombres de los estados y
 * los textos del recorrido son [PENDIENTE] de validación con el instituto: se cambian solo aquí.
 */
export type EstadoPublico = 'RECIBIDO' | 'EN_TRAMITE' | 'RESPONDIDO' | 'ARCHIVADO';

export const NOMBRES_DE_ESTADO: Record<EstadoPublico, string> = {
  RECIBIDO: 'Recibido',
  EN_TRAMITE: 'En trámite',
  RESPONDIDO: 'Respondido',
  ARCHIVADO: 'Archivado',
};

export const MESA_DE_PARTES = 'Mesa de Partes';
/** Cuando el nombre de un área no se puede resolver: nunca se muestra su identificador. */
export const OTRA_AREA = 'otra área';

export const TEXTOS_DE_RECORRIDO = {
  ingreso: `Recibido en ${MESA_DE_PARTES}`,
  enviado: (area: string) => `Enviado a ${area}`,
  enviadoParaConocimiento: (area: string) => `Enviado a ${area} para su conocimiento`,
  recibido: (area: string) => `Recibido en ${area}`,
  devuelto: (area: string) => `Devuelto a ${area}`,
  respondido: 'Respondido',
  archivado: 'Archivado',
} as const;

/** Los dos mensajes de error de la consulta (FR-016): fijos, sin eco del código ni de la hora. */
export const MENSAJE_NO_AUTORIZADO = 'El código o la clave no son correctos.';
export const MENSAJE_BLOQUEADO = 'Se hicieron demasiados intentos. Vuelva a intentarlo más tarde.';
export const MENSAJE_DOCUMENTO_NO_DISPONIBLE =
  'No se pudo entregar el documento en este momento. Inténtelo más tarde.';
