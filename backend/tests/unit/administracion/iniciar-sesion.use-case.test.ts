// T047 — IniciarSesionUseCase con repositorios en memoria (FR-001, FR-004, FR-006, FR-007).
import { createHash } from 'node:crypto';
import { IniciarSesionUseCase } from '../../../src/modules/administracion/application/iniciar-sesion.use-case.js';
import { PoliticaBloqueo } from '../../../src/modules/administracion/domain/politica-bloqueo.js';
import { NoAutenticadoError } from '../../../src/shared/errores.js';
import {
  AlertasEnMemoria,
  HORA,
  HashFalso,
  HistorialEnMemoria,
  MINUTO,
  RelojFijo,
  SesionesEnMemoria,
  UowEnMemoria,
  UsuariosEnMemoria,
  crearUsuario,
} from './dobles.js';

const CLAVE = 'una frase larga y segura';
const RELLENO = 'hash:relleno-para-usuarios-inexistentes';

function preparar(usuario = crearUsuario()) {
  const usuarios = new UsuariosEnMemoria(usuario);
  const sesiones = new SesionesEnMemoria(usuarios);
  const historial = new HistorialEnMemoria();
  const hash = new HashFalso();
  const reloj = new RelojFijo();
  const alertas = new AlertasEnMemoria();
  const caso = new IniciarSesionUseCase({
    alertas,
    usuarios,
    sesiones,
    historial,
    hash,
    bloqueo: new PoliticaBloqueo(5, 15),
    uow: new UowEnMemoria(),
    reloj,
    duracionMaximaHoras: 12,
    hashDeRelleno: RELLENO,
  });
  return { caso, usuarios, sesiones, historial, hash, reloj, alertas, id: usuario.id };
}

async function errorDe(promesa: Promise<unknown>) {
  return promesa.then(
    () => {
      throw new Error('Se esperaba un rechazo');
    },
    (e: unknown) => e as NoAutenticadoError,
  );
}

describe('el mismo error en todos los fallos (FR-006)', () => {
  test.each([
    ['usuario inexistente', { nombreUsuario: 'nadie', contrasena: CLAVE }, crearUsuario()],
    [
      'contraseña incorrecta',
      { nombreUsuario: 'operador1', contrasena: 'otra cosa distinta' },
      crearUsuario(),
    ],
    [
      'usuario desactivado',
      { nombreUsuario: 'operador1', contrasena: CLAVE },
      crearUsuario({ estado: 'DESACTIVADO' }),
    ],
    [
      'cuenta bloqueada',
      { nombreUsuario: 'operador1', contrasena: CLAVE },
      crearUsuario({ bloqueadoHasta: new Date('2026-12-01T14:10:00.000Z') }),
    ],
  ])('%s', async (_caso, credenciales, usuario) => {
    const { caso } = preparar(usuario);
    const error = await errorDe(caso.ejecutar(credenciales));
    expect(error).toBeInstanceOf(NoAutenticadoError);
    expect(error.codigo).toBe('CREDENCIALES_INVALIDAS');
    expect(error.message).toBe('Usuario o contraseña incorrectos.');
  });
});

test('si el usuario no existe se calcula igual un hash de relleno y se registra el usuario intentado', async () => {
  const { caso, hash, historial } = preparar();
  await errorDe(caso.ejecutar({ nombreUsuario: 'Nadie.Existe', contrasena: CLAVE }));
  expect(hash.verificaciones).toEqual([RELLENO]);
  expect(historial.eventos).toEqual([
    expect.objectContaining({
      accion: 'INICIO_SESION_FALLIDO',
      actor: { tipo: 'ANONIMO', nombreUsuario: 'Nadie.Existe' },
      detalle: { motivo: 'CREDENCIALES_INVALIDAS' },
    }),
  ]);
});

test('una contraseña incorrecta registra el fallo con su motivo y suma un intento', async () => {
  const { caso, historial, usuarios, id } = preparar();
  await errorDe(caso.ejecutar({ nombreUsuario: 'operador1', contrasena: 'equivocada pero larga' }));
  expect(historial.eventos[0]).toMatchObject({
    accion: 'INICIO_SESION_FALLIDO',
    actor: { tipo: 'USUARIO', id, nombreUsuario: 'operador1', rol: 'OPERADOR_MESA_PARTES' },
    detalle: { motivo: 'CREDENCIALES_INVALIDAS' },
  });
  expect((await usuarios.obtener(id))!.intentosFallidos).toBe(1);
});

test('un usuario desactivado registra el motivo USUARIO_DESACTIVADO', async () => {
  const { caso, historial } = preparar(crearUsuario({ estado: 'DESACTIVADO' }));
  await errorDe(caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE }));
  expect(historial.eventos[0]?.detalle).toEqual({ motivo: 'USUARIO_DESACTIVADO' });
});

test('el quinto fallo bloquea la cuenta y registra CUENTA_BLOQUEADA', async () => {
  const { caso, historial, usuarios, id } = preparar(crearUsuario({ intentosFallidos: 4 }));
  await errorDe(caso.ejecutar({ nombreUsuario: 'operador1', contrasena: 'equivocada pero larga' }));
  expect(historial.acciones()).toEqual(['INICIO_SESION_FALLIDO', 'CUENTA_BLOQUEADA']);
  expect(historial.eventos[1]?.detalle).toEqual({
    bloqueadoHasta: '2026-12-01T14:15:00.000Z',
    intentos: 5,
  });
  expect((await usuarios.obtener(id))!.bloqueadoHasta).toEqual(
    new Date('2026-12-01T14:15:00.000Z'),
  );
});

