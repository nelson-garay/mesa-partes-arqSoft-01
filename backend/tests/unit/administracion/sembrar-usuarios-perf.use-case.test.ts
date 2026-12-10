// T127 — Siembra de usuarios para la prueba k6 (SC-007): 30 operadores y 5 administradores en el
// área inicial, con contraseñas aleatorias distintas que cumplen la política (T053) y sin cambio
// pendiente; USUARIO_CREADO con el actor SISTEMA; se niega a correr si PERF_SIEMBRA no vale 1.
import { SembrarUsuariosPerfUseCase } from '../../../src/modules/administracion/application/sembrar-usuarios-perf.use-case.js';
import { Area } from '../../../src/modules/administracion/domain/area.js';
import { PoliticaContrasena } from '../../../src/modules/administracion/domain/politica-contrasena.js';
import { ReglaNegocioError } from '../../../src/shared/errores.js';
import {
  AREA_TI,
  AreasEnMemoria,
  HashFalso,
  HistorialEnMemoria,
  RelojFijo,
  UowEnMemoria,
  UsuariosEnMemoria,
  listaVacia,
} from './dobles.js';

function preparar(habilitada: boolean) {
  const usuarios = new UsuariosEnMemoria();
  // El área inicial es la primera que se creó, aunque haya otras.
  const areas = new AreasEnMemoria(
    AREA_TI,
    new Area('0193a5c2-0000-7000-8000-0000000000a9', 'Archivo', 'ACTIVA', 1),
  );
  const historial = new HistorialEnMemoria();
  const hash = new HashFalso();
  const caso = new SembrarUsuariosPerfUseCase({
    usuarios,
    areas,
    historial,
    hash,
    politica: new PoliticaContrasena(listaVacia, hash, 15),
    uow: new UowEnMemoria(),
    reloj: new RelojFijo(),
    habilitada,
  });
  return { caso, usuarios, historial };
}

test('se niega a correr si PERF_SIEMBRA no vale 1', async () => {
  const { caso, usuarios } = preparar(false);
  await expect(caso.ejecutar({ operadores: 30, administradores: 5 })).rejects.toBeInstanceOf(
    ReglaNegocioError,
  );
  expect(usuarios.porId.size).toBe(0);
});

