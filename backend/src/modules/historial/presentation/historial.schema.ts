/**
 * Esquemas de /historial (T081; contracts/openapi.yaml › /historial/verificaciones/{id},
 * /historial/alertas/{id}/revision). Un id que no es un uuid no puede existir: se responde 404,
 * como para cualquier verificación o alerta inexistente (el contrato no prevé 400 aquí).
 */
import { z } from 'zod';

export const esquemaId = z.object({ id: z.uuid() });
