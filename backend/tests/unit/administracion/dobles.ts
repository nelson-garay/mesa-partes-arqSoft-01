// Dobles en memoria para probar los casos de uso de Administración sin base de datos
// (plan, "Estrategia de pruebas": repositorios en memoria, principio de Liskov).
import type { UnidadDeTrabajo } from '../../../src/shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../src/shared/reloj.js';
import { ConflictoVersionError, ReglaNegocioError } from '../../../src/shared/errores.js';
import {
  Area,
  normalizarNombre,
  type UsoEnAdministracion,
} from '../../../src/modules/administracion/domain/area.js';
import type { RepositorioAreas } from '../../../src/modules/administracion/domain/area.repository.js';
import type { DerivacionesPendientesDeArea } from '../../../src/modules/administracion/domain/derivaciones-pendientes.port.js';
import {
  Asignacion,
  type AsignacionRegistrada,
} from '../../../src/modules/administracion/domain/asignacion.js';
import {
  CondicionesTipoTramite,
  type NuevaVersionCondiciones,
} from '../../../src/modules/administracion/domain/condiciones-tipo-tramite.js';
import {
  TipoTramite,
  type EstadoTipoTramite,
  type NuevoTipoTramite,
} from '../../../src/modules/administracion/domain/tipo-tramite.js';
import type {
  FiltrosTiposTramite,
  RepositorioTiposTramite,
} from '../../../src/modules/administracion/domain/tipo-tramite.repository.js';
import type { HashContrasena } from '../../../src/modules/administracion/domain/hash-contrasena.port.js';
import type { ListaBloqueadas } from '../../../src/modules/administracion/domain/lista-bloqueadas.port.js';
import type { EstadoAcceso } from '../../../src/modules/administracion/domain/politica-bloqueo.js';
import type {
  AlertaIntegridadResumen,
  ConsultaAlertasIntegridad,
  EventoAdministracion,
  RegistroHistorial,
} from '../../../src/modules/administracion/domain/registro-historial.port.js';
import type { Rol } from '../../../src/modules/administracion/domain/rol.js';
import {
  Sesion,
  type MotivoCierre,
  type NuevaSesion,
  type SesionConUsuario,
} from '../../../src/modules/administracion/domain/sesion.js';
import type { RepositorioSesiones } from '../../../src/modules/administracion/domain/sesion.repository.js';
import {
  Usuario,
  type DatosUsuario,
  type NuevoUsuario,
} from '../../../src/modules/administracion/domain/usuario.js';
import type {
  FiltrosUsuarios,
  PaginaUsuarios,
  RepositorioUsuarios,
} from '../../../src/modules/administracion/domain/usuario.repository.js';

export class RelojFijo implements Reloj {
  constructor(public actual = new Date('2026-12-01T14:00:00.000Z')) {}
  ahora(): Date {
    return new Date(this.actual);
  }
  avanzar(ms: number): void {
    this.actual = new Date(this.actual.getTime() + ms);
  }
}

export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;

/** Hash falso y determinista: `hash:<contraseña>`. Cuenta las verificaciones. */
export class HashFalso implements HashContrasena {
  verificaciones: string[] = [];
  recalcular = false;
  async calcular(contrasena: string) {
    return `hash:${contrasena.normalize('NFKC')}`;
  }
  async verificar(hash: string, contrasena: string) {
    this.verificaciones.push(hash);
    return hash === `hash:${contrasena.normalize('NFKC')}`;
  }
  necesitaRecalculo(hash: string) {
    return this.recalcular && !hash.endsWith('#nuevo');
  }
}

export const listaVacia: ListaBloqueadas = {
  esComun: () => false,
  terminosInstitucionales: () => [],
};

export class HistorialEnMemoria implements RegistroHistorial {
  eventos: EventoAdministracion[] = [];
  async registrar(evento: EventoAdministracion) {
    this.eventos.push(structuredClone(evento));
  }
  acciones() {
    return this.eventos.map((e) => e.accion);
  }
}

export class AlertasEnMemoria implements ConsultaAlertasIntegridad {
  pendientes_: AlertaIntegridadResumen[] = [];
  consultas = 0;
  async pendientes() {
    this.consultas += 1;
    return structuredClone(this.pendientes_);
  }
}

