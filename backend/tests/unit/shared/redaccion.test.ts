// T025 — Censura de los registros (research D5): ni el token de envío, ni la clave de consulta,
// ni el código de verificación aparecen en el log; los `codigo` de los problemas y del
// expediente sí.
import { pino } from 'pino';
import { RUTAS_REDACTADAS } from '../../../src/shared/http/app.js';

function registrar(fn: (logger: pino.Logger) => void): string {
  const lineas: string[] = [];
  const logger = pino(
    { redact: { paths: RUTAS_REDACTADAS, censor: '[oculto]' } },
    { write: (l: string) => void lineas.push(l) },
  );
  fn(logger);
  return lineas.join('\n');
}

const SECRETOS = {
  token: 'TOKEN-DE-ENVIO-secreto-0123456789abcdefghijklmnopq',
  clave: '7K3Q-M9TX-2HDV',
  codigo: '481516',
  idempotencia: '0193a5c2-0000-7000-8000-0000000000ff',
  cookie: '__Host-sesion=secreta',
};

test('las cabeceras x-token-envio, idempotency-key y cookie se censuran', () => {
  const salida = registrar((l) =>
    l.info({
      req: {
        headers: {
          'x-token-envio': SECRETOS.token,
          'idempotency-key': SECRETOS.idempotencia,
          cookie: SECRETOS.cookie,
        },
      },
    }),
  );
  for (const s of [SECRETOS.token, SECRETOS.idempotencia, SECRETOS.cookie]) {
    expect(salida).not.toContain(s);
  }
  expect(salida).toContain('[oculto]');
});

test('claveConsulta, codigoVerificacion, tokenEnvio y contrasena se censuran en cualquier objeto', () => {
  const salida = registrar((l) => {
    l.info({ respuesta: { claveConsulta: SECRETOS.clave, codigo: 'EXP-2026-000001' } });
    l.info({ cuerpo: { codigoVerificacion: SECRETOS.codigo } });
    l.info({ resultado: { tokenEnvio: SECRETOS.token } });
    l.info({ cuerpo: { contrasena: 'una-contrasena-larga' } });
    l.error({
      err: Object.assign(new Error('falló'), { datos: { claveConsulta: SECRETOS.clave } }),
    });
  });
  for (const s of [SECRETOS.clave, SECRETOS.codigo, SECRETOS.token, 'una-contrasena-larga']) {
    expect(salida).not.toContain(s);
  }
});

test('un campo `codigo` de un problema o el código del expediente sí aparecen', () => {
  const salida = registrar((l) => {
    l.warn({ problema: { codigo: 'VOUCHER_OBLIGATORIO' } });
    l.info({ expediente: { codigo: 'EXP-2026-000001' } });
  });
  expect(salida).toContain('VOUCHER_OBLIGATORIO');
  expect(salida).toContain('EXP-2026-000001');
});
