/**
 * PostgresSesionRepository (T058, research D2). Guarda solo el SHA-256 del token en
 * `data-model.md › sesion.token_hash`; valida sesión, usuario y asignación vigente en una sola
 * consulta; actualiza `sesion.ultima_actividad`; cierra una sesión o todas las de un usuario.
 * Las sesiones nunca se borran (FR-031).
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { Asignacion } from '../domain/asignacion.js';
import type { Rol } from '../domain/rol.js';
import {
  Sesion,
  type MotivoCierre,
  type NuevaSesion,
  type SesionConUsuario,
} from '../domain/sesion.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';
import { Usuario, type EstadoUsuario } from '../domain/usuario.js';

interface FilaSesion {
  id: string;
  usuario_id: string;
  creada_en: Date;
  ultima_actividad: Date;
  expira_absoluta: Date;
  cerrada_en: Date | null;
  motivo_cierre: MotivoCierre | null;
}

interface FilaSesionConUsuario extends FilaSesion {
  nombre_usuario: string;
  nombre_completo: string;
  hash_contrasena: string;
  hash_contrasena_asignada: string | null;
  debe_cambiar_contrasena: boolean;
  estado: EstadoUsuario;
  intentos_fallidos: number;
  bloqueado_hasta: Date | null;
  version: number;
  rol: Rol;
  area_id: string;
  area_nombre: string;
  vigente_desde: Date;
  registrada_por: string | null;
}

const aSesion = (f: FilaSesion) =>
  new Sesion(
    f.id,
    f.usuario_id,
    f.creada_en,
    f.ultima_actividad,
    f.expira_absoluta,
    f.cerrada_en,
    f.motivo_cierre,
  );

export class PostgresSesionRepository implements RepositorioSesiones {
  constructor(private readonly pool: pg.Pool) {}

  async crear(nueva: NuevaSesion): Promise<Sesion> {
    const { rows } = await clienteActual(this.pool).query<FilaSesion>(
      `INSERT INTO administracion.sesion (token_hash, usuario_id, creada_en, ultima_actividad, expira_absoluta)
       VALUES ($1, $2, $3, $3, $4)
       RETURNING id, usuario_id, creada_en, ultima_actividad, expira_absoluta, cerrada_en, motivo_cierre`,
      [nueva.tokenHash, nueva.usuarioId, nueva.creadaEn, nueva.expiraAbsoluta],
    );
    return aSesion(rows[0]!);
  }

  async buscarPorTokenHash(tokenHash: Buffer): Promise<SesionConUsuario | null> {
    const { rows } = await clienteActual(this.pool).query<FilaSesionConUsuario>(
      `SELECT s.id, s.usuario_id, s.creada_en, s.ultima_actividad, s.expira_absoluta, s.cerrada_en,
              s.motivo_cierre,
              u.nombre_usuario, u.nombre_completo, u.hash_contrasena, u.hash_contrasena_asignada,
              u.debe_cambiar_contrasena, u.estado, u.intentos_fallidos, u.bloqueado_hasta, u.version,
              a.rol, a.area_id, ar.nombre AS area_nombre, a.vigente_desde, a.registrada_por
         FROM administracion.sesion s
         JOIN administracion.usuario u ON u.id = s.usuario_id
         JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
         JOIN administracion.area ar ON ar.id = a.area_id
        WHERE s.token_hash = $1`,
      [tokenHash],
    );
    const f = rows[0];
    if (!f) return null;
    return {
      sesion: aSesion(f),
      usuario: Usuario.reconstruir({
        id: f.usuario_id,
        nombreUsuario: f.nombre_usuario,
        nombreCompleto: f.nombre_completo,
        hashContrasena: f.hash_contrasena,
        hashContrasenaAsignada: f.hash_contrasena_asignada,
        debeCambiarContrasena: f.debe_cambiar_contrasena,
        estado: f.estado,
        intentosFallidos: f.intentos_fallidos,
        bloqueadoHasta: f.bloqueado_hasta,
        version: f.version,
        asignacion: new Asignacion(
          f.rol,
          f.area_id,
          f.area_nombre,
          f.vigente_desde,
          null,
          f.registrada_por,
        ),
      }),
    };
  }

  async tocar(id: string, ahora: Date): Promise<void> {
    await clienteActual(this.pool).query(
      'UPDATE administracion.sesion SET ultima_actividad = $2 WHERE id = $1 AND cerrada_en IS NULL',
      [id, ahora],
    );
  }

  async cerrar(id: string, motivo: MotivoCierre, ahora: Date): Promise<boolean> {
    const { rowCount } = await clienteActual(this.pool).query(
      `UPDATE administracion.sesion SET cerrada_en = $3, motivo_cierre = $2
        WHERE id = $1 AND cerrada_en IS NULL`,
      [id, motivo, ahora],
    );
    return (rowCount ?? 0) > 0;
  }

  async cerrarTodasDelUsuario(
    usuarioId: string,
    motivo: MotivoCierre,
    ahora: Date,
    excepto?: string,
  ): Promise<number> {
    const { rowCount } = await clienteActual(this.pool).query(
      `UPDATE administracion.sesion SET cerrada_en = $3, motivo_cierre = $2
        WHERE usuario_id = $1 AND cerrada_en IS NULL AND ($4::uuid IS NULL OR id <> $4::uuid)`,
      [usuarioId, motivo, ahora, excepto ?? null],
    );
    return rowCount ?? 0;
  }
}
