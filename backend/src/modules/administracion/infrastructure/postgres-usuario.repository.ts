/**
 * PostgresUsuarioRepository (T041): buscar por `data-model.md › usuario.nombre_usuario_normalizado`,
 * obtener con la asignación vigente, crear con su primera asignación y actualizar con bloqueo
 * optimista por `usuario.version`. T092 (US3) lo amplía.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ConflictoVersionError, ReglaNegocioError } from '../../../shared/errores.js';
import { Asignacion } from '../domain/asignacion.js';
import type { EstadoAcceso } from '../domain/politica-bloqueo.js';
import type { Rol } from '../domain/rol.js';
import { Usuario, type EstadoUsuario, type NuevoUsuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';

interface FilaUsuario {
  id: string;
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
  vigente_hasta: Date | null;
  registrada_por: string | null;
}

/** Usuario con su asignación vigente (todo usuario tiene exactamente una, FR-010). */
const SELECCION = `
  SELECT u.id, u.nombre_usuario, u.nombre_completo, u.hash_contrasena, u.hash_contrasena_asignada,
         u.debe_cambiar_contrasena, u.estado, u.intentos_fallidos, u.bloqueado_hasta, u.version,
         a.rol, a.area_id, ar.nombre AS area_nombre, a.vigente_desde, a.vigente_hasta, a.registrada_por
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    JOIN administracion.area ar ON ar.id = a.area_id`;

function aUsuario(f: FilaUsuario): Usuario {
  return Usuario.reconstruir({
    id: f.id,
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
      f.vigente_hasta,
      f.registrada_por,
    ),
  });
}

export class PostgresUsuarioRepository implements RepositorioUsuarios {
  constructor(private readonly pool: pg.Pool) {}

  async buscarPorNombreUsuario(
    nombreUsuario: string,
    opciones: { bloquear?: boolean } = {},
  ): Promise<Usuario | null> {
    const { rows } = await clienteActual(this.pool).query<FilaUsuario>(
      `${SELECCION} WHERE u.nombre_usuario_normalizado = lower(btrim($1))${
        opciones.bloquear ? ' FOR UPDATE OF u' : ''
      }`,
      [nombreUsuario],
    );
    return rows[0] ? aUsuario(rows[0]) : null;
  }

  async guardarAcceso(
    id: string,
    estado: EstadoAcceso & { hashContrasena?: string },
  ): Promise<void> {
    await clienteActual(this.pool).query(
      `UPDATE administracion.usuario
          SET intentos_fallidos = $2,
              bloqueado_hasta = $3,
              hash_contrasena = COALESCE($4, hash_contrasena)
        WHERE id = $1`,
      [id, estado.intentosFallidos, estado.bloqueadoHasta, estado.hashContrasena ?? null],
    );
  }

  async obtener(id: string): Promise<Usuario | null> {
    const { rows } = await clienteActual(this.pool).query<FilaUsuario>(
      `${SELECCION} WHERE u.id = $1`,
      [id],
    );
    return rows[0] ? aUsuario(rows[0]) : null;
  }

  async crear(nuevo: NuevoUsuario): Promise<Usuario> {
    const cliente = clienteActual(this.pool);
    let id: string;
    try {
      // La contraseña inicial la asigna el administrador: queda como "asignada" y debe
      // cambiarse en el primer ingreso (FR-032, FR-033).
      const { rows } = await cliente.query<{ id: string }>(
        `INSERT INTO administracion.usuario
           (nombre_usuario, nombre_completo, hash_contrasena, hash_contrasena_asignada, debe_cambiar_contrasena)
         VALUES ($1, $2, $3, $3, true)
         RETURNING id`,
        [nuevo.nombreUsuario, nuevo.nombreCompleto, nuevo.hashContrasena],
      );
      id = rows[0]!.id;
    } catch (error) {
      if ((error as { constraint?: string }).constraint === 'usuario_nombre_usuario_unico') {
        throw new ReglaNegocioError(
          'Ya existe un usuario con ese nombre de usuario.',
          'NOMBRE_DUPLICADO',
        );
      }
      throw error;
    }

    const a = nuevo.asignacion;
    await cliente.query(
      `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde, registrada_por)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, a.rol, a.areaId, a.vigenteDesde, a.registradaPor],
    );

    const creado = await this.obtener(id);
    if (!creado) throw new Error('No se pudo leer el usuario recién creado');
    return creado;
  }

  async actualizar(usuario: Usuario): Promise<Usuario> {
    const { rowCount } = await clienteActual(this.pool).query(
      `UPDATE administracion.usuario
          SET nombre_completo = $3, hash_contrasena = $4, hash_contrasena_asignada = $5,
              debe_cambiar_contrasena = $6, estado = $7, intentos_fallidos = $8, bloqueado_hasta = $9,
              version = version + 1, actualizado_en = now()
        WHERE id = $1 AND version = $2`,
      [
        usuario.id,
        usuario.version,
        usuario.nombreCompleto,
        usuario.hashContrasena,
        usuario.hashContrasenaAsignada,
        usuario.debeCambiarContrasena,
        usuario.estado,
        usuario.intentosFallidos,
        usuario.bloqueadoHasta,
      ],
    );
    if (rowCount === 0) throw new ConflictoVersionError();
    const actualizado = await this.obtener(usuario.id);
    if (!actualizado) throw new Error('No se pudo leer el usuario actualizado');
    return actualizado;
  }

  async existeAdministrador(): Promise<boolean> {
    const { rows } = await clienteActual(this.pool).query<{ existe: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM administracion.asignacion WHERE rol = 'ADMINISTRADOR_SISTEMA'
       ) AS existe`,
    );
    return rows[0]?.existe ?? false;
  }
}
