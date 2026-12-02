/**
 * Rutas de /sesion (T064). `publicas` (POST /sesion) va antes de la autenticación, con el
 * límite por IP de RATE_LIMIT_SESION intentos cada 15 minutos (research D2). `protegidas` va
 * después de `autenticacion` y `cambioContrasenaObligatorio`.
 */
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { responderProblema } from '../../../shared/http/errores.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { SesionController } from './sesion.controller.js';
import { esquemaCambioContrasena, esquemaInicioSesion } from './sesion.schema.js';

export function crearRutasSesion(controlador: SesionController, opciones: { limitePorIp: number }) {
  const limitePorIp = rateLimit({
    windowMs: 15 * 60_000,
    limit: opciones.limitePorIp,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      responderProblema(
        res,
        429,
        'DEMASIADAS_PETICIONES',
        'Demasiados intentos de inicio de sesión desde este equipo. Espere unos minutos e intente de nuevo.',
      );
    },
  });

  const publicas = Router();
  publicas.post(
    '/sesion',
    limitePorIp,
    validar({ body: esquemaInicioSesion }),
    controlador.iniciarSesion,
  );

  const protegidas = Router();
  protegidas.get('/sesion', controlador.obtener);
  protegidas.delete('/sesion', controlador.cerrarSesion);
  protegidas.put(
    '/sesion/contrasena',
    validar({ body: esquemaCambioContrasena }),
    controlador.cambiarContrasena,
  );

  return { publicas, protegidas };
}