/** Ejecuta la función y luego las acciones posteriores, como una transacción confirmada. */
export class UowEnMemoria implements UnidadDeTrabajo {
  private pendientes: Array<() => Promise<void>> | null = null;
  async ejecutar<T>(fn: () => Promise<T>): Promise<T> {
    if (this.pendientes) return fn();
    this.pendientes = [];
    try {
      const resultado = await fn();
      const acciones = this.pendientes;
      this.pendientes = null;
      for (const accion of acciones) await accion();
      return resultado;
    } finally {
      this.pendientes = null;
    }
  }
  despuesDeConfirmar(accion: () => Promise<void>) {
    if (this.pendientes) this.pendientes.push(accion);
    else void accion();
  }
}

export const AREA_TI = new Area(
  '0193a5c2-0000-7000-8000-0000000000a1',
  'Tecnologías de la Información',
  'ACTIVA',
  1,
);

export function crearUsuario(datos: Partial<DatosUsuario> & { rol?: Rol } = {}): Usuario {
  const { rol = 'OPERADOR_MESA_PARTES', ...resto } = datos;
  return Usuario.reconstruir({
    id: '0193a5c2-0000-7000-8000-000000000001',
    nombreUsuario: 'operador1',
    nombreCompleto: 'Operador Uno',
    hashContrasena: 'hash:una frase larga y segura',
    hashContrasenaAsignada: null,
    debeCambiarContrasena: false,
    estado: 'ACTIVO',
    intentosFallidos: 0,
    bloqueadoHasta: null,
    version: 1,
    asignacion: new Asignacion(rol, AREA_TI.id, AREA_TI.nombre, new Date('2026-01-01'), null, null),
    ...resto,
  });
}