test('crea 30 operadores y 5 administradores listos para iniciar sesión', async () => {
  const { caso, usuarios, historial } = preparar(true);
  const credenciales = await caso.ejecutar({ operadores: 30, administradores: 5 });

  expect(credenciales.operadores).toHaveLength(30);
  expect(credenciales.administradores).toHaveLength(5);
  expect(credenciales.areaId).toBe(AREA_TI.id);

  const todas = [...credenciales.operadores, ...credenciales.administradores];
  expect(new Set(todas.map((c) => c.contrasena)).size).toBe(35);
  expect(new Set(todas.map((c) => c.nombreUsuario)).size).toBe(35);

  for (const c of todas) {
    expect([...c.contrasena].length).toBeGreaterThanOrEqual(15);
    const usuario = (await usuarios.buscarPorNombreUsuario(c.nombreUsuario))!;
    expect(usuario.debeCambiarContrasena).toBe(false);
    expect(usuario.hashContrasenaAsignada).toBeNull();
    expect(usuario.hashContrasena).toBe(`hash:${c.contrasena}`);
    expect(usuario.asignacion.areaId).toBe(AREA_TI.id);
  }
  const roles = (lista: typeof todas) =>
    Promise.all(
      lista.map(
        async (c) => (await usuarios.buscarPorNombreUsuario(c.nombreUsuario))!.asignacion.rol,
      ),
    );
  expect(new Set(await roles(credenciales.operadores))).toEqual(new Set(['OPERADOR_MESA_PARTES']));
  expect(new Set(await roles(credenciales.administradores))).toEqual(
    new Set(['ADMINISTRADOR_SISTEMA']),
  );

  expect(historial.eventos).toHaveLength(35);
  for (const e of historial.eventos) {
    expect(e).toMatchObject({ accion: 'USUARIO_CREADO', actor: { tipo: 'SISTEMA' } });
    expect(JSON.stringify(e)).not.toMatch(/hash:|contrasena"/);
  }
});

test('dos siembras seguidas no chocan: cada una usa nombres nuevos', async () => {
  const { caso } = preparar(true);
  const primera = await caso.ejecutar({ operadores: 2, administradores: 1 });
  const segunda = await caso.ejecutar({ operadores: 2, administradores: 1 });
  const nombres = [...primera.operadores, ...segunda.operadores].map((c) => c.nombreUsuario);
  expect(new Set(nombres).size).toBe(4);
});

// T154 (SC-008 de 003): usuarios de área y de Dirección, cada grupo en un área propia distinta de la
// inicial (Mesa de Partes no puede derivar a su propia área), con nombres claramente de prueba.
describe('usuarios de área y de Dirección para la prueba de la 003', () => {
  const cantidad = { operadores: 10, administradores: 1, usuariosArea: 15, direccion: 5 };

  test('crea 15 de área y 5 de Dirección, cada grupo en un área nueva distinta de la inicial', async () => {
    const { caso, usuarios, historial } = preparar(true);
    const c = await caso.ejecutar(cantidad);

    expect(c.usuariosArea).toHaveLength(15);
    expect(c.direccion).toHaveLength(5);
    expect(c.areaAtencionId).toBeTruthy();
    expect(c.areaDireccionId).toBeTruthy();
    expect(new Set([c.areaId, c.areaAtencionId, c.areaDireccionId]).size).toBe(3);

    const asignacion = async (n: string) => (await usuarios.buscarPorNombreUsuario(n))!.asignacion;
    for (const u of c.usuariosArea) {
      expect(u.nombreUsuario).toMatch(/^perf\.area\.[0-9a-f]{6}\.\d{2}$/);
      expect(await asignacion(u.nombreUsuario)).toMatchObject({
        rol: 'USUARIO_AREA',
        areaId: c.areaAtencionId,
      });
    }
    for (const u of c.direccion) {
      expect(u.nombreUsuario).toMatch(/^perf\.dir\.[0-9a-f]{6}\.\d{2}$/);
      expect(await asignacion(u.nombreUsuario)).toMatchObject({
        rol: 'DIRECCION_GENERAL',
        areaId: c.areaDireccionId,
      });
    }
    // Contraseñas distintas entre todas las cuentas, y ninguna sin cambio resuelto.
    const todas = [...c.operadores, ...c.administradores, ...c.usuariosArea, ...c.direccion];
    expect(new Set(todas.map((x) => x.contrasena)).size).toBe(todas.length);

    // Dos AREA_CREADA y un USUARIO_CREADO por cuenta, todo con actor SISTEMA y sin contraseñas.
    expect(historial.eventos.filter((e) => e.accion === 'AREA_CREADA')).toHaveLength(2);
    expect(historial.eventos.filter((e) => e.accion === 'USUARIO_CREADO')).toHaveLength(31);
    for (const e of historial.eventos) {
      expect(e.actor).toMatchObject({ tipo: 'SISTEMA' });
      expect(JSON.stringify(e)).not.toMatch(/hash:|contrasena"/);
    }
  });

  test('sin pedirlos no crea áreas ni usuarios nuevos (la siembra de la 002 no cambia)', async () => {
    const { caso, historial } = preparar(true);
    const c = await caso.ejecutar({ operadores: 2, administradores: 1 });
    expect(c.usuariosArea).toEqual([]);
    expect(c.direccion).toEqual([]);
    expect(c.areaAtencionId).toBeNull();
    expect(c.areaDireccionId).toBeNull();
    expect(historial.eventos.some((e) => e.accion === 'AREA_CREADA')).toBe(false);
  });

  test('dos siembras seguidas no chocan: las áreas y los usuarios llevan la marca de la corrida', async () => {
    const { caso } = preparar(true);
    const a = await caso.ejecutar({ ...cantidad, operadores: 1 });
    const b = await caso.ejecutar({ ...cantidad, operadores: 1 });
    expect(a.areaAtencionId).not.toBe(b.areaAtencionId);
    const nombres = [...a.usuariosArea, ...b.usuariosArea].map((u) => u.nombreUsuario);
    expect(new Set(nombres).size).toBe(30);
  });
});