test('durante el bloqueo no se verifica la contraseña, ni siquiera la correcta', async () => {
  const { caso, hash, historial } = preparar(
    crearUsuario({ bloqueadoHasta: new Date('2026-12-01T14:10:00.000Z') }),
  );
  await errorDe(caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE }));
  expect(hash.verificaciones).toEqual([]);
  expect(historial.eventos[0]?.detalle).toEqual({ motivo: 'CUENTA_BLOQUEADA' });
});

test('el primer intento después del vencimiento registra CUENTA_DESBLOQUEADA con la hora real', async () => {
  const { caso, historial, reloj } = preparar(
    crearUsuario({ bloqueadoHasta: new Date('2026-12-01T14:10:00.000Z') }),
  );
  reloj.avanzar(20 * MINUTO);
  await caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE });
  expect(historial.acciones()).toEqual(['CUENTA_DESBLOQUEADA', 'INICIO_SESION_EXITOSO']);
  expect(historial.eventos[0]?.detalle).toEqual({ bloqueadoHasta: '2026-12-01T14:10:00.000Z' });
});

test('un inicio exitoso crea la sesión, reinicia los intentos y registra INICIO_SESION_EXITOSO', async () => {
  const { caso, historial, sesiones, usuarios, id } = preparar(
    crearUsuario({ intentosFallidos: 3 }),
  );
  const resultado = await caso.ejecutar({ nombreUsuario: ' OPERADOR1 ', contrasena: CLAVE });

  // Token opaco de 32 bytes en base64url; en la base solo se guarda su SHA-256.
  expect(resultado.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const guardada = sesiones.sesiones[0]!;
  expect(guardada.tokenHash.equals(createHash('sha256').update(resultado.token).digest())).toBe(
    true,
  );
  expect(guardada.sesion.expiraAbsoluta).toEqual(
    new Date(Date.parse('2026-12-01T14:00:00.000Z') + 12 * HORA),
  );

  expect(resultado.usuario).toEqual({
    id,
    nombreUsuario: 'operador1',
    nombreCompleto: 'Operador Uno',
    rol: 'OPERADOR_MESA_PARTES',
    areaId: '0193a5c2-0000-7000-8000-0000000000a1',
    areaNombre: 'Tecnologías de la Información',
    debeCambiarContrasena: false,
    sesionId: guardada.sesion.id,
  });
  expect((await usuarios.obtener(id))!.intentosFallidos).toBe(0);
  expect(historial.eventos).toEqual([
    expect.objectContaining({
      accion: 'INICIO_SESION_EXITOSO',
      actor: expect.objectContaining({ tipo: 'USUARIO', id, nombreUsuario: 'operador1' }),
      entidad: { tipo: 'SESION', id: guardada.sesion.id },
    }),
  ]);
});

test('recalcula el hash si cambiaron los parámetros de Argon2id', async () => {
  const { caso, hash, usuarios, id } = preparar();
  hash.recalcular = true;
  hash.calcular = async (c) => `hash:${c}#nuevo`;
  await caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE });
  expect((await usuarios.obtener(id))!.hashContrasena).toBe(`hash:${CLAVE}#nuevo`);
});

test('ningún evento contiene la contraseña escrita (FR-005)', async () => {
  const { caso, historial } = preparar(crearUsuario({ intentosFallidos: 4 }));
  await errorDe(caso.ejecutar({ nombreUsuario: 'operador1', contrasena: 'equivocada pero larga' }));
  await errorDe(caso.ejecutar({ nombreUsuario: 'nadie', contrasena: 'otra equivocada larga' }));
  const texto = JSON.stringify(historial.eventos);
  expect(texto).not.toContain('equivocada');
});

describe('alertas de integridad al iniciar sesión (FR-029, H2-E6)', () => {
  const alerta = {
    id: '0193a5c2-0000-7000-8000-0000000000b1',
    verificacionId: '0193a5c2-0000-7000-8000-0000000000c1',
    creadaEn: '2026-12-01T07:00:00.000Z',
    estado: 'ALTERADA' as const,
    primeraSecuenciaAfectada: 42,
    hallazgos: ['HUELLA_INVALIDA'],
  };

  test('el Administrador del sistema recibe las alertas sin revisar', async () => {
    const { caso, alertas } = preparar(crearUsuario({ rol: 'ADMINISTRADOR_SISTEMA' }));
    alertas.pendientes_ = [alerta];
    const resultado = await caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE });
    expect(resultado.alertasIntegridad).toEqual([alerta]);
  });

  test('los demás roles no las reciben, ni se consultan', async () => {
    const { caso, alertas } = preparar();
    alertas.pendientes_ = [alerta];
    const resultado = await caso.ejecutar({ nombreUsuario: 'operador1', contrasena: CLAVE });
    expect(resultado.alertasIntegridad).toBeUndefined();
    expect(alertas.consultas).toBe(0);
  });
});