export class UsuariosEnMemoria implements RepositorioUsuarios {
  porId = new Map<string, Usuario>();
  /** Asignaciones cerradas de cada usuario (la vigente está en el usuario). */
  cerradas = new Map<string, Asignacion[]>();
  /** Cuántas veces se bloquearon los administradores vigentes (FOR UPDATE). */
  bloqueosDeAdministradores = 0;
  private creados = 0;
  constructor(...usuarios: Usuario[]) {
    for (const u of usuarios) this.porId.set(u.id, u);
  }
  async buscarPorNombreUsuario(nombreUsuario: string) {
    const clave = nombreUsuario.trim().toLowerCase();
    return [...this.porId.values()].find((u) => u.nombreUsuario.toLowerCase() === clave) ?? null;
  }
  async obtener(id: string) {
    return this.porId.get(id) ?? null;
  }
  async crear(nuevo: NuevoUsuario): Promise<Usuario> {
    if (await this.buscarPorNombreUsuario(nuevo.nombreUsuario)) {
      throw new ReglaNegocioError(
        'Ya existe un usuario con ese nombre de usuario.',
        'NOMBRE_DUPLICADO',
      );
    }
    this.creados += 1;
    const usuario = Usuario.reconstruir({
      id: `0193a5c2-0000-7000-a000-${String(this.creados).padStart(12, '0')}`,
      nombreUsuario: nuevo.nombreUsuario,
      nombreCompleto: nuevo.nombreCompleto,
      hashContrasena: nuevo.hashContrasena,
      hashContrasenaAsignada: nuevo.hashContrasena,
      debeCambiarContrasena: true,
      estado: 'ACTIVO',
      intentosFallidos: 0,
      bloqueadoHasta: null,
      version: 1,
      asignacion: nuevo.asignacion,
    });
    this.porId.set(usuario.id, usuario);
    return usuario;
  }
  async actualizar(usuario: Usuario) {
    const actual = this.porId.get(usuario.id);
    if (!actual || actual.version !== usuario.version) throw new ConflictoVersionError();
    const guardado = Usuario.reconstruir({
      ...datosDe(usuario),
      asignacion: actual.asignacion,
      version: usuario.version + 1,
    });
    this.porId.set(usuario.id, guardado);
    return guardado;
  }
  async guardarAcceso(id: string, estado: EstadoAcceso & { hashContrasena?: string }) {
    const actual = this.porId.get(id)!;
    this.porId.set(id, actual.con(estado));
  }
  async guardarContrasenaPropia(id: string, hashContrasena: string) {
    const actual = this.porId.get(id)!;
    this.porId.set(
      id,
      actual.con({ hashContrasena, hashContrasenaAsignada: null, debeCambiarContrasena: false }),
    );
  }
  async existeAdministrador() {
    return [...this.porId.values()].some((u) => u.asignacion.rol === 'ADMINISTRADOR_SISTEMA');
  }
  async listar(filtros: FiltrosUsuarios): Promise<PaginaUsuarios> {
    const todos = [...this.porId.values()]
      .filter((u) => !filtros.estado || u.estado === filtros.estado)
      .filter((u) => !filtros.rol || u.asignacion.rol === filtros.rol)
      .filter((u) => !filtros.areaId || u.asignacion.areaId === filtros.areaId)
      .sort((a, b) => a.nombreUsuario.localeCompare(b.nombreUsuario));
    const desde = (filtros.pagina - 1) * filtros.tamanoPagina;
    return { elementos: todos.slice(desde, desde + filtros.tamanoPagina), total: todos.length };
  }
  async historialAsignaciones(usuarioId: string): Promise<AsignacionRegistrada[]> {
    const usuario = this.porId.get(usuarioId);
    if (!usuario) return [];
    return [usuario.asignacion, ...(this.cerradas.get(usuarioId) ?? []).toReversed()].map(
      (asignacion) => ({ asignacion, registradaPorNombreUsuario: null }),
    );
  }
  async asignacionVigenteEn(usuarioId: string, fecha: Date) {
    const usuario = this.porId.get(usuarioId);
    if (!usuario) return null;
    return (
      [usuario.asignacion, ...(this.cerradas.get(usuarioId) ?? [])].find((a) =>
        a.vigenteEn(fecha),
      ) ?? null
    );
  }
  async cambiarAsignacion(usuarioId: string, cambio: { cerrada: Asignacion; nueva: Asignacion }) {
    const usuario = this.porId.get(usuarioId)!;
    this.cerradas.set(usuarioId, [...(this.cerradas.get(usuarioId) ?? []), cambio.cerrada]);
    this.porId.set(
      usuarioId,
      Usuario.reconstruir({ ...datosDe(usuario), asignacion: cambio.nueva }),
    );
  }
  async contarAdministradoresActivos() {
    this.bloqueosDeAdministradores += 1;
    return [...this.porId.values()].filter(
      (u) => u.activo && u.asignacion.rol === 'ADMINISTRADOR_SISTEMA',
    ).length;
  }
}

/** Derivaciones que requieren acción por área (003, ADR-015); por defecto, ninguna. */
export class DerivacionesPendientesEnMemoria implements DerivacionesPendientesDeArea {
  porArea = new Map<string, number>();
  async contar(areaId: string) {
    return this.porArea.get(areaId) ?? 0;
  }
}

export class AreasEnMemoria implements RepositorioAreas {
  porId = new Map<string, Area>();
  /** Uso de cada área (usuarios activos y tipos de trámite activos); por defecto, sin uso. */
  uso = new Map<string, UsoEnAdministracion>();
  /** Áreas leídas con FOR UPDATE. */
  bloqueadas: string[] = [];
  constructor(...areas: Area[]) {
    for (const a of areas) this.porId.set(a.id, a);
  }
  private repetida(nombre: string, excepto?: string) {
    return [...this.porId.values()].some(
      (a) => a.id !== excepto && normalizarNombre(a.nombre) === normalizarNombre(nombre),
    );
  }
  async crear(nombre: string): Promise<Area> {
    if (this.repetida(nombre)) {
      throw new ReglaNegocioError('Ya existe un área con ese nombre.', 'NOMBRE_DUPLICADO');
    }
    const area = new Area(`0193a5c2-0000-7000-b000-${this.porId.size}`, nombre, 'ACTIVA', 1);
    this.porId.set(area.id, area);
    return area;
  }
  async obtener(id: string) {
    return this.porId.get(id) ?? null;
  }
  async obtenerParaModificar(id: string) {
    this.bloqueadas.push(id);
    return this.porId.get(id) ?? null;
  }
  async contarUso(id: string): Promise<UsoEnAdministracion> {
    return this.uso.get(id) ?? { usuariosActivos: 0, tiposTramiteActivos: 0 };
  }
  async actualizar(area: Area): Promise<Area> {
    const actual = this.porId.get(area.id);
    if (!actual || actual.version !== area.version) throw new ConflictoVersionError();
    if (this.repetida(area.nombre, area.id)) {
      throw new ReglaNegocioError('Ya existe un área con ese nombre.', 'NOMBRE_DUPLICADO');
    }
    const guardada = new Area(area.id, area.nombre, area.estado, area.version + 1);
    this.porId.set(area.id, guardada);
    return guardada;
  }
  async listar(estado?: 'ACTIVA' | 'DESACTIVADA') {
    return [...this.porId.values()].filter((a) => !estado || a.estado === estado);
  }
  async listarActivas() {
    return this.listar('ACTIVA');
  }
  async primeraCreada() {
    return [...this.porId.values()][0] ?? null;
  }
}

