/**
 * Esquemas zod de /tipos-tramite (T124; contracts/openapi.yaml › CondicionesEntrada). Solo la
 * forma y los tipos: el formato del costo, el rango del plazo, la longitud de cada requisito y el
 * área destino los valida el dominio, que indica a la vez todo lo que falta (H5-E2).
 */
import { z } from 'zod';

const ESTADOS = ['ACTIVO', 'DESACTIVADO'] as const;

export const esquemaId = z.object({ id: z.uuid() });

export const esquemaFiltrosTipos = z.object({
  estado: z.enum(ESTADOS).optional(),
  areaDestinoId: z.uuid().optional(),
});

export const esquemaVersiones = z.object({
  vigenteEn: z.iso.datetime({ offset: true }).optional(),
});

export const esquemaCondiciones = z.object({
  requisitos: z.array(z.string().max(1000)).max(100),
  costo: z.string().max(30),
  plazoDiasHabiles: z.number(),
  areaDestinoId: z.uuid(),
});

export const esquemaCrearTipo = esquemaCondiciones.extend({
  nombre: z.string().max(400),
});

export const esquemaNombreTipo = z.object({ nombre: z.string().max(400) });

export const esquemaEstadoTipo = z.object({ estado: z.enum(ESTADOS) });
