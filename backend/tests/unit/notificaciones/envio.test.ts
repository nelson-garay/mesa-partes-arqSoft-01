// T020 — Entidad Envio y tiempo total de reintentos (research D7; data-model.md › envio.estado,
// envio.ultima_causa).
import { Envio } from '../../../src/modules/notificaciones/domain/envio.js';
import { intervaloTotalReintentos } from '../../../src/modules/notificaciones/domain/intervalo-reintentos.js';

const ahora = new Date('2026-12-02T15:00:00Z');
const nuevo = () =>
  Envio.nuevo({
    id: '0193a5c2-0000-7000-8000-000000000001',
    plantilla: 'CARGO_RECEPCION',
    destinatario: 'Ana@Ejemplo.pe',
    referencia: {
      tipo: 'EXPEDIENTE',
      id: '0193a5c2-0000-7000-8000-000000000002',
      etiqueta: 'EXP-2026-000001',
    },
    contenidoCifrado: Buffer.from('cifrado'),
    incluyeClave: true,
    creadoEn: ahora,
  });

describe('Envio', () => {
  test('nace PENDIENTE, con el destinatario en minúsculas y 0 intentos', () => {
    const e = nuevo();
    expect(e.estado).toBe('PENDIENTE');
    expect(e.destinatario).toBe('ana@ejemplo.pe');
    expect(e.intentos).toBe(0);
  });

  test('ENVIADO borra el contenido cifrado', () => {
    const e = nuevo();
    e.registrarEnviado(ahora);
    expect(e).toMatchObject({
      estado: 'ENVIADO',
      intentos: 1,
      contenidoCifrado: null,
      enviadoEn: ahora,
    });
  });

  test('DESTINATARIO → FALLIDO al primer intento, definitivo', () => {
    const e = nuevo();
    const r = e.registrarFallo({
      causa: 'DESTINATARIO',
      mensaje: '550 no existe',
      ultimoIntento: false,
      ahora,
    });
    expect(r.definitivo).toBe(true);
    expect(e).toMatchObject({
      estado: 'FALLIDO',
      ultimaCausa: 'DESTINATARIO',
      contenidoCifrado: null,
    });
  });

  test('CONFIGURACION y TEMPORAL siguen PENDIENTE hasta el último intento', () => {
    for (const causa of ['CONFIGURACION', 'TEMPORAL'] as const) {
      const e = nuevo();
      expect(
        e.registrarFallo({ causa, mensaje: 'x', ultimoIntento: false, ahora }).definitivo,
      ).toBe(false);
      expect(e.estado).toBe('PENDIENTE');
      expect(e.contenidoCifrado).not.toBeNull();
      expect(e.registrarFallo({ causa, mensaje: 'x', ultimoIntento: true, ahora }).definitivo).toBe(
        true,
      );
      expect(e).toMatchObject({
        estado: 'FALLIDO',
        intentos: 2,
        contenidoCifrado: null,
        fallidoEn: ahora,
      });
    }
  });

  test('el último error se recorta a 500 caracteres (data-model.md › envio.ultimo_error)', () => {
    const e = nuevo();
    e.registrarFallo({ causa: 'TEMPORAL', mensaje: 'x'.repeat(900), ultimoIntento: false, ahora });
    expect(e.ultimoError).toHaveLength(500);
  });

  test('CONTENIDO_INVALIDO → FALLIDO', () => {
    const e = nuevo();
    e.registrarContenidoInvalido(ahora);
    expect(e).toMatchObject({
      estado: 'FALLIDO',
      ultimaCausa: 'CONTENIDO_INVALIDO',
      contenidoCifrado: null,
    });
  });

  test('solo un envío FALLIDO puede reenviarse', () => {
    const e = nuevo();
    expect(e.puedeReenviarse()).toBe(false);
    e.registrarContenidoInvalido(ahora);
    expect(e.puedeReenviarse()).toBe(true);
  });
});

describe('intervaloTotalReintentos (fórmula de pg-boss 12)', () => {
  const horas = (s: number) => Math.round((s / 3600) * 10) / 10;

  test('configuración inicial: 7 reintentos, 360 s, tope de 6 h → entre 12,3 y 18,2 h', () => {
    const r = intervaloTotalReintentos({
      limite: 7,
      esperaSegundos: 360,
      esperaMaximaSegundos: 21_600,
    });
    expect(horas(r.minimoSegundos)).toBe(12.3);
    expect(horas(r.maximoSegundos)).toBe(18.2);
  });

  test('180 s sin tope (la primera versión del plan) → entre 6,35 y 12,7 h', () => {
    const r = intervaloTotalReintentos({ limite: 7, esperaSegundos: 180 });
    expect(r.minimoSegundos / 3600).toBeCloseTo(6.35, 2);
    expect(r.maximoSegundos / 3600).toBeCloseTo(12.7, 2);
  });

  test('con la configuración inicial el máximo queda dentro del plazo de 24 h de la spec', () => {
    const r = intervaloTotalReintentos({
      limite: 7,
      esperaSegundos: 360,
      esperaMaximaSegundos: 21_600,
    });
    expect(r.maximoSegundos).toBeLessThanOrEqual(24 * 3600);
  });

  test('cada espera n está entre retryDelay·2^(n-1) y retryDelay·2^n', () => {
    const r = intervaloTotalReintentos({ limite: 4, esperaSegundos: 1 });
    expect(r).toEqual({ minimoSegundos: 15, maximoSegundos: 30 });
  });
});
