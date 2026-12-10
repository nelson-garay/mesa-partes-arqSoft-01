/** Finalidad de cada derivación, por destino (T019; data-model.md › derivacion.finalidad). */
export const FINALIDADES = ['ATENCION', 'CONOCIMIENTO'] as const;
export type Finalidad = (typeof FINALIDADES)[number];
