// T024 — Tiempo REAL de los reintentos de pg-boss 12 (research D7): con retryDelay = 1 s,
// retryLimit = 4 y backoff, la espera antes del reintento n cae entre 2^(n-1) y 2^n segundos,
// y el total entre 15 y 30 s (más el sondeo). Confirma la fórmula con la biblioteca real.
import type {
  CorreoSaliente,
  EnvioCorreo,
} from '../../../src/modules/notificaciones/domain/envio-correo.port.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { esperarA, iniciarNotificacionesDePruebas } from '../soporte/notificaciones.js';

let base: BaseDePruebas;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});
afterAll(async () => {
  await base.cerrar();
});

/** Siempre falla con un error temporal y anota la hora de cada intento. */
class CorreoQueSiempreFalla implements EnvioCorreo {
  readonly intentos: number[] = [];
  async enviar(_correo: CorreoSaliente): Promise<void> {
    this.intentos.push(Date.now());
    throw Object.assign(new Error('451 intente más tarde'), { responseCode: 451 });
  }
}

const MARGEN = 1.6; // sondeo de 0,5 s + mantenimiento y transacciones de cada intento
const mensaje = {
  plantilla: 'CODIGO_VERIFICACION' as const,
  destinatario: 'reintentos@ejemplo.pe',
  referencia: {
    tipo: 'VERIFICACION_CORREO' as const,
    id: '0193a5c2-0000-7000-8000-000000000009',
    etiqueta: 'verificación',
  },
  asunto: 'Código de verificación',
  texto: '123456',
  html: '<p>123456</p>',
  incluyeClave: false,
};

async function medir(
  reintentos: { limite: number; esperaSegundos: number; esperaMaximaSegundos?: number },
  cola: string,
) {
  const correo = new CorreoQueSiempreFalla();
  const s = await iniciarNotificacionesDePruebas(base, {
    reintentos,
    envioCorreo: correo,
    nombreCola: cola,
  });
  try {
    const { envioId } = await s.uow.ejecutar(() => s.notificaciones.programar(mensaje));
    await esperarA(async () => {
      const { rows } = await base.superusuario.query(
        'SELECT estado FROM notificaciones.envio WHERE id = $1',
        [envioId],
      );
      return rows[0]?.estado === 'FALLIDO';
    }, 90_000);
    const esperas = correo.intentos.slice(1).map((t, i) => (t - correo.intentos[i]!) / 1000);
    return { intentos: correo.intentos.length, esperas };
  } finally {
    await s.cerrar();
  }
}

test('retryDelay 1 s, 4 reintentos: cada espera n entre 2^(n-1) y 2^n s; total entre 15 y 30 s', async () => {
  const { intentos, esperas } = await medir({ limite: 4, esperaSegundos: 1 }, 'pruebas.tiempos');
  // eslint-disable-next-line no-console
  console.log('esperas reales (s):', esperas.map((e) => e.toFixed(2)).join(', '));
  expect(intentos).toBe(5);
  esperas.forEach((espera, i) => {
    const n = i + 1;
    expect(espera).toBeGreaterThanOrEqual(2 ** (n - 1) - 0.05);
    expect(espera).toBeLessThanOrEqual(2 ** n + MARGEN);
  });
  const total = esperas.reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThanOrEqual(15 - 0.2);
  expect(total).toBeLessThanOrEqual(30 + MARGEN * 4);
}, 120_000);

test('con retryDelayMax = 2 s ninguna espera supera 2 s (más el margen)', async () => {
  const { intentos, esperas } = await medir(
    { limite: 4, esperaSegundos: 1, esperaMaximaSegundos: 2 },
    'pruebas.tope',
  );
  expect(intentos).toBe(5);
  for (const espera of esperas) expect(espera).toBeLessThanOrEqual(2 + MARGEN);
}, 120_000);
