// Arma la aplicación Express completa (la misma composición que main.ts) contra la base de
// pruebas, con un log capturado en memoria y el ancla en un directorio temporal.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import type { Response } from 'supertest';
import request from 'supertest';
import type { Express } from 'express';
import { construirAplicacion } from '../../../src/aplicacion.js';
import { Argon2HashContrasena } from '../../../src/modules/administracion/infrastructure/argon2-hash-contrasena.js';
import { cargarConfig } from '../../../src/shared/config.js';
import type { BaseDePruebas } from './base-de-datos.js';

export const ORIGEN = 'https://localhost';
export const CSRF = { 'X-Requested-With': 'mesa-partes', Origin: ORIGEN };

/** Parámetros mínimos de Argon2id para que las pruebas sean rápidas. */
const ARGON2_PRUEBAS = { memoriaKib: 8192, iteraciones: 1 };

export async function iniciarAplicacionDePruebas(
  base: BaseDePruebas,
  env: Record<string, string> = {},
) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'app-pruebas-'));
  const registros: string[] = [];
  const logger = pino({ level: 'info' }, { write: (linea: string) => registros.push(linea) });
  const config = cargarConfig({
    DB_APP_PASSWORD: 'no-se-usa-el-pool-viene-de-la-prueba',
    ORIGEN_PERMITIDO: ORIGEN,
    HISTORIAL_ANCLA_RUTA: path.join(dir, 'anclas.log'),
    ARGON2_MEMORIA_KIB: String(ARGON2_PRUEBAS.memoriaKib),
    ARGON2_ITERACIONES: String(ARGON2_PRUEBAS.iteraciones),
    ...env,
  });
  const { app } = await construirAplicacion({ config, pool: base.app, logger });
  return {
    app,
    config,
    registros,
    cerrar: () => rm(dir, { recursive: true, force: true }),
  };
}

let ultimaIp = 0;
/** Cada llamada simula un cliente distinto (Caddy pone la IP real en X-Forwarded-For). */
export function ipNueva(): string {
  ultimaIp += 1;
  return `198.51.${Math.floor(ultimaIp / 250)}.${(ultimaIp % 250) + 1}`;
}

export interface UsuarioDePrueba {
  nombreUsuario: string;
  contrasena: string;
  rol?: string;
  debeCambiar?: boolean;
  estado?: 'ACTIVO' | 'DESACTIVADO';
}

/** Inserta un usuario directamente (la gestión de usuarios llega con US3). */
export async function crearUsuarioDePrueba(
  base: BaseDePruebas,
  u: UsuarioDePrueba,
): Promise<string> {
  const hash = await new Argon2HashContrasena(ARGON2_PRUEBAS).calcular(u.contrasena);
  const area = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.area (nombre) VALUES ('Área de Pruebas')
     ON CONFLICT (nombre_normalizado) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id`,
  );
  const usuario = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.usuario
       (nombre_usuario, nombre_completo, hash_contrasena, hash_contrasena_asignada,
        debe_cambiar_contrasena, estado)
     VALUES ($1, $2, $3, CASE WHEN $4 THEN $3 END, $4, $5) RETURNING id`,
    [
      u.nombreUsuario,
      `Persona ${u.nombreUsuario}`,
      hash,
      u.debeCambiar ?? false,
      u.estado ?? 'ACTIVO',
    ],
  );
  await base.superusuario.query(
    `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
     VALUES ($1, $2, $3, now() - interval '1 day')`,
    [usuario.rows[0]!.id, u.rol ?? 'OPERADOR_MESA_PARTES', area.rows[0]!.id],
  );
  return usuario.rows[0]!.id;
}

/** Valor `__Host-sesion=<token>` de la respuesta, para enviarlo en `Cookie`. */
export function cookieDe(res: Response): string {
  const cabecera = res.headers['set-cookie'] as unknown as string[] | undefined;
  const sesion = cabecera?.find((c) => c.startsWith('__Host-sesion='));
  if (!sesion) throw new Error('La respuesta no envió la cookie de sesión');
  return sesion.split(';')[0]!;
}

export function iniciarSesion(
  app: Express,
  nombreUsuario: string,
  contrasena: string,
  ip = ipNueva(),
) {
  return request(app)
    .post('/api/v1/sesion')
    .set(CSRF)
    .set('X-Forwarded-For', ip)
    .send({ nombreUsuario, contrasena });
}
