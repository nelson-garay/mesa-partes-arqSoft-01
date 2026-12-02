/**
 * Esquemas zod de /areas (T110; contracts/openapi.yaml › /areas, /areas/{id}, /areas/{id}/estado).
 * Solo la forma: la longitud del nombre y su unicidad las valida el dominio y la base de datos.
 */
import { z } from 'zod';

const ESTADOS_AREA = ['ACTIVA', 'DESACTIVADA'] as const;

export const esquemaId = z.object({ id: z.uuid() });

export const esquemaFiltrosAreas = z.object({
  estado: z.enum(ESTADOS_AREA).optional(),
});

export const esquemaNombreArea = z.object({
  nombre: z.string().max(300),
});

export const esquemaEstadoArea = z.object({
  estado: z.enum(ESTADOS_AREA),
});
