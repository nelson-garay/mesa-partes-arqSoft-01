// Acceso "por fuera del sistema" para las pruebas end-to-end: psql como superusuario dentro del
// contenedor de PostgreSQL y node dentro del contenedor del backend. Se usa execFileSync con los
// argumentos separados, sin pasar por el shell (así las comillas no dependen del sistema).
import { execFileSync } from 'node:child_process';
import { COMPOSE, RAIZ_REPO } from './datos.js';

const BASE = process.env.DB_NOMBRE ?? 'mesa_partes';

function compose(argumentos: string[], entrada?: string): string {
  const [programa, ...previos] = COMPOSE.split(' ').filter((p) => p !== '');
  return execFileSync(programa!, [...previos, ...argumentos], {
    input: entrada,
    cwd: RAIZ_REPO,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

/** Ejecuta SQL como superusuario `postgres` y devuelve la salida sin adornos (-At). */
export function psql(sql: string): string {
  return compose(
    [
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'postgres',
      '-d',
      BASE,
      '-v',
      'ON_ERROR_STOP=1',
      '-At',
    ],
    sql,
  ).trim();
}

/** Literal SQL entre comillas simples. */
export const literal = (texto: string) => `'${texto.replaceAll("'", "''")}'`;

/** Hash Argon2id de la contraseña, calculado con el mismo paquete que usa el backend. */
export function hashArgon2(clave: string): string {
  const codigo =
    "import argon2 from 'argon2'; console.log(await argon2.hash(process.argv[1], { type: argon2.argon2id }));";
  return compose([
    'exec',
    '-T',
    'backend',
    'node',
    '--input-type=module',
    '-e',
    codigo,
    clave,
  ]).trim();
}

/**
 * Crea un Administrador del sistema sin cambio de contraseña pendiente, en el área del
 * administrador inicial. Se inserta por SQL para preparar datos: así cada prueba tiene su propio
 * administrador sin depender del cambio de contraseña ni del bloqueo de las demás.
 */
export function crearAdministrador(usuario: string, nombre: string, clave: string, areaDe: string) {
  crearUsuarioConRol(usuario, nombre, clave, areaDe, 'ADMINISTRADOR_SISTEMA');
}

/** Igual que `crearAdministrador`, con el rol que se indique (p. ej., OPERADOR_MESA_PARTES). */
export function crearUsuarioConRol(
  usuario: string,
  nombre: string,
  clave: string,
  areaDe: string,
  rol: string,
) {
  const hash = hashArgon2(clave);
  psql(`
    INSERT INTO administracion.usuario
      (nombre_usuario, nombre_completo, hash_contrasena, debe_cambiar_contrasena, estado)
    SELECT ${literal(usuario)}, ${literal(nombre)}, ${literal(hash)}, false, 'ACTIVO'
     WHERE NOT EXISTS (SELECT 1 FROM administracion.usuario WHERE nombre_usuario = ${literal(usuario)});
    INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
    SELECT u.id, ${literal(rol)}, a.area_id, now()
      FROM administracion.usuario u,
           (SELECT asg.area_id FROM administracion.asignacion asg
              JOIN administracion.usuario x ON x.id = asg.usuario_id
             WHERE x.nombre_usuario = ${literal(areaDe)} LIMIT 1) a
     WHERE u.nombre_usuario = ${literal(usuario)}
       AND NOT EXISTS (SELECT 1 FROM administracion.asignacion WHERE usuario_id = u.id);
  `);
}

/** Ejecuta SQL sobre historial.evento con sus disparadores apagados (alteración "por fuera"). */
export function sinDisparadoresDelHistorial(sql: string): void {
  psql(`
    BEGIN;
    ALTER TABLE historial.evento DISABLE TRIGGER USER;
    ${sql}
    ALTER TABLE historial.evento ENABLE TRIGGER USER;
    COMMIT;
  `);
}

/**
 * Registra por SQL un tipo de trámite ofrecible (con costo 0 si es gratuito) en el área del
 * usuario `registradoPor`, con una única versión de condiciones vigente (US1: el catálogo
 * público solo lee estos datos).
 */
export function crearTipoTramite(
  nombre: string,
  costo: number,
  registradoPor: string,
  plazoDiasHabiles = 5,
): void {
  psql(`
    WITH t AS (
      INSERT INTO administracion.tipo_tramite (nombre) VALUES (${literal(nombre)})
      ON CONFLICT DO NOTHING RETURNING id
    )
    INSERT INTO administracion.condicion_tipo_tramite
      (tipo_tramite_id, numero_version, requisitos, costo, plazo_dias_habiles,
       area_destino_id, vigente_desde, registrada_por)
    SELECT t.id, 1, '["Solicitud firmada"]'::jsonb, ${costo}, ${plazoDiasHabiles},
           asg.area_id, now(), u.id
      FROM t, administracion.usuario u
      JOIN administracion.asignacion asg ON asg.usuario_id = u.id
     WHERE u.nombre_usuario = ${literal(registradoPor)};
  `);
}
