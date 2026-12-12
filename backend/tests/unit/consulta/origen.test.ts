// T038 — Normalización del origen (005, research D3): IPv4 completa, IPv6 por prefijo /64,
// `::ffff:a.b.c.d` como IPv4 y entradas inválidas en un origen fijo (que cuenta como un solo origen).
import {
  ORIGEN_DESCONOCIDO,
  normalizarOrigen,
} from '../../../src/modules/consulta/domain/origen.js';

describe('normalizarOrigen', () => {
  test.each([
    ['IPv4 completa', '190.12.34.56', '190.12.34.56'],
    ['IPv4 con ceros no se altera', '10.0.0.1', '10.0.0.1'],
    ['IPv4 mapeada en IPv6', '::ffff:190.12.34.56', '190.12.34.56'],
    ['IPv4 mapeada en mayúsculas', '::FFFF:1.2.3.4', '1.2.3.4'],
    ['IPv4 mapeada en hexadecimal', '::ffff:c00c:2238', '192.12.34.56'],
    ['IPv6 completa: prefijo /64', '2001:db8:abcd:12:1:2:3:4', '2001:db8:abcd:12::/64'],
    ['IPv6 comprimida: prefijo /64', '2001:db8::1', '2001:db8:0:0::/64'],
    [
      'IPv6 en mayúsculas y con ceros: prefijo /64',
      '2001:0DB8:00AB:0012:0:0:0:1',
      '2001:db8:ab:12::/64',
    ],
    [
      'dos IPv6 del mismo /64 son el mismo origen',
      '2001:db8:1:2:ffff:ffff:ffff:ffff',
      '2001:db8:1:2::/64',
    ],
    ['bucle local IPv6', '::1', '0:0:0:0::/64'],
    ['con zona', 'fe80::1%eth0', 'fe80:0:0:0::/64'],
  ])('%s', (_nombre, entrada, esperado) => {
    expect(normalizarOrigen(entrada)).toBe(esperado);
  });

  test('dos direcciones del mismo /64 dan el mismo origen y de otro /64, uno distinto', () => {
    expect(normalizarOrigen('2001:db8:1:2::1')).toBe(normalizarOrigen('2001:db8:1:2:aaaa::9'));
    expect(normalizarOrigen('2001:db8:1:3::1')).not.toBe(normalizarOrigen('2001:db8:1:2::1'));
  });

  test.each([
    undefined,
    '',
    '   ',
    'no-es-una-ip',
    '999.1.1.1',
    '1.2.3',
    '1.2.3.4.5',
    '2001:db8::zz',
    '2001:db8:1:2:3:4:5:6:7',
    ':::',
    "1.2.3.4'; DROP TABLE x;--",
  ])('entrada inválida %p → origen fijo', (entrada) => {
    expect(normalizarOrigen(entrada)).toBe(ORIGEN_DESCONOCIDO);
  });
});
