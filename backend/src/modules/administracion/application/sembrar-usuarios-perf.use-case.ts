/**
 * SembrarUsuariosPerfUseCase (T127, SC-007): prepara la prueba de rendimiento con k6. Crea
 * operadores y administradores de prueba en el área inicial, con contraseñas aleatorias distintas
 * que cumplen la política (T053), hash Argon2id y SIN cambio pendiente (para que k6 inicie sesión
 * directamente), y registra USUARIO_CREADO con el actor SISTEMA. Devuelve las credenciales.
 * Solo corre con PERF_SIEMBRA=1: nunca debe usarse en producción.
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
}

export class SembrarUsuariosPerfUseCase {
  constructor(private readonly d: DependenciasSembrarUsuariosPerf) {}

  async ejecutar(cantidad: {
    operadores: number;
    administradores: number;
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
    const crear = async (rol: Rol, prefijo: string, n: number) => {
      const lista: Credencial[] = [];
      for (let i = 1; i <= n; i += 1) {
        const nombreUsuario = `perf.${prefijo}.${corrida}.${String(i).padStart(2, '0')}`;
        lista.push(await this.crearUno(nombreUsuario, rol, area.id));
      }
      return lista;
    };
    return {
      areaId: area.id,
      operadores: await crear('OPERADOR_MESA_PARTES', 'op', cantidad.operadores),
      administradores: await crear('ADMINISTRADOR_SISTEMA', 'admin', cantidad.administradores),
    };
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