function datosDe(u: Usuario): DatosUsuario {
  return {
    id: u.id,
    nombreUsuario: u.nombreUsuario,
    nombreCompleto: u.nombreCompleto,
    hashContrasena: u.hashContrasena,
    hashContrasenaAsignada: u.hashContrasenaAsignada,
    debeCambiarContrasena: u.debeCambiarContrasena,
    estado: u.estado,
    intentosFallidos: u.intentosFallidos,
    bloqueadoHasta: u.bloqueadoHasta,
    version: u.version,
    asignacion: u.asignacion,
  };
}

export class SesionesEnMemoria implements RepositorioSesiones {
  sesiones: Array<{ sesion: Sesion; tokenHash: Buffer }> = [];
  tocadas = 0;
  constructor(private readonly usuarios: UsuariosEnMemoria) {}

  async crear(nueva: NuevaSesion) {
    const sesion = new Sesion(
      `0193a5c2-0000-7000-9000-${String(this.sesiones.length + 1).padStart(12, '0')}`,
      nueva.usuarioId,
      nueva.creadaEn,
      nueva.creadaEn,
      nueva.expiraAbsoluta,
      null,
      null,
    );
    this.sesiones.push({ sesion, tokenHash: nueva.tokenHash });
    return sesion;
  }
  async buscarPorTokenHash(tokenHash: Buffer): Promise<SesionConUsuario | null> {
    const fila = this.sesiones.find((s) => s.tokenHash.equals(tokenHash));
    if (!fila) return null;
    const usuario = await this.usuarios.obtener(fila.sesion.usuarioId);
    return usuario ? { sesion: fila.sesion, usuario } : null;
  }
  async tocar(id: string, ahora: Date) {
    this.tocadas += 1;
    this.reemplazar(
      id,
      (s) =>
        new Sesion(
          s.id,
          s.usuarioId,
          s.creadaEn,
          ahora,
          s.expiraAbsoluta,
          s.cerradaEn,
          s.motivoCierre,
        ),
    );
  }
  async cerrar(id: string, motivo: MotivoCierre, ahora: Date) {
    const fila = this.sesiones.find((s) => s.sesion.id === id);
    if (!fila || fila.sesion.cerradaEn) return false;
    this.reemplazar(
      id,
      (s) =>
        new Sesion(
          s.id,
          s.usuarioId,
          s.creadaEn,
          s.ultimaActividad,
          s.expiraAbsoluta,
          ahora,
          motivo,
        ),
    );
    return true;
  }
  async cerrarTodasDelUsuario(
    usuarioId: string,
    motivo: MotivoCierre,
    ahora: Date,
    excepto?: string,
  ) {
    let cerradas = 0;
    for (const { sesion } of [...this.sesiones]) {
      if (
        sesion.usuarioId === usuarioId &&
        sesion.id !== excepto &&
        (await this.cerrar(sesion.id, motivo, ahora))
      ) {
        cerradas += 1;
      }
    }
    return cerradas;
  }
  private reemplazar(id: string, cambio: (s: Sesion) => Sesion) {
    const fila = this.sesiones.find((s) => s.sesion.id === id);
    if (fila) fila.sesion = cambio(fila.sesion);
  }
  porId(id: string) {
    return this.sesiones.find((s) => s.sesion.id === id)?.sesion;
  }
}

