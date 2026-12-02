// T048 — VerificarSesionUseCase, CerrarSesionUseCase y CambiarContrasenaUseCase
// (FR-002, FR-003, FR-008, FR-032, FR-033, FR-034; data-model.md › sesion.*).
import { CambiarContrasenaUseCase } from '../../../src/modules/administracion/application/cambiar-contrasena.use-case.js';
import { CerrarSesionUseCase } from '../../../src/modules/administracion/application/cerrar-sesion.use-case.js';
import { VerificarSesionUseCase } from '../../../src/modules/administracion/application/verificar-sesion.use-case.js';
import { PoliticaContrasena } from '../../../src/modules/administracion/domain/politica-contrasena.js';
import { generarToken, hashDeToken } from '../../../src/modules/administracion/domain/sesion.js';
import { ContrasenaRechazadaError } from '../../../src/shared/errores.js';
import {
  HORA,
  HashFalso,
  HistorialEnMemoria,
  MINUTO,
  RelojFijo,
  SesionesEnMemoria,
  UowEnMemoria,
  UsuariosEnMemoria,
  crearUsuario,
  listaVacia,
} from './dobles.js';

function preparar(usuario = crearUsuario()) {
  const usuarios = new UsuariosEnMemoria(usuario);
  const sesiones = new SesionesEnMemoria(usuarios);
  const historial = new HistorialEnMemoria();
  const hash = new HashFalso();
  const reloj = new RelojFijo();
  const uow = new UowEnMemoria();
  const verificar = new VerificarSesionUseCase({
    sesiones,
    historial,
    uow,
    reloj,
    inactividadMinutos: 30,
  });
  return { usuarios, sesiones, historial, hash, reloj, uow, verificar, usuario };
}

async function abrirSesion(sesiones: SesionesEnMemoria, usuarioId: string, reloj: RelojFijo) {
  const token = generarToken();
  const sesion = await sesiones.crear({
    tokenHash: hashDeToken(token),
    usuarioId,
    creadaEn: reloj.ahora(),
    expiraAbsoluta: new Date(reloj.ahora().getTime() + 12 * HORA),
  });
  return { token, sesion };
}

describe('VerificarSesionUseCase', () => {
  test('devuelve el usuario con su rol y su área vigentes', async () => {
    const { sesiones, verificar, reloj, usuario } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    expect(await verificar.verificar(token)).toMatchObject({
      id: usuario.id,
      rol: 'OPERADOR_MESA_PARTES',
      areaNombre: 'Tecnologías de la Información',
      sesionId: sesion.id,
    });
  });

  test('un token desconocido o mal formado no vale', async () => {
    const { verificar } = preparar();
    expect(await verificar.verificar(generarToken())).toBeNull();
    expect(await verificar.verificar('no-es-un-token')).toBeNull();
  });

  test('vence a los 30 minutos sin actividad (FR-003) con motivo INACTIVIDAD', async () => {
    const { sesiones, verificar, reloj, usuario, historial } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    reloj.avanzar(29 * MINUTO);
    expect(await verificar.verificar(token)).not.toBeNull();
    reloj.avanzar(31 * MINUTO);
    expect(await verificar.verificar(token)).toBeNull();
    expect(sesiones.porId(sesion.id)?.motivoCierre).toBe('INACTIVIDAD');
    expect(historial.eventos.at(-1)).toMatchObject({
      accion: 'SESION_CERRADA',
      detalle: { motivo: 'INACTIVIDAD' },
    });
  });

  test('vence a las 12 horas aunque haya actividad (FR-034) con motivo DURACION_MAXIMA', async () => {
    const { sesiones, verificar, reloj, usuario } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    for (let i = 0; i < 24; i++) {
      reloj.avanzar(29 * MINUTO);
      expect(await verificar.verificar(token)).not.toBeNull();
    }
    reloj.avanzar(29 * MINUTO); // 12 h 05 min desde el inicio
    expect(await verificar.verificar(token)).toBeNull();
    expect(sesiones.porId(sesion.id)?.motivoCierre).toBe('DURACION_MAXIMA');
  });

  test('la última actividad se actualiza como máximo una vez por minuto', async () => {
    const { sesiones, verificar, reloj, usuario } = preparar();
    const { token } = await abrirSesion(sesiones, usuario.id, reloj);
    reloj.avanzar(30_000);
    await verificar.verificar(token);
    await verificar.verificar(token);
    expect(sesiones.tocadas).toBe(0);
    reloj.avanzar(31_000);
    await verificar.verificar(token);
    await verificar.verificar(token);
    expect(sesiones.tocadas).toBe(1);
  });

  test('un usuario desactivado invalida su sesión (FR-008)', async () => {
    const { sesiones, verificar, reloj, usuario, usuarios } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    usuarios.porId.set(usuario.id, usuario.con({ estado: 'DESACTIVADO' }));
    expect(await verificar.verificar(token)).toBeNull();
    expect(sesiones.porId(sesion.id)?.motivoCierre).toBe('USUARIO_DESACTIVADO');
  });

  test('una sesión cerrada ya no vale', async () => {
    const { sesiones, verificar, reloj, usuario } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    await sesiones.cerrar(sesion.id, 'CIERRE_USUARIO', reloj.ahora());
    expect(await verificar.verificar(token)).toBeNull();
  });
});

