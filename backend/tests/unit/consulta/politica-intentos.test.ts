// T040 — PoliticaIntentos (005, research D2, ADR-017; FR-017): reservar antes de verificar, bloqueo
// solo cuando los intentos SUPERAN el máximo, sin extender el bloqueo y con ventana fija.
import {
  PoliticaIntentos,
  type EstadoContador,
} from '../../../src/modules/consulta/domain/politica-intentos.js';

const MIN = 60_000;
const t0 = new Date('2026-12-12T15:00:00.000Z');
const en = (minutos: number) => new Date(t0.getTime() + minutos * MIN);
const codigo = new PoliticaIntentos({ intentos: 5, ventanaMinutos: 15, bloqueoMinutos: 15 });

/** Aplica n reservas seguidas en el mismo instante. */
function reservar(
  politica: PoliticaIntentos,
  n: number,
  ahora = t0,
  desde?: EstadoContador | null,
) {
  let estado: EstadoContador | null = desde ?? null;
  const resultados = [];
  for (let i = 0; i < n; i++) {
    const r = politica.reservar(estado, ahora);
    estado = r.estado;
    resultados.push(r);
  }
  return { estado, resultados };
}

describe('PoliticaIntentos.reservar', () => {
  test('la primera reserva abre la ventana con 1 intento', () => {
    const r = codigo.reservar(null, t0);
    expect(r.permitido).toBe(true);
    expect(r.fijoElBloqueo).toBe(false);
    expect(r.estado).toEqual({ ventanaDesde: t0, intentos: 1, bloqueadoHasta: null });
  });

  test('con el máximo en 5, los intentos 1 a 5 pasan y el sexto fija el bloqueo una sola vez', () => {
    const { resultados } = reservar(codigo, 6);
    expect(resultados.slice(0, 5).every((r) => r.permitido)).toBe(true);
    expect(resultados[5]!.permitido).toBe(false);
    expect(resultados[5]!.fijoElBloqueo).toBe(true);
    expect(resultados[5]!.bloqueadoHasta).toEqual(en(15));
  });

  test('un contador bloqueado no suma ni extiende el bloqueo', () => {
    const { estado } = reservar(codigo, 6);
    const r = codigo.reservar(estado, en(5));
    expect(r.permitido).toBe(false);
    expect(r.fijoElBloqueo).toBe(false);
    expect(r.estado).toEqual(estado);
    expect(r.bloqueadoHasta).toEqual(en(15));
  });

  test('al vencer el bloqueo, la siguiente reserva reinicia la ventana', () => {
    const { estado } = reservar(codigo, 6);
    const r = codigo.reservar(estado, en(15));
    expect(r.permitido).toBe(true);
    expect(r.estado).toEqual({ ventanaDesde: en(15), intentos: 1, bloqueadoHasta: null });
  });

  test('al vencer la ventana sin bloqueo, la siguiente reserva reinicia el conteo', () => {
    const { estado } = reservar(codigo, 4);
    const r = codigo.reservar(estado, en(15));
    expect(r.estado).toEqual({ ventanaDesde: en(15), intentos: 1, bloqueadoHasta: null });
  });

  test('dentro de la ventana, los intentos se acumulan', () => {
    const { estado } = reservar(codigo, 3);
    const r = codigo.reservar(estado, en(14));
    expect(r.estado.intentos).toBe(4);
    expect(r.permitido).toBe(true);
  });

  test('usa los valores configurados, no los iniciales', () => {
    const origen = new PoliticaIntentos({ intentos: 20, ventanaMinutos: 60, bloqueoMinutos: 60 });
    const { resultados, estado } = reservar(origen, 21);
    expect(resultados.slice(0, 20).every((r) => r.permitido)).toBe(true);
    expect(resultados[20]!.permitido).toBe(false);
    expect(estado!.bloqueadoHasta).toEqual(en(60));
    const otra = new PoliticaIntentos({ intentos: 1, ventanaMinutos: 1, bloqueoMinutos: 2 });
    const { resultados: dos } = reservar(otra, 2);
    expect(dos.map((r) => r.permitido)).toEqual([true, false]);
    expect(dos[1]!.bloqueadoHasta).toEqual(en(2));
  });
});

describe('PoliticaIntentos.devolver', () => {
  test('un acierto devuelve su reserva', () => {
    const { estado } = reservar(codigo, 3);
    expect(codigo.devolver(estado!, estado!.ventanaDesde).intentos).toBe(2);
  });

  test('no baja de 0', () => {
    const vacio: EstadoContador = { ventanaDesde: t0, intentos: 0, bloqueadoHasta: null };
    expect(codigo.devolver(vacio, t0).intentos).toBe(0);
  });

  test('no desbloquea un contador bloqueado ni toca otra ventana', () => {
    const { estado } = reservar(codigo, 6);
    expect(codigo.devolver(estado!, estado!.ventanaDesde)).toEqual(estado);
    const otra = { ventanaDesde: en(30), intentos: 2, bloqueadoHasta: null };
    expect(codigo.devolver(otra, t0)).toEqual(otra);
  });
});