/** Catálogo en memoria: tipos con todas sus versiones de condiciones. */
export class TiposEnMemoria implements RepositorioTiposTramite {
  tipos = new Map<
    string,
    { id: string; nombre: string; estado: EstadoTipoTramite; version: number }
  >();
  condiciones = new Map<string, CondicionesTipoTramite[]>();
  /** Para simular que la condición vigente apunta a otra área. */
  areaDestinoDe = new Map<string, string>();
  private creados = 0;
  constructor(private readonly areas: AreasEnMemoria) {}

  private armar(id: string): TipoTramite | null {
    const t = this.tipos.get(id);
    if (!t) return null;
    let vigente = this.condiciones.get(id)!.find((c) => c.vigente)!;
    const otra = this.areaDestinoDe.get(id);
    if (otra) vigente = new CondicionesTipoTramite({ ...vigente, areaDestinoId: otra });
    return new TipoTramite(t.id, t.nombre, t.estado, t.version, vigente);
  }

  async crear(nuevo: NuevoTipoTramite): Promise<TipoTramite> {
    const clave = normalizarNombre(nuevo.nombre);
    if ([...this.tipos.values()].some((t) => normalizarNombre(t.nombre) === clave)) {
      throw new ReglaNegocioError(
        'Ya existe un tipo de trámite con ese nombre.',
        'NOMBRE_DUPLICADO',
      );
    }
    this.creados += 1;
    const id = `0193a5c2-0000-7000-d000-${String(this.creados).padStart(12, '0')}`;
    this.tipos.set(id, { id, nombre: nuevo.nombre, estado: 'ACTIVO', version: 1 });
    this.condiciones.set(id, [
      new CondicionesTipoTramite({
        ...nuevo.condiciones,
        id: `${id}-v1`,
        tipoTramiteId: id,
        numeroVersion: 1,
        vigenteHasta: null,
      }),
    ]);
    return this.armar(id)!;
  }
  async obtener(id: string) {
    return this.armar(id);
  }
  async listar(filtros: FiltrosTiposTramite) {
    return [...this.tipos.keys()]
      .map((id) => this.armar(id)!)
      .filter((t) => !filtros.estado || t.estado === filtros.estado)
      .filter(
        (t) => !filtros.areaDestinoId || t.condicionVigente.areaDestinoId === filtros.areaDestinoId,
      );
  }
  async versiones(id: string) {
    return [...(this.condiciones.get(id) ?? [])].sort((a, b) => b.numeroVersion - a.numeroVersion);
  }
  async condicionesVigentesEn(id: string, fecha: Date) {
    return (this.condiciones.get(id) ?? []).find((c) => c.vigenteEn(fecha)) ?? null;
  }
  async ofrecibles() {
    const resultado: TipoTramite[] = [];
    for (const t of await this.listar({ estado: 'ACTIVO' })) {
      const area = await this.areas.obtener(t.condicionVigente.areaDestinoId);
      if (t.esOfrecible(area?.activa ?? false)) resultado.push(t);
    }
    return resultado;
  }
  async actualizar(tipo: TipoTramite) {
    const actual = this.tipos.get(tipo.id);
    if (!actual || actual.version !== tipo.version) throw new ConflictoVersionError();
    this.tipos.set(tipo.id, {
      id: tipo.id,
      nombre: tipo.nombre,
      estado: tipo.estado,
      version: tipo.version + 1,
    });
    return this.armar(tipo.id)!;
  }
  async registrarCondiciones(
    tipoId: string,
    cambio: { cerrada: CondicionesTipoTramite; nueva: NuevaVersionCondiciones },
  ) {
    const lista = this.condiciones.get(tipoId)!.map((c) => (c.vigente ? cambio.cerrada : c));
    lista.push(
      new CondicionesTipoTramite({
        ...cambio.nueva,
        id: `${tipoId}-v${cambio.nueva.numeroVersion}`,
        tipoTramiteId: tipoId,
        vigenteHasta: null,
      }),
    );
    this.condiciones.set(tipoId, lista);
  }
}
