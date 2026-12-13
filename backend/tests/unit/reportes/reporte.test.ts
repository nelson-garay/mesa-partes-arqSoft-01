// T010 — Conteos del reporte (007, data-model › Reporte.total, Reporte.porEstado, Reporte.pendientes;
// SC-001; FR-005, FR-006, FR-014): los conteos se arman desde las filas por combinación de hechos;
// la suma de los cuatro estados es el total; «pendientes» es solo una agrupación; sin filas → ceros.
import { crearConteos, conteosDesdeFilas } from '../../../src/modules/reportes/domain/reporte.js';
import type { ConteoPorHechos } from '../../../src/modules/reportes/domain/estado-reporte.js';

const fila = (
  archivado: boolean,
  conRespuesta: boolean,
  conDerivacion: boolean,
  cantidad: number,
): ConteoPorHechos => ({ archivado, conRespuesta, conDerivacion, cantidad });

describe('conteosDesdeFilas', () => {
  test('las 8 combinaciones se asignan cada una a exactamente un estado y la suma es el total', () => {
    const filas = [
      fila(false, false, false, 1), // RECIBIDO
      fila(false, false, true, 2), // EN_TRAMITE
      fila(false, true, false, 3), // RESPONDIDO
      fila(false, true, true, 4), // RESPONDIDO
      fila(true, false, false, 5), // ARCHIVADO
      fila(true, false, true, 6), // ARCHIVADO
      fila(true, true, false, 7), // ARCHIVADO
      fila(true, true, true, 8), // ARCHIVADO
    ];
    const c = conteosDesdeFilas(filas);
    expect(c.porEstado).toEqual({ RECIBIDO: 1, EN_TRAMITE: 2, RESPONDIDO: 7, ARCHIVADO: 26 });
    expect(c.total).toBe(36);
    expect(
      c.porEstado.RECIBIDO +
        c.porEstado.EN_TRAMITE +
        c.porEstado.RESPONDIDO +
        c.porEstado.ARCHIVADO,
    ).toBe(c.total);
  });

  test('pendientes = Recibido + En trámite (solo agrupación)', () => {
    const c = conteosDesdeFilas([
      fila(false, false, false, 4),
      fila(false, false, true, 6),
      fila(false, true, true, 9),
      fila(true, true, true, 11),
    ]);
    expect(c.pendientes).toBe(10);
    expect(c.pendientes).toBe(c.porEstado.RECIBIDO + c.porEstado.EN_TRAMITE);
  });

  test('siempre trae los cuatro estados, con 0 si no hay', () => {
    const c = conteosDesdeFilas([fila(false, false, false, 3)]);
    expect(c.porEstado).toEqual({ RECIBIDO: 3, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 });
    expect(Object.keys(c.porEstado).sort()).toEqual(
      ['ARCHIVADO', 'EN_TRAMITE', 'RECIBIDO', 'RESPONDIDO'].sort(),
    );
  });

  test('sin filas: todo en cero y no es un error (FR-014)', () => {
    const c = conteosDesdeFilas([]);
    expect(c).toEqual({
      total: 0,
      porEstado: { RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 },
      pendientes: 0,
    });
  });

  test('no existe ningún campo «atendidos» (FR-006) ni otros que no sean los tres', () => {
    const c = conteosDesdeFilas([fila(true, true, true, 2)]);
    expect(Object.keys(c).sort()).toEqual(['pendientes', 'porEstado', 'total']);
    expect(JSON.stringify(c).toLowerCase()).not.toContain('atendid');
  });

  test('una cantidad que no es un entero ≥ 1 es un error de programación y no se entrega', () => {
    for (const cantidad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => conteosDesdeFilas([fila(false, false, false, cantidad)])).toThrow();
    }
  });
});

describe('crearConteos: el invariante total = suma de los cuatro estados (SC-001)', () => {
  const estados = { RECIBIDO: 1, EN_TRAMITE: 2, RESPONDIDO: 3, ARCHIVADO: 4 };

  test('con la suma correcta se arma, y calcula pendientes', () => {
    expect(crearConteos({ total: 10, porEstado: estados })).toEqual({
      total: 10,
      porEstado: estados,
      pendientes: 3,
    });
  });

  test('con la suma inconsistente el constructor falla', () => {
    expect(() => crearConteos({ total: 11, porEstado: estados })).toThrow(/total/i);
    expect(() => crearConteos({ total: 9, porEstado: estados })).toThrow(/total/i);
  });

  test('rechaza conteos negativos o no enteros', () => {
    expect(() => crearConteos({ total: 0, porEstado: { ...estados, RECIBIDO: -1 } })).toThrow();
    expect(() => crearConteos({ total: 10.5, porEstado: { ...estados, RECIBIDO: 1.5 } })).toThrow();
  });

  test('no hay forma de pasar «pendientes» desde fuera: siempre es la suma de los dos estados', () => {
    const entrada = { total: 10, porEstado: estados, pendientes: 999 };
    const c = crearConteos(entrada);
    expect(c.pendientes).toBe(3);
  });

  test('devuelve una copia: cambiar la entrada después no altera los conteos', () => {
    const entrada = { ...estados };
    const c = crearConteos({ total: 10, porEstado: entrada });
    entrada.RECIBIDO = 500;
    expect(c.porEstado.RECIBIDO).toBe(1);
  });
});
