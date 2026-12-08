// T026 — Configuración de 002 (T002, research D1–D13): valores por defecto, secretos
// obligatorios de 32 bytes, valores permitidos y la salvaguarda de Mailpit en producción.
import { randomBytes } from 'node:crypto';
import { cargarConfig } from '../../../src/shared/config.js';

const SECRETOS = {
  SECRETO_VERIFICACION: randomBytes(32).toString('base64'),
  CLAVE_CIFRADO_NOTIFICACIONES: randomBytes(32).toString('base64'),
};
const base = { DB_APP_PASSWORD: 'x', ...SECRETOS };

test('valores por defecto de .env.example', () => {
  const c = cargarConfig(base);
  expect(c.notificaciones).toMatchObject({
    reintentos: 7,
    esperaSegundos: 360,
    esperaMaximaSegundos: 21_600,
  });
  expect(c.notificaciones.claveCifrado).toHaveLength(32);
  expect(c.correo).toMatchObject({ puerto: 587, seguro: false });
  expect(c.recepcion).toMatchObject({
    codigoFormato: 'EXP-{AAAA}-{NNNNNN}',
    fechaPresentacionModo: 'MISMA_FECHA',
    horario: { dias: [1, 2, 3, 4, 5], inicio: '08:00', fin: '16:00' },
    adjuntoMaximoMb: 10,
    envioMaximoMb: 30,
    zipDescomprimidoMaximoMb: 50,
    zipArchivosMaximo: 50,
    adjuntoTemporalHoras: 2,
    verificacion: { codigoMinutos: 10, intentos: 5, tokenMinutos: 60 },
    limites: {
      codigosIp: 10,
      codigosCorreo: 3,
      confirmacionesIp: 30,
      adjuntosIp: 60,
      adjuntosToken: 20,
      enviosIp: 10,
      cargoIp: 20,
    },
    avisoDatos: { ruta: '/app/config/aviso-finalidad-datos.txt', validado: false },
    documentosVerificacionCron: '0 3 * * 0',
  });
  expect(c.recepcion.secretoVerificacion).toHaveLength(32);
});

test('los dos secretos son obligatorios y de 32 bytes en base64', () => {
  expect(() => cargarConfig({ DB_APP_PASSWORD: 'x' })).toThrow(/SECRETO_VERIFICACION/);
  expect(() =>
    cargarConfig({ ...base, CLAVE_CIFRADO_NOTIFICACIONES: randomBytes(16).toString('base64') }),
  ).toThrow(/CLAVE_CIFRADO_NOTIFICACIONES/);
});

test('el modo de la fecha de presentación solo admite MISMA_FECHA o SIGUIENTE_DIA_HABIL', () => {
  expect(
    cargarConfig({ ...base, FECHA_PRESENTACION_MODO: 'SIGUIENTE_DIA_HABIL' }).recepcion
      .fechaPresentacionModo,
  ).toBe('SIGUIENTE_DIA_HABIL');
  expect(() => cargarConfig({ ...base, FECHA_PRESENTACION_MODO: 'OTRO' })).toThrow(
    /FECHA_PRESENTACION_MODO/,
  );
});

test('el formato del código debe tener {AAAA} y {N…}', () => {
  expect(() => cargarConfig({ ...base, CODIGO_EXPEDIENTE_FORMATO: 'EXP-{NNNN}' })).toThrow(
    /CODIGO_EXPEDIENTE_FORMATO/,
  );
  expect(() => cargarConfig({ ...base, CODIGO_EXPEDIENTE_FORMATO: 'EXP-{AAAA}' })).toThrow(
    /CODIGO_EXPEDIENTE_FORMATO/,
  );
  expect(
    cargarConfig({ ...base, CODIGO_EXPEDIENTE_FORMATO: 'MP{AAAA}{NNNN}' }).recepcion.codigoFormato,
  ).toBe('MP{AAAA}{NNNN}');
});

test('AVISO_DATOS_VALIDADO es booleano', () => {
  expect(
    cargarConfig({ ...base, AVISO_DATOS_VALIDADO: 'true' }).recepcion.avisoDatos.validado,
  ).toBe(true);
  expect(() => cargarConfig({ ...base, AVISO_DATOS_VALIDADO: 'quizá' })).toThrow(
    /AVISO_DATOS_VALIDADO/,
  );
});

test('días y horas del horario de atención', () => {
  expect(cargarConfig({ ...base, HORARIO_ATENCION_DIAS: '1,3,5' }).recepcion.horario.dias).toEqual([
    1, 3, 5,
  ]);
  expect(() => cargarConfig({ ...base, HORARIO_ATENCION_DIAS: '0-8' })).toThrow(
    /HORARIO_ATENCION_DIAS/,
  );
  expect(() => cargarConfig({ ...base, HORARIO_ATENCION_INICIO: '8' })).toThrow(
    /HORARIO_ATENCION_INICIO/,
  );
});

test('salvaguarda: en producción el backend no arranca apuntando a Mailpit (ADR-013)', () => {
  expect(() => cargarConfig({ ...base, NODE_ENV: 'production', SMTP_SERVIDOR: 'mailpit' })).toThrow(
    /Mailpit/,
  );
  expect(
    cargarConfig({ ...base, NODE_ENV: 'test', SMTP_SERVIDOR: 'mailpit' }).correo.servidor,
  ).toBe('mailpit');
});

describe('NOTIFICACIONES_CONCURRENCIA (research D7)', () => {
  test('vale 3 si no se define y acepta un entero desde 1', () => {
    expect(cargarConfig(base).notificaciones.concurrencia).toBe(3);
    for (const [texto, valor] of [
      ['1', 1],
      ['10', 10],
    ] as const) {
      const c = cargarConfig({ ...base, NOTIFICACIONES_CONCURRENCIA: texto });
      expect(c.notificaciones.concurrencia).toBe(valor);
    }
  });

  test('una variable vacía cuenta como no definida', () => {
    const c = cargarConfig({ ...base, NOTIFICACIONES_CONCURRENCIA: '' });
    expect(c.notificaciones.concurrencia).toBe(3);
  });

  test.each(['0', '-1', '2.5', 'muchos'])('no arranca con «%s»', (valor) => {
    expect(() => cargarConfig({ ...base, NOTIFICACIONES_CONCURRENCIA: valor })).toThrow(
      /NOTIFICACIONES_CONCURRENCIA/,
    );
  });
});
