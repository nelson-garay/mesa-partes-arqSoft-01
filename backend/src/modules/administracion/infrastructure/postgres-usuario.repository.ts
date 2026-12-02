/**
 * PostgresUsuarioRepository (T041, T092): buscar por
 * `data-model.md › usuario.nombre_usuario_normalizado`, obtener con la asignación vigente, crear
 * con su primera asignación y actualizar con bloqueo optimista por `usuario.version`. US3 agrega
 * el listado con filtros y paginación, el historial de asignaciones, la asignación vigente en una
 * fecha (SC-008), el cierre e inserción de una asignación (`asignacion.vigente_hasta`) y el
 * bloqueo FOR UPDATE de los administradores vigentes (FR-016, research D6).
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ConflictoVersionError, ReglaNegocioError } from '../../../shared/errores.js';
import { Asignacion, type AsignacionRegistrada } from '../domain/asignacion.js';
import type { EstadoAcceso } from '../domain/politica-bloqueo.js';
import type { Rol } from '../domain/rol.js';
import { Usuario, type EstadoUsuario, type NuevoUsuario } from '../domain/usuario.js';
import type {
  FiltrosUsuarios,
  PaginaUsuarios,
  RepositorioUsuarios,
} from '../domain/usuario.repository.js';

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

interface FilaAsignacion {
  rol: Rol;
  area_id: string;
  area_nombre: string;
  vigente_desde: Date;
  vigente_hasta: Date | null;
  registrada_por: string | null;
  registrada_por_nombre: string | null;
}

const aAsignacion = (f: FilaAsignacion) =>
  new Asignacion(
    f.rol,
    f.area_id,
    f.area_nombre,
    f.vigente_desde,
    f.vigente_hasta,
    f.registrada_por,
  );

const SELECCION_ASIGNACION = `
  SELECT a.rol, a.area_id, ar.nombre AS area_nombre, a.vigente_desde, a.vigente_hasta,
         a.registrada_por, r.nombre_usuario AS registrada_por_nombre
    FROM administracion.asignacion a
    JOIN administracion.area ar ON ar.id = a.area_id
    LEFT JOIN administracion.usuario r ON r.id = a.registrada_por`;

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

  async guardarContrasenaPropia(id: string, hashContrasena: string): Promise<void> {
    await clienteActual(this.pool).query(
      `UPDATE administracion.usuario
          SET hash_contrasena = $2, hash_contrasena_asignada = NULL,
              debe_cambiar_contrasena = false, actualizado_en = now()
        WHERE id = $1`,
      [id, hashContrasena],
    );
  }

  async obtener(id: string, opciones: { bloquear?: boolean } = {}): Promise<Usuario | null> {
    const { rows } = await clienteActual(this.pool).query<FilaUsuario>(
      `${SELECCION} WHERE u.id = $1${opciones.bloquear ? ' FOR UPDATE OF u' : ''}`,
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

  async listar(filtros: FiltrosUsuarios): Promise<PaginaUsuarios> {
    // La búsqueda no distingue mayúsculas ni tildes (administracion.normalizar_nombre) y usa
    // strpos, que no interpreta % ni _ como comodines.
    const condiciones = `
      WHERE ($1::text IS NULL OR u.estado = $1)
        AND ($2::text IS NULL OR a.rol = $2)
        AND ($3::uuid IS NULL OR a.area_id = $3)
        AND ($4::text IS NULL
             OR strpos(administracion.normalizar_nombre(u.nombre_usuario),
                       administracion.normalizar_nombre($4)) > 0
             OR strpos(administracion.normalizar_nombre(u.nombre_completo),
                       administracion.normalizar_nombre($4)) > 0)`;
    const parametros = [
      filtros.estado ?? null,
      filtros.rol ?? null,
      filtros.areaId ?? null,
      filtros.q?.trim() ? filtros.q : null,
    ];
    const cliente = clienteActual(this.pool);
    const total = await cliente.query<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM administracion.usuario u
         JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
       ${condiciones}`,
      parametros,
    );
    const { rows } = await cliente.query<FilaUsuario>(
      `${SELECCION} ${condiciones}
        ORDER BY u.nombre_usuario_normalizado
        LIMIT $5 OFFSET $6`,
      [...parametros, filtros.tamanoPagina, (filtros.pagina - 1) * filtros.tamanoPagina],
    );
    return { elementos: rows.map(aUsuario), total: total.rows[0]?.total ?? 0 };
  }

  async historialAsignaciones(usuarioId: string): Promise<AsignacionRegistrada[]> {
    const { rows } = await clienteActual(this.pool).query<FilaAsignacion>(
      `${SELECCION_ASIGNACION} WHERE a.usuario_id = $1 ORDER BY a.vigente_desde DESC`,
      [usuarioId],
    );
    return rows.map((f) => ({
      asignacion: aAsignacion(f),
      registradaPorNombreUsuario: f.registrada_por_nombre,
    }));
  }

  async asignacionVigenteEn(usuarioId: string, fecha: Date): Promise<Asignacion | null> {
    // Periodo [vigente_desde, vigente_hasta): el mismo que usa la restricción de exclusión.
    const { rows } = await clienteActual(this.pool).query<FilaAsignacion>(
      `${SELECCION_ASIGNACION}
        WHERE a.usuario_id = $1 AND tstzrange(a.vigente_desde, a.vigente_hasta) @> $2::timestamptz`,
      [usuarioId, fecha],
    );
    return rows[0] ? aAsignacion(rows[0]) : null;
  }

  async cambiarAsignacion(
    usuarioId: string,
    cambio: { cerrada: Asignacion; nueva: Asignacion },
  ): Promise<void> {
    const cliente = clienteActual(this.pool);
    const { rowCount } = await cliente.query(
      `UPDATE administracion.asignacion SET vigente_hasta = $2
        WHERE usuario_id = $1 AND vigente_hasta IS NULL`,
      [usuarioId, cambio.cerrada.vigenteHasta],
    );
    if (rowCount !== 1) throw new Error('El usuario no tenía exactamente una asignación vigente');
    const n = cambio.nueva;
    await cliente.query(
      `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde, registrada_por)
       VALUES ($1, $2, $3, $4, $5)`,
      [usuarioId, n.rol, n.areaId, n.vigenteDesde, n.registradaPor],
    );
  }

  async contarAdministradoresActivos(): Promise<number> {
    // FOR UPDATE de las filas del usuario y de su asignación, siempre en el mismo orden. Una
    // transacción que espera vuelve a evaluar el WHERE con las filas ya confirmadas: si otra
    // desactivó a un administrador o le quitó el rol, ya no lo cuenta (FR-016).
    const { rows } = await clienteActual(this.pool).query<{ id: string }>(
      `SELECT u.id
         FROM administracion.usuario u
         JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
        WHERE a.rol = 'ADMINISTRADOR_SISTEMA' AND u.estado = 'ACTIVO'
        ORDER BY u.id
          FOR UPDATE OF u, a`,
    );
    return rows.length;
  }
}
