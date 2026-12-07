// T029 — Clave de consulta (FR-017, research D5).
import {
  ALFABETO_CLAVE,
  generarClaveConsulta,
  normalizarClave,
} from '../../../src/modules/recepcion/domain/clave-consulta.js';

describe('clave de consulta', () => {
  test('12 caracteres Crockford Base32, sin I, L, O ni U, en tres grupos', () => {
    const clave = generarClaveConsulta();
    expect(clave).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(ALFABETO_CLAVE).toHaveLength(32);
    for (const letra of 'ILOU') expect(ALFABETO_CLAVE).not.toContain(letra);
  });

  test('la comparación ignora guiones, espacios y mayúsculas', () => {
    expect(normalizarClave('7k3q-m9tx-2hdv')).toBe('7K3QM9TX2HDV');
    expect(normalizarClave(' 7K3Q M9TX 2HDV ')).toBe('7K3QM9TX2HDV');
  });

  test('10 000 claves generadas no se repiten', () => {
    const claves = new Set(Array.from({ length: 10_000 }, () => generarClaveConsulta()));
    expect(claves.size).toBe(10_000);
  });
});
