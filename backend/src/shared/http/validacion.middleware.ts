/**
 * `validar(esquemas)` (T036, research D5): valida body, params y query con zod y responde 400
 * problem+json con `errores[]` por campo y mensajes en español.
 * El body validado reemplaza a `req.body`; params y query validados quedan en
 * `res.locals.validado` (en Express 5, `req.query` es de solo lectura).
 */
import type { RequestHandler } from 'express';
import { z, type ZodType } from 'zod';
import { DatosInvalidosError, type ErrorDeCampo } from '../errores.js';

z.config(z.locales.es());

export interface EsquemasPeticion {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

export function validar(esquemas: EsquemasPeticion): RequestHandler {
  return (req, res, next) => {
    const errores: ErrorDeCampo[] = [];
    const validado: Record<string, unknown> = {};

    for (const parte of ['body', 'params', 'query'] as const) {
      const esquema = esquemas[parte];
      if (!esquema) continue;
      const resultado = esquema.safeParse(req[parte]);
      if (resultado.success) {
        validado[parte] = resultado.data;
      } else {
        for (const problema of resultado.error.issues) {
          errores.push({
            campo: problema.path.length > 0 ? problema.path.join('.') : parte,
            mensaje: problema.message,
          });
        }
      }
    }

    if (errores.length > 0) {
      next(new DatosInvalidosError(errores));
      return;
    }
    if (esquemas.body) req.body = validado.body;
    res.locals.validado = validado;
    next();
  };
}
