/**
 * Esquemas de la consulta pública (T065). A propósito NO rechazan con 400 un código o una clave mal
 * formados: «forma inválida» debe responder igual que «clave incorrecta» (FR-016), así que el cuerpo
 * se lee de forma tolerante y el caso de uso decide. Solo se acota el tamaño para no procesar basura.
 */
import { z } from 'zod';

export const esquemaCredenciales = z
  .object({ codigo: z.unknown().optional(), clave: z.unknown().optional() })
  .catch({});

export type CredencialesEntrada = z.infer<typeof esquemaCredenciales>;

/** Un `documentoId` con otra forma es la misma ausencia que uno inexistente. */
export const esquemaDocumentoId = z.string().max(64);

/** `declaraciones` de la subsanación: un arreglo JSON, una entrada por archivo (ADR-025, punto 8). */
export const esquemaDeclaraciones = z
  .array(
    z
      .object({
        accion: z.enum(['AGREGA', 'REEMPLAZA']),
        reemplazaDocumentoId: z.uuid().optional(),
      })
      .strict(),
  )
  .min(1)
  .max(50);
