/**
 * Esquemas zod de /derivacion/* (T072; contracts/openapi.yaml › SolicitudDerivacion;
 * data-model.md › derivacion.indicaciones y derivacion.finalidad).
 */
import { z } from 'zod';
import { LARGO_MAXIMO_INDICACIONES } from '../domain/derivacion.js';
import { ESTADOS_DERIVACION } from '../domain/estado-derivacion.js';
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

// ------------------------------------------------------------------ Historia 2 (T102)

export const esquemaParametrosDerivacion = z.object({ derivacionId: z.uuid() });
export const esquemaParametrosOperacion = z.object({ operacionId: z.uuid() });
export const esquemaParametrosDocumento = z.object({
  expedienteId: z.uuid(),
  documentoId: z.uuid(),
});

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use el formato AAAA-MM-DD.');

/** Una página trae a lo sumo 50: es el lote que acepta Recepción (research D7). */
export const TAMANO_MAXIMO_PAGINA = 50;

export const esquemaFiltrosBandejaArea = z.object({
  vista: z.enum(['PENDIENTES', 'TODAS']).default('PENDIENTES'),
  estado: z.enum(ESTADOS_DERIVACION).optional(),
  finalidad: z.enum(FINALIDADES).optional(),
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  codigo: z.string().trim().min(1).max(30).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamanoPagina: z.coerce.number().int().min(1).max(TAMANO_MAXIMO_PAGINA).default(20),
});

export type FiltrosBandejaAreaEntrada = z.infer<typeof esquemaFiltrosBandejaArea>;

// ------------------------------------------------------------------ Historia 3 (T124)

export const esquemaFiltrosEnviados = z.object({
  estado: z.enum(ESTADOS_DERIVACION).optional(),
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  codigo: z.string().trim().min(1).max(30).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamanoPagina: z.coerce.number().int().min(1).max(TAMANO_MAXIMO_PAGINA).default(20),
});

export type FiltrosEnviadosEntrada = z.infer<typeof esquemaFiltrosEnviados>;

// ------------------------------------------------------------------ Historia 4 (T143)

/** FR-020: el motivo es siempre obligatorio; se guarda como `indicaciones` de la devolución. */
export const esquemaDevolver = z
  .object({
    motivo: z
      .string()
      .trim()
      .min(1, 'Escriba el motivo de la devolución.')
      .max(LARGO_MAXIMO_INDICACIONES),
  })
  .strict();

export type DevolverEntrada = z.infer<typeof esquemaDevolver>;

// ------------------------------------------------------------------ 005 · Archivo (T093)

/** FR-020: el motivo es siempre obligatorio. */
export const esquemaArchivar = z
  .object({
    motivo: z
      .string()
      .trim()
      .min(1, 'Escriba el motivo del archivo.')
      .max(2000, 'El motivo admite hasta 2000 caracteres.'),
  })
  .strict();

export type ArchivarEntrada = z.infer<typeof esquemaArchivar>;

export const esquemaFiltrosArchivados = z.object({
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  codigo: z.string().trim().min(1).max(40).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamanoPagina: z.coerce.number().int().min(1).max(TAMANO_MAXIMO_PAGINA).default(20),
});

export type FiltrosArchivadosEntrada = z.infer<typeof esquemaFiltrosArchivados>;
