// T086 — Casos de uso de la gestión de usuarios (FR-009 a FR-016, FR-032, FR-033): eventos con
// los valores anteriores y nuevos y sin contraseñas; la reasignación obliga a cambiar la
// contraseña y cierra las sesiones; desactivar cierra las sesiones con USUARIO_DESACTIVADO.
import { CambiarAsignacionUseCase } from '../../../src/modules/administracion/application/cambiar-asignacion.use-case.js';
import { CambiarEstadoUsuarioUseCase } from '../../../src/modules/administracion/application/cambiar-estado-usuario.use-case.js';
import { CrearUsuarioUseCase } from '../../../src/modules/administracion/application/crear-usuario.use-case.js';
import { EditarUsuarioUseCase } from '../../../src/modules/administracion/application/editar-usuario.use-case.js';
import { ReasignarContrasenaUseCase } from '../../../src/modules/administracion/application/reasignar-contrasena.use-case.js';
import { Area } from '../../../src/modules/administracion/domain/area.js';
import { PoliticaContrasena } from '../../../src/modules/administracion/domain/politica-contrasena.js';
import { hashDeToken } from '../../../src/modules/administracion/domain/sesion.js';
import {
  ConflictoVersionError,
  ContrasenaRechazadaError,
  DatosInvalidosError,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../src/shared/errores.js';
import {
  AREA_TI,
  AreasEnMemoria,
  HashFalso,
  HistorialEnMemoria,
  RelojFijo,
  SesionesEnMemoria,
  UowEnMemoria,
  UsuariosEnMemoria,
  crearUsuario,
  listaVacia,
} from './dobles.js';

const MESA = new Area('0193a5c2-0000-7000-8000-0000000000a2', 'Mesa de Partes', 'ACTIVA', 1);
const CERRADA = new Area('0193a5c2-0000-7000-8000-0000000000a3', 'Área Cerrada', 'DESACTIVADA', 2);
const ADMIN_ID = '0193a5c2-0000-7000-8000-0000000000ff';
const OPERADOR_ID = '0193a5c2-0000-7000-8000-000000000001';
const CLAVE = 'una frase inicial bastante larga';

function preparar() {
  const admin = crearUsuario({
    id: ADMIN_ID,
    nombreUsuario: 'admin.ti',
    nombreCompleto: 'Administración TI',
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  const operador = crearUsuario({ id: OPERADOR_ID });
  const usuarios = new UsuariosEnMemoria(admin, operador);
  const areas = new AreasEnMemoria(AREA_TI, MESA, CERRADA);
  const sesiones = new SesionesEnMemoria(usuarios);
  const historial = new HistorialEnMemoria();
  const hash = new HashFalso();
  const politica = new PoliticaContrasena(listaVacia, hash, 15);
  const uow = new UowEnMemoria();
  const reloj = new RelojFijo();
  return {
    usuarios,
    areas,
    sesiones,
    historial,
    hash,
    reloj,
    crear: new CrearUsuarioUseCase({ usuarios, areas, historial, politica, hash, uow, reloj }),
    editar: new EditarUsuarioUseCase({ usuarios, historial, uow }),
    asignar: new CambiarAsignacionUseCase({ usuarios, areas, historial, uow, reloj }),
    estado: new CambiarEstadoUsuarioUseCase({ usuarios, sesiones, historial, uow, reloj }),
    reasignar: new ReasignarContrasenaUseCase({
      usuarios,
      sesiones,
      historial,
      politica,
      hash,
      uow,
      reloj,
    }),
  };
}

async function abrirSesion(sesiones: SesionesEnMemoria, usuarioId: string, n: number) {
  return sesiones.crear({
    tokenHash: hashDeToken(String(n).padStart(43, 'x')),
    usuarioId,
    creadaEn: new Date('2026-12-01T13:00:00.000Z'),
    expiraAbsoluta: new Date('2026-12-02T01:00:00.000Z'),
  });
}

/** Ningún valor del detalle de los eventos contiene la contraseña ni un hash (FR-005). */
function sinSecretos(historial: HistorialEnMemoria, ...secretos: string[]) {
  const texto = JSON.stringify(historial.eventos);
  for (const s of [...secretos, 'hash:']) expect(texto).not.toContain(s);
  for (const e of historial.eventos) {
    for (const clave of Object.keys(e.detalle)) expect(clave).not.toMatch(/contrase|hash/i);
  }
}

async function errorDe(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

describe('CrearUsuarioUseCase', () => {
  const comando = {
    actorId: ADMIN_ID,
    nombreUsuario: ' m.quispe ',
    nombreCompleto: 'María  Quispe',
    rol: 'OPERADOR_MESA_PARTES',
    areaId: MESA.id,
    contrasenaInicial: CLAVE,
  };

  test('crea al usuario activo, con su asignación y el cambio de contraseña pendiente', async () => {
    const { crear, historial, usuarios } = preparar();
    const usuario = await crear.ejecutar(comando);

    expect(usuario).toMatchObject({
      nombreUsuario: 'm.quispe',
      nombreCompleto: 'María Quispe',
      estado: 'ACTIVO',
      debeCambiarContrasena: true,
      hashContrasena: `hash:${CLAVE}`,
    });
    expect(usuario.asignacion).toMatchObject({
      rol: 'OPERADOR_MESA_PARTES',
      areaId: MESA.id,
      registradaPor: ADMIN_ID,
      vigenteHasta: null,
    });
    expect(await usuarios.obtener(usuario.id)).not.toBeNull();

    expect(historial.eventos).toEqual([
      {
        accion: 'USUARIO_CREADO',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: 'm.quispe' },
        detalle: {
          nuevo: {
            nombreUsuario: 'm.quispe',
            nombreCompleto: 'María Quispe',
            rol: 'OPERADOR_MESA_PARTES',
            areaId: MESA.id,
            areaNombre: 'Mesa de Partes',
            estado: 'ACTIVO',
            cambioObligatorioPendiente: true,
          },
        },
      },
    ]);
    sinSecretos(historial, CLAVE);
  });

  test('aplica la política de contraseñas a la inicial (FR-033)', async () => {
    const { crear, historial } = preparar();
    const error = await errorDe(crear.ejecutar({ ...comando, contrasenaInicial: 'corta' }));
    expect(error).toBeInstanceOf(ContrasenaRechazadaError);
    expect((error as ContrasenaRechazadaError).motivos).toContain('MUY_CORTA');

    const conUsuario = await errorDe(
      crear.ejecutar({ ...comando, contrasenaInicial: 'la clave de m.quispe es esta' }),
    );
    expect((conUsuario as ContrasenaRechazadaError).motivos).toContain('IGUAL_AL_USUARIO');
    expect(historial.eventos).toEqual([]);
  });

  test('rechaza un nombre de usuario repetido, aunque el existente esté desactivado (H3-E2)', async () => {
    const { crear, usuarios } = preparar();
    const desactivado = (await usuarios.obtener(OPERADOR_ID))!.con({ estado: 'DESACTIVADO' });
    usuarios.porId.set(OPERADOR_ID, desactivado);
    const error = await errorDe(crear.ejecutar({ ...comando, nombreUsuario: 'OPERADOR1' }));
    expect(error).toBeInstanceOf(ReglaNegocioError);
    expect((error as ReglaNegocioError).codigo).toBe('NOMBRE_DUPLICADO');
  });

  test('exige un área existente y activa (FR-010, FR-019)', async () => {
    const { crear } = preparar();
    const inexistente = await errorDe(
      crear.ejecutar({ ...comando, areaId: '0193a5c2-0000-7000-8000-00000000dead' }),
    );
    expect(inexistente).toBeInstanceOf(DatosInvalidosError);
    const cerrada = await errorDe(crear.ejecutar({ ...comando, areaId: CERRADA.id }));
    expect((cerrada as ReglaNegocioError).codigo).toBe('AREA_DESACTIVADA');
  });
});

describe('EditarUsuarioUseCase', () => {
  test('guarda el nombre completo y registra el anterior y el nuevo', async () => {
    const { editar, historial } = preparar();
    const usuario = await editar.ejecutar({
      usuarioId: OPERADOR_ID,
      version: 1,
      nombreCompleto: 'Operador Primero',
    });
    expect(usuario.nombreCompleto).toBe('Operador Primero');
    expect(usuario.version).toBe(2);
    expect(historial.eventos).toEqual([
      {
        accion: 'USUARIO_EDITADO',
        entidad: { tipo: 'USUARIO', id: OPERADOR_ID, etiqueta: 'operador1' },
        detalle: {
          anterior: { nombreCompleto: 'Operador Uno' },
          nuevo: { nombreCompleto: 'Operador Primero' },
        },
      },
    ]);
  });

  test('con una versión vieja responde conflicto de versión (research D6)', async () => {
    const { editar, historial } = preparar();
    const error = await errorDe(
      editar.ejecutar({ usuarioId: OPERADOR_ID, version: 7, nombreCompleto: 'Otro Nombre' }),
    );
    expect(error).toBeInstanceOf(ConflictoVersionError);
    expect(historial.eventos).toEqual([]);
  });

  test('sin cambios no registra nada; un usuario inexistente da NoEncontrado', async () => {
    const { editar, historial } = preparar();
    const igual = await editar.ejecutar({
      usuarioId: OPERADOR_ID,
      version: 1,
      nombreCompleto: 'Operador Uno',
    });
    expect(igual.version).toBe(1);
    expect(historial.eventos).toEqual([]);
    expect(
      await errorDe(
        editar.ejecutar({
          usuarioId: '0193a5c2-0000-7000-8000-00000000dead',
          version: 1,
          nombreCompleto: 'Nadie Nunca',
        }),
      ),
    ).toBeInstanceOf(NoEncontradoError);
  });
});

describe('CambiarAsignacionUseCase', () => {
  test('cierra la asignación vigente, abre la nueva desde ahora y registra ambas', async () => {
    const { asignar, historial, usuarios, reloj } = preparar();
    const usuario = await asignar.ejecutar({
      actorId: ADMIN_ID,
      usuarioId: OPERADOR_ID,
      version: 1,
      rol: 'USUARIO_AREA',
      areaId: MESA.id,
    });

    expect(usuario.asignacion).toMatchObject({
      rol: 'USUARIO_AREA',
      areaId: MESA.id,
      vigenteDesde: reloj.ahora(),
      registradaPor: ADMIN_ID,
    });
    expect(usuario.version).toBe(2);
    const historico = await usuarios.historialAsignaciones(OPERADOR_ID);
    expect(historico.map((h) => [h.asignacion.rol, h.asignacion.vigenteHasta])).toEqual([
      ['USUARIO_AREA', null],
      ['OPERADOR_MESA_PARTES', reloj.ahora()],
    ]);

    expect(historial.eventos).toEqual([
      {
        accion: 'ASIGNACION_CAMBIADA',
        entidad: { tipo: 'USUARIO', id: OPERADOR_ID, etiqueta: 'operador1' },
        detalle: {
          anterior: {
            rol: 'OPERADOR_MESA_PARTES',
            areaId: AREA_TI.id,
            areaNombre: AREA_TI.nombre,
          },
          nuevo: { rol: 'USUARIO_AREA', areaId: MESA.id, areaNombre: 'Mesa de Partes' },
          vigenteDesde: reloj.ahora().toISOString(),
        },
      },
    ]);
  });

  test('bloquea a los administradores vigentes y no deja al sistema sin ninguno (FR-016)', async () => {
    const { asignar, usuarios, historial } = preparar();
    const error = await errorDe(
      asignar.ejecutar({
        actorId: ADMIN_ID,
        usuarioId: ADMIN_ID,
        version: 1,
        rol: 'OPERADOR_MESA_PARTES',
        areaId: AREA_TI.id,
      }),
    );
    expect((error as ReglaNegocioError).codigo).toBe('ULTIMO_ADMINISTRADOR');
    expect(usuarios.bloqueosDeAdministradores).toBe(1);
    expect(historial.eventos).toEqual([]);
  });

  test('no asigna un área desactivada; exige la versión vigente', async () => {
    const { asignar } = preparar();
    const cerrada = await errorDe(
      asignar.ejecutar({
        actorId: ADMIN_ID,
        usuarioId: OPERADOR_ID,
        version: 1,
        rol: 'USUARIO_AREA',
        areaId: CERRADA.id,
      }),
    );
    expect((cerrada as ReglaNegocioError).codigo).toBe('AREA_DESACTIVADA');
    const vieja = await errorDe(
      asignar.ejecutar({
        actorId: ADMIN_ID,
        usuarioId: OPERADOR_ID,
        version: 3,
        rol: 'USUARIO_AREA',
        areaId: MESA.id,
      }),
    );
    expect(vieja).toBeInstanceOf(ConflictoVersionError);
  });
});

describe('CambiarEstadoUsuarioUseCase', () => {
  test('desactivar cierra todas las sesiones del usuario con USUARIO_DESACTIVADO (FR-008)', async () => {
    const { estado, sesiones, historial } = preparar();
    const s1 = await abrirSesion(sesiones, OPERADOR_ID, 1);
    const s2 = await abrirSesion(sesiones, OPERADOR_ID, 2);
    const delAdmin = await abrirSesion(sesiones, ADMIN_ID, 3);

    const usuario = await estado.ejecutar({
      actorId: ADMIN_ID,
      usuarioId: OPERADOR_ID,
      version: 1,
      estado: 'DESACTIVADO',
    });
    expect(usuario.estado).toBe('DESACTIVADO');
    expect(sesiones.porId(s1.id)?.motivoCierre).toBe('USUARIO_DESACTIVADO');
    expect(sesiones.porId(s2.id)?.motivoCierre).toBe('USUARIO_DESACTIVADO');
    expect(sesiones.porId(delAdmin.id)?.cerradaEn).toBeNull();
    expect(historial.eventos).toEqual([
      {
        accion: 'USUARIO_DESACTIVADO',
        entidad: { tipo: 'USUARIO', id: OPERADOR_ID, etiqueta: 'operador1' },
        detalle: {
          anterior: { estado: 'ACTIVO' },
          nuevo: { estado: 'DESACTIVADO' },
          sesionesCerradas: 2,
        },
      },
    ]);
  });

  test('reactivar registra USUARIO_ACTIVADO', async () => {
    const { estado, historial } = preparar();
    await estado.ejecutar({
      actorId: ADMIN_ID,
      usuarioId: OPERADOR_ID,
      version: 1,
      estado: 'DESACTIVADO',
    });
    const usuario = await estado.ejecutar({
      actorId: ADMIN_ID,
      usuarioId: OPERADOR_ID,
      version: 2,
      estado: 'ACTIVO',
    });
    expect(usuario.estado).toBe('ACTIVO');
    expect(historial.acciones()).toEqual(['USUARIO_DESACTIVADO', 'USUARIO_ACTIVADO']);
    expect(historial.eventos[1]!.detalle).toEqual({
      anterior: { estado: 'DESACTIVADO' },
      nuevo: { estado: 'ACTIVO' },
    });
  });

  test('el mismo estado no cambia nada ni registra eventos', async () => {
    const { estado, historial } = preparar();
    const usuario = await estado.ejecutar({
      actorId: ADMIN_ID,
      usuarioId: OPERADOR_ID,
      version: 1,
      estado: 'ACTIVO',
    });
    expect(usuario.version).toBe(1);
    expect(historial.eventos).toEqual([]);
  });

  test('un administrador no se desactiva a sí mismo ni deja al sistema sin administradores (FR-016)', async () => {
    const { estado, usuarios, historial } = preparar();
    const propio = await errorDe(
      estado.ejecutar({
        actorId: ADMIN_ID,
        usuarioId: ADMIN_ID,
        version: 1,
        estado: 'DESACTIVADO',
      }),
    );
    expect((propio as ReglaNegocioError).codigo).toBe('NO_PUEDE_DESACTIVARSE');

    const otroAdmin = '0193a5c2-0000-7000-8000-0000000000ee';
    const ultimo = await errorDe(
      estado.ejecutar({
        actorId: otroAdmin,
        usuarioId: ADMIN_ID,
        version: 1,
        estado: 'DESACTIVADO',
      }),
    );
    expect((ultimo as ReglaNegocioError).codigo).toBe('ULTIMO_ADMINISTRADOR');
    expect(usuarios.bloqueosDeAdministradores).toBeGreaterThanOrEqual(1);
    expect(historial.eventos).toEqual([]);
  });
});

describe('ReasignarContrasenaUseCase', () => {
  test('obliga a cambiarla, guarda el hash asignado y cierra las sesiones (FR-032)', async () => {
    const { reasignar, sesiones, historial } = preparar();
    const s1 = await abrirSesion(sesiones, OPERADOR_ID, 1);
    const usuario = await reasignar.ejecutar({
      usuarioId: OPERADOR_ID,
      version: 1,
      contrasenaNueva: 'otra frase asignada por la oficina',
    });
    expect(usuario.debeCambiarContrasena).toBe(true);
    expect(usuario.hashContrasena).toBe('hash:otra frase asignada por la oficina');
    expect(usuario.hashContrasenaAsignada).toBe('hash:otra frase asignada por la oficina');
    expect(usuario.version).toBe(2);
    expect(sesiones.porId(s1.id)?.motivoCierre).toBe('CONTRASENA_REASIGNADA');
    expect(historial.eventos).toEqual([
      {
        accion: 'CONTRASENA_REASIGNADA',
        entidad: { tipo: 'USUARIO', id: OPERADOR_ID, etiqueta: 'operador1' },
        detalle: { cambioObligatorioPendiente: true, sesionesCerradas: 1 },
      },
    ]);
    sinSecretos(historial, 'otra frase asignada por la oficina');
  });

  test('aplica la política (FR-033) y el bloqueo optimista', async () => {
    const { reasignar, historial } = preparar();
    const corta = await errorDe(
      reasignar.ejecutar({ usuarioId: OPERADOR_ID, version: 1, contrasenaNueva: 'corta' }),
    );
    expect(corta).toBeInstanceOf(ContrasenaRechazadaError);
    const vieja = await errorDe(
      reasignar.ejecutar({
        usuarioId: OPERADOR_ID,
        version: 9,
        contrasenaNueva: 'otra frase asignada por la oficina',
      }),
    );
    expect(vieja).toBeInstanceOf(ConflictoVersionError);
    expect(historial.eventos).toEqual([]);
  });
});
