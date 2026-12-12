/**
 * Esquemas zod de /respuestas/* (T031; contracts/openapi.yaml › NuevaRespuesta;
 * data-model.md › respuesta.texto, respuesta.corrige_id).
 */
import { z } from 'zod';
import { LARGO_MAXIMO_TEXTO } from '../domain/respuesta.js';

export const esquemaParametrosExpediente = z.object({ expedienteId: z.uuid() });

export const esquemaParametrosDocumento = z.object({
  expedienteId: z.uuid(),
  respuestaId: z.uuid(),
  documentoId: z.uuid(),
});

/** FR-003: los documentos de una respuesta tienen el mismo tope de cantidad que un ingreso. */
export const MAXIMO_ADJUNTOS = 10;

export const esquemaNuevaRespuesta = z
  .object({
    texto: z.string().trim().min(1, 'Escriba la respuesta.').max(LARGO_MAXIMO_TEXTO),
    adjuntos: z.array(z.uuid()).max(MAXIMO_ADJUNTOS).optional(),
    corrigeId: z.uuid().nullable().optional(),
  })
  .strict();

export type NuevaRespuestaEntrada = z.infer<typeof esquemaNuevaRespuesta>;
