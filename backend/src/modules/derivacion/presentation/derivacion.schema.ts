/**
 * Esquemas zod de /derivacion/* (T072; contracts/openapi.yaml › SolicitudDerivacion;
 * data-model.md › derivacion.indicaciones y derivacion.finalidad).
 */
import { z } from 'zod';
import { LARGO_MAXIMO_INDICACIONES } from '../domain/derivacion.js';
import { FINALIDADES } from '../domain/finalidad.js';

export const esquemaParametrosExpediente = z.object({ expedienteId: z.uuid() });

export const esquemaDerivar = z
  .object({
    desdeDerivacionId: z.uuid().optional(),
    documentoTemporalId: z.uuid().optional(),
    destinos: z
      .array(
        z
          .object({
            areaId: z.uuid(),
            finalidad: z.enum(FINALIDADES, 'Elija si es para atención o para conocimiento.'),
            indicaciones: z
              .string()
              .trim()
              .min(1, 'Escriba las indicaciones.')
              .max(LARGO_MAXIMO_INDICACIONES),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

export type DerivarEntrada = z.infer<typeof esquemaDerivar>;
