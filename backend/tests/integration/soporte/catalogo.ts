// Datos del catálogo para las pruebas de 002: un área, un usuario que registra las condiciones y
// un tipo de trámite con su versión 1 vigente, insertados por SQL (sin pasar por la API).
import type { BaseDePruebas } from './base-de-datos.js';

const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsZGVwcnVlYmE$aGFzaGRlcHJ1ZWJh';
let n = 0;

export interface TipoDePrueba {
  tipoId: string;
  condicionId: string;
  areaId: string;
  usuarioId: string;
  nombre: string;
}

export async function crearTipoDePrueba(
  base: BaseDePruebas,
  opciones: { costo?: string; nombre?: string; requisitos?: string[]; plazo?: number } = {},
): Promise<TipoDePrueba> {
  n += 1;
  const su = base.superusuario;
  const area = await su.query<{ id: string }>(
    'INSERT INTO administracion.area (nombre) VALUES ($1) RETURNING id',
    [`Área de recepción ${n} ${Date.now()}`],
  );
  const usuario = await su.query<{ id: string }>(
    `INSERT INTO administracion.usuario (nombre_usuario, nombre_completo, hash_contrasena)
     VALUES ($1, 'Persona de Prueba', $2) RETURNING id`,
    [`registrador.${n}.${Date.now()}`, HASH],
  );
  const nombre = opciones.nombre ?? `Constancia de prueba ${n} ${Date.now()}`;
  const tipo = await su.query<{ id: string }>(
    'INSERT INTO administracion.tipo_tramite (nombre) VALUES ($1) RETURNING id',
    [nombre],
  );
  const condicion = await su.query<{ id: string }>(
    `INSERT INTO administracion.condicion_tipo_tramite
       (tipo_tramite_id, numero_version, requisitos, costo, plazo_dias_habiles, area_destino_id,
        vigente_desde, registrada_por)
     VALUES ($1, 1, $2, $3, $4, $5, now() - interval '1 day', $6) RETURNING id`,
    [
      tipo.rows[0]!.id,
      JSON.stringify(opciones.requisitos ?? ['Solicitud dirigida al Director']),
      opciones.costo ?? '0',
      opciones.plazo ?? 5,
      area.rows[0]!.id,
      usuario.rows[0]!.id,
    ],
  );
  return {
    tipoId: tipo.rows[0]!.id,
    condicionId: condicion.rows[0]!.id,
    areaId: area.rows[0]!.id,
    usuarioId: usuario.rows[0]!.id,
    nombre,
  };
}