describe('CerrarSesionUseCase', () => {
  test('cierra la sesión con CIERRE_USUARIO y registra SESION_CERRADA (FR-002)', async () => {
    const { sesiones, historial, uow, reloj, usuario, verificar } = preparar();
    const { token, sesion } = await abrirSesion(sesiones, usuario.id, reloj);
    await new CerrarSesionUseCase({ sesiones, historial, uow, reloj }).ejecutar({
      sesionId: sesion.id,
    });
    expect(sesiones.porId(sesion.id)?.motivoCierre).toBe('CIERRE_USUARIO');
    expect(historial.eventos).toEqual([
      expect.objectContaining({
        accion: 'SESION_CERRADA',
        entidad: { tipo: 'SESION', id: sesion.id },
        detalle: { motivo: 'CIERRE_USUARIO' },
      }),
    ]);
    expect(await verificar.verificar(token)).toBeNull();
  });
});

describe('CambiarContrasenaUseCase (FR-032, FR-033)', () => {
  const ASIGNADA = 'la contraseña que asignó el admin';
  const NUEVA = 'mi propia frase larga nueva';

  function prepararCambio() {
    const usuario = crearUsuario({
      hashContrasena: `hash:${ASIGNADA}`,
      hashContrasenaAsignada: `hash:${ASIGNADA}`,
      debeCambiarContrasena: true,
    });
    const ctx = preparar(usuario);
    const politica = new PoliticaContrasena(listaVacia, ctx.hash, 15);
    const caso = new CambiarContrasenaUseCase({
      usuarios: ctx.usuarios,
      sesiones: ctx.sesiones,
      historial: ctx.historial,
      hash: ctx.hash,
      politica,
      uow: ctx.uow,
      reloj: ctx.reloj,
    });
    return { ...ctx, caso };
  }

  test('rechaza si la contraseña actual es incorrecta', async () => {
    const { caso, usuario } = prepararCambio();
    const error = await caso
      .ejecutar({
        usuarioId: usuario.id,
        sesionId: 'x',
        contrasenaActual: 'no es la actual',
        contrasenaNueva: NUEVA,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContrasenaRechazadaError);
    expect((error as ContrasenaRechazadaError).motivos).toEqual(['CONTRASENA_ACTUAL_INCORRECTA']);
  });

  test('rechaza elegir como nueva la contraseña asignada', async () => {
    const { caso, usuario } = prepararCambio();
    await expect(
      caso.ejecutar({
        usuarioId: usuario.id,
        sesionId: 'x',
        contrasenaActual: ASIGNADA,
        contrasenaNueva: ASIGNADA,
      }),
    ).rejects.toMatchObject({ motivos: ['IGUAL_A_LA_ASIGNADA'] });
  });

  test('cambia la contraseña, vacía la asignada, quita el cambio pendiente y cierra las demás sesiones', async () => {
    const { caso, usuario, usuarios, sesiones, reloj, historial } = prepararCambio();
    const actual = await abrirSesion(sesiones, usuario.id, reloj);
    const otra = await abrirSesion(sesiones, usuario.id, reloj);

    await caso.ejecutar({
      usuarioId: usuario.id,
      sesionId: actual.sesion.id,
      contrasenaActual: ASIGNADA,
      contrasenaNueva: NUEVA,
    });

    const guardado = (await usuarios.obtener(usuario.id))!;
    expect(guardado.hashContrasena).toBe(`hash:${NUEVA}`);
    expect(guardado.hashContrasenaAsignada).toBeNull();
    expect(guardado.debeCambiarContrasena).toBe(false);

    expect(sesiones.porId(actual.sesion.id)?.cerradaEn).toBeNull();
    expect(sesiones.porId(otra.sesion.id)?.motivoCierre).toBe('CONTRASENA_CAMBIADA');

    expect(historial.eventos).toEqual([
      expect.objectContaining({
        accion: 'CONTRASENA_CAMBIADA',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: 'operador1' },
        detalle: { eraObligatorio: true, sesionesCerradas: 1 },
      }),
    ]);
    expect(JSON.stringify(historial.eventos)).not.toContain(NUEVA);
    expect(JSON.stringify(historial.eventos)).not.toContain(ASIGNADA);
  });
});
