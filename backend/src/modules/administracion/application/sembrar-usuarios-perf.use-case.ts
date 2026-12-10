/**
 * SembrarUsuariosPerfUseCase (T127, SC-007): prepara la prueba de rendimiento con k6. Crea
 * operadores y administradores de prueba en el área inicial, con contraseñas aleatorias distintas
 * que cumplen la política (T053), hash Argon2id y SIN cambio pendiente (para que k6 inicie sesión
 * directamente), y registra USUARIO_CREADO con el actor SISTEMA. Devuelve las credenciales.
 * Solo corre con PERF_SIEMBRA=1: nunca debe usarse en producción.
 * Para la prueba de la 003 (T154; SC-008) puede crear además usuarios de área y de Dirección, cada
 * grupo en un área nueva propia (Mesa de Partes no puede derivar a su propia área); si no se
 * piden, no crea ni áreas ni usuarios de más.
 */
import { randomBytes } from 'node:crypto';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import { Asignacion } from '../domain/asignacion.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { PoliticaContrasena } from '../domain/politica-contrasena.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { Rol } from '../domain/rol.js';
import { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';

export interface DependenciasSembrarUsuariosPerf {
  usuarios: RepositorioUsuarios;
  areas: RepositorioAreas;
  historial: RegistroHistorial;
  hash: HashContrasena;
  politica: PoliticaContrasena;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  /** PERF_SIEMBRA=1 */
  habilitada: boolean;
}

export interface Credencial {
  nombreUsuario: string;
  contrasena: string;
}

export interface CredencialesPerf {
  areaId: string;
  operadores: Credencial[];
  administradores: Credencial[];
  /** Área de los usuarios de área (nueva, distinta de la inicial); null si no se pidieron. */
  areaAtencionId: string | null;
  /** Área de los usuarios de Dirección (nueva); null si no se pidieron. */
  areaDireccionId: string | null;
  usuariosArea: Credencial[];
  direccion: Credencial[];
}

export class SembrarUsuariosPerfUseCase {
  constructor(private readonly d: DependenciasSembrarUsuariosPerf) {}

  async ejecutar(cantidad: {
    operadores: number;
    administradores: number;
    usuariosArea?: number;
    direccion?: number;
  }): Promise<CredencialesPerf> {
    if (!this.d.habilitada) {
      throw new ReglaNegocioError(
        'La siembra de usuarios de prueba está deshabilitada: solo corre con PERF_SIEMBRA=1.',
        'SIEMBRA_DESHABILITADA',
      );
    }
    const area = await this.d.areas.primeraCreada();
    if (!area) {
      throw new ReglaNegocioError(
        'No hay un área inicial: ejecute antes crear-admin-inicial.',
        'SIN_AREA_INICIAL',
      );
    }
    // Un prefijo por corrida: sembrar dos veces no choca con los nombres anteriores.
    const corrida = randomBytes(3).toString('hex');
    const crear = async (rol: Rol, prefijo: string, n: number, areaId = area.id) => {
      const lista: Credencial[] = [];
      for (let i = 1; i <= n; i += 1) {
        const nombreUsuario = `perf.${prefijo}.${corrida}.${String(i).padStart(2, '0')}`;
        lista.push(await this.crearUno(nombreUsuario, rol, areaId));
      }
      return lista;
    };
    const nUsuariosArea = cantidad.usuariosArea ?? 0;
    const nDireccion = cantidad.direccion ?? 0;
    const areaAtencionId =
      nUsuariosArea > 0 ? await this.crearArea(`Perf atención ${corrida}`) : null;
    const areaDireccionId =
      nDireccion > 0 ? await this.crearArea(`Perf Dirección ${corrida}`) : null;
    return {
      areaId: area.id,
      operadores: await crear('OPERADOR_MESA_PARTES', 'op', cantidad.operadores),
      administradores: await crear('ADMINISTRADOR_SISTEMA', 'admin', cantidad.administradores),
      areaAtencionId,
      areaDireccionId,
      usuariosArea: areaAtencionId
        ? await crear('USUARIO_AREA', 'area', nUsuariosArea, areaAtencionId)
        : [],
      direccion: areaDireccionId
        ? await crear('DIRECCION_GENERAL', 'dir', nDireccion, areaDireccionId)
        : [],
    };
  }

  /** Un área activa de prueba, con su AREA_CREADA (actor SISTEMA), como la crea el administrador. */
  private async crearArea(nombre: string): Promise<string> {
    return this.d.uow.ejecutar(async () => {
      const area = await this.d.areas.crear(nombre);
      await this.d.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'AREA_CREADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: area.nombre },
        detalle: { nuevo: { nombre: area.nombre, estado: area.estado, pruebaDeRendimiento: true } },
      });
      return area.id;
    });
  }

  private async crearUno(nombreUsuario: string, rol: Rol, areaId: string): Promise<Credencial> {
    // 24 caracteres aleatorios en base64url: cumplen la política y no contienen el usuario.
    const contrasena = randomBytes(18).toString('base64url');
    await this.d.politica.exigir(contrasena, { nombreUsuario });
    const hashContrasena = await this.d.hash.calcular(contrasena);

    await this.d.uow.ejecutar(async () => {
      const area = await this.d.areas.obtener(areaId, { bloquear: true });
      const usuario = await this.d.usuarios.crear(
        Usuario.nuevo({
          nombreUsuario,
          nombreCompleto: `Usuario de prueba de rendimiento ${nombreUsuario}`,
          hashContrasena,
          asignacion: Asignacion.nueva({
            rol,
            area,
            desde: this.d.reloj.ahora(),
            registradaPor: null,
          }),
        }),
      );
      // Sin cambio pendiente: k6 inicia sesión y trabaja de inmediato.
      await this.d.usuarios.guardarContrasenaPropia(usuario.id, hashContrasena);
      await this.d.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'USUARIO_CREADO',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: {
          nuevo: {
            nombreUsuario: usuario.nombreUsuario,
            nombreCompleto: usuario.nombreCompleto,
            rol,
            areaId,
            estado: usuario.estado,
            pruebaDeRendimiento: true,
          },
        },
      });
    });
    return { nombreUsuario, contrasena };
  }
}
