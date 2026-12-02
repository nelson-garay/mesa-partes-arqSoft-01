/**
 * Configuración del backend (T022): lee y valida con zod las variables de `.env.example`.
 * Una variable vacía cuenta como ausente y toma su valor por defecto. Si falta un secreto o un
 * valor no es válido, el proceso no arranca y el mensaje dice qué variable corregir.
 */
import { z } from 'zod';

z.config(z.locales.es());

const vacioComoAusente = (env: NodeJS.ProcessEnv): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (par): par is [string, string] => par[1] !== undefined && par[1] !== '',
    ),
  );

const entero = (porDefecto: number, minimo = 1, maximo = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(minimo).max(maximo).default(porDefecto);

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  NIVEL_REGISTRO: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUERTO: entero(3000, 1, 65535),

  DB_SERVIDOR: z.string().default('postgres'),
  DB_PUERTO: entero(5432, 1, 65535),
  DB_NOMBRE: z.string().default('mesa_partes'),
  DB_APP_PASSWORD: z.string({
    error: 'Falta DB_APP_PASSWORD (contraseña del rol app_mesa_partes)',
  }),
  DB_MIGRADOR_PASSWORD: z.string().optional(),

  REDIS_URL: z.string().default('redis://redis:6379'),

  SESION_INACTIVIDAD_MINUTOS: entero(30),
  SESION_DURACION_MAXIMA_HORAS: entero(12),
  RATE_LIMIT_SESION: entero(30),
  BLOQUEO_INTENTOS: entero(5),
  BLOQUEO_MINUTOS: entero(15),

  CONTRASENA_MINIMO: entero(15, 8, 128),
  ARGON2_MEMORIA_KIB: entero(19456, 8192),
  ARGON2_ITERACIONES: entero(2),

  HISTORIAL_VERIFICACION_CRON: z.string().default('0 2 * * *'),
  HISTORIAL_ANCLA_RUTA: z.string().default('/datos/historial/anclas.log'),

  DOMINIO: z.string().default('localhost'),
  ORIGEN_PERMITIDO: z.url({ protocol: /^https?$/ }).optional(),

  PERF_SIEMBRA: z.enum(['0', '1']).default('0'),
});

export interface Config {
  entorno: 'development' | 'production' | 'test';
  nivelRegistro: string;
  puerto: number;
  db: {
    servidor: string;
    puerto: number;
    nombre: string;
    claveApp: string;
    claveMigrador?: string;
  };
  redisUrl: string;
  sesion: { inactividadMinutos: number; duracionMaximaHoras: number; limitePorIp: number };
  bloqueo: { intentos: number; minutos: number };
  contrasena: { minimo: number; argon2: { memoriaKib: number; iteraciones: number } };
  historial: { verificacionCron: string; anclaRuta: string };
  dominio: string;
  origenPermitido: string;
  perfSiembra: boolean;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const resultado = esquema.safeParse(vacioComoAusente(env));
  if (!resultado.success) {
    const detalle = resultado.error.issues
      .map((i) => `  - ${i.path.join('.') || '(raíz)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Configuración inválida. Revise las variables de entorno:\n${detalle}`);
  }
  const v = resultado.data;
  return {
    entorno: v.NODE_ENV,
    nivelRegistro: v.NIVEL_REGISTRO,
    puerto: v.PUERTO,
    db: {
      servidor: v.DB_SERVIDOR,
      puerto: v.DB_PUERTO,
      nombre: v.DB_NOMBRE,
      claveApp: v.DB_APP_PASSWORD,
      ...(v.DB_MIGRADOR_PASSWORD === undefined ? {} : { claveMigrador: v.DB_MIGRADOR_PASSWORD }),
    },
    redisUrl: v.REDIS_URL,
    sesion: {
      inactividadMinutos: v.SESION_INACTIVIDAD_MINUTOS,
      duracionMaximaHoras: v.SESION_DURACION_MAXIMA_HORAS,
      limitePorIp: v.RATE_LIMIT_SESION,
    },
    bloqueo: { intentos: v.BLOQUEO_INTENTOS, minutos: v.BLOQUEO_MINUTOS },
    contrasena: {
      minimo: v.CONTRASENA_MINIMO,
      argon2: { memoriaKib: v.ARGON2_MEMORIA_KIB, iteraciones: v.ARGON2_ITERACIONES },
    },
    historial: {
      verificacionCron: v.HISTORIAL_VERIFICACION_CRON,
      anclaRuta: v.HISTORIAL_ANCLA_RUTA,
    },
    dominio: v.DOMINIO,
    origenPermitido: v.ORIGEN_PERMITIDO ?? `https://${v.DOMINIO}`,
    perfSiembra: v.PERF_SIEMBRA === '1',
  };
}
