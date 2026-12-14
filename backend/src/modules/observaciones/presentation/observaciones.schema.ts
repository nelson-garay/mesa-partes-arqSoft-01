/**
 * Esquemas zod de /observaciones/* (contracts/openapi.yaml › NuevaObservacion;
 * data-model.md › observacion.motivo).
 */
import { z } from 'zod';
import { LARGO_MAXIMO_MOTIVO } from '../domain/observacion.js';

export const esquemaParametrosExpediente = z.object({ expedienteId: z.uuid() });

export const esquemaNuevaObservacion = z
  .object({
    motivo: z
      .string()
      .trim()
      .min(1, 'Escriba el motivo de la observación.')
      .max(LARGO_MAXIMO_MOTIVO),
  })
  .strict();

export type NuevaObservacionEntrada = z.infer<typeof esquemaNuevaObservacion>;

export const esquemaParametrosDocumentoSubsanacion = z.object({
  expedienteId: z.uuid(),
  subsanacionId: z.uuid(),
  documentoId: z.uuid(),
});
