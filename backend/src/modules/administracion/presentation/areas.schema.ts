/**
 * Esquemas zod de /areas (contracts/openapi.yaml › /areas). En US3 solo el listado, que necesita
 * el formulario de usuarios para ofrecer las áreas; T110 (US4) agrega el registro y la edición.
 */
import { z } from 'zod';

export const esquemaFiltrosAreas = z.object({
  estado: z.enum(['ACTIVA', 'DESACTIVADA']).optional(),
});
