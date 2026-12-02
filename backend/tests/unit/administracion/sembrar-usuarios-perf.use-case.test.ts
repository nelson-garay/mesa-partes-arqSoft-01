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
