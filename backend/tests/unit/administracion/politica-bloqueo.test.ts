// T046 — Política de bloqueo (FR-007; data-model.md › usuario.intentos_fallidos, usuario.bloqueado_hasta).
import {
  PoliticaBloqueo,
  type EstadoAcceso,
} from '../../../src/modules/administracion/domain/politica-bloqueo.js';
import { MINUTO } from './dobles.js';

const ahora = new Date('2026-12-01T14:00:00.000Z');
const sinFallos: EstadoAcceso = { intentosFallidos: 0, bloqueadoHasta: null };

test('los cuatro primeros fallos seguidos solo cuentan', () => {
  const politica = new PoliticaBloqueo(5, 15);
  let estado = sinFallos;
  for (let i = 1; i <= 4; i++) {
    const r = politica.alFallar(estado, ahora);
    expect(r.seBloqueo).toBe(false);
    expect(r.estado).toEqual({ intentosFallidos: i, bloqueadoHasta: null });
    estado = r.estado;
  }
});

test('el quinto fallo seguido fija bloqueado_hasta en ahora + 15 min', () => {
  const r = new PoliticaBloqueo(5, 15).alFallar(
    { intentosFallidos: 4, bloqueadoHasta: null },
    ahora,
  );
  expect(r.seBloqueo).toBe(true);
  expect(r.estado.bloqueadoHasta).toEqual(new Date(ahora.getTime() + 15 * MINUTO));
  // El conteo vuelve a cero: al vencer el bloqueo hay otros 5 intentos.
  expect(r.estado.intentosFallidos).toBe(0);
});

test('durante el bloqueo la cuenta está bloqueada, y al vencer ya no', () => {
  const politica = new PoliticaBloqueo(5, 15);
  const bloqueada = {
    intentosFallidos: 0,
    bloqueadoHasta: new Date(ahora.getTime() + 15 * MINUTO),
  };
  expect(politica.estaBloqueado(bloqueada, ahora)).toBe(true);
  expect(politica.estaBloqueado(bloqueada, new Date(ahora.getTime() + 14 * MINUTO))).toBe(true);
  expect(politica.bloqueoVencido(bloqueada, new Date(ahora.getTime() + 14 * MINUTO))).toBe(false);

  const alVencer = new Date(ahora.getTime() + 15 * MINUTO);
  expect(politica.estaBloqueado(bloqueada, alVencer)).toBe(false);
  expect(politica.bloqueoVencido(bloqueada, alVencer)).toBe(true);
  expect(politica.bloqueoVencido(sinFallos, alVencer)).toBe(false);
});

test('un inicio exitoso pone intentos_fallidos en 0', () => {
  expect(new PoliticaBloqueo(5, 15).alAcertar()).toEqual({
    intentosFallidos: 0,
    bloqueadoHasta: null,
  });
});

test('el número de intentos y los minutos son configurables', () => {
  const politica = new PoliticaBloqueo(3, 5);
  const r = politica.alFallar({ intentosFallidos: 2, bloqueadoHasta: null }, ahora);
  expect(r.seBloqueo).toBe(true);
  expect(r.estado.bloqueadoHasta).toEqual(new Date(ahora.getTime() + 5 * MINUTO));
});
