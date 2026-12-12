/**
 * Origen de una consulta (T052; research D3): la clave de los contadores por origen. IPv4 completa;
 * IPv6 por prefijo /64 (quien tiene un bloque IPv6 rota entre miles de millones de direcciones);
 * `::ffff:a.b.c.d` como IPv4. Una entrada que no es una IP válida cuenta como un origen fijo: nunca
 * deja una consulta sin contar. Función pura: la dirección en claro no se guarda en ningún lado.
 */
export const ORIGEN_DESCONOCIDO = 'desconocido';

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function ipv4(texto: string): number[] | null {
  const m = IPV4.exec(texto);
  if (!m) return null;
  const octetos = m.slice(1, 5).map(Number);
  return octetos.every((o) => o >= 0 && o <= 255) ? octetos : null;
}

/** Los 8 grupos de 16 bits de una IPv6, o null si no es válida. */
function ipv6(texto: string): number[] | null {
  let t = texto;
  // Un IPv4 al final ocupa los dos últimos grupos.
  const ultimo = t.lastIndexOf(':');
  const cola = ipv4(t.slice(ultimo + 1));
  if (cola) {
    t =
      t.slice(0, ultimo + 1) +
      ((cola[0]! << 8) | cola[1]!).toString(16) +
      ':' +
      ((cola[2]! << 8) | cola[3]!).toString(16);
  }
  if (t.split('::').length > 2 || /:::/.test(t)) return null;
  const [izq = '', der = ''] = t.split('::');
  const separar = (s: string) => (s === '' ? [] : s.split(':'));
  const a = separar(izq);
  const b = separar(der);
  const comprimida = t.includes('::');
  if (comprimida ? a.length + b.length > 7 : a.length !== 8) return null;
  const grupos = comprimida ? [...a, ...Array<string>(8 - a.length - b.length).fill('0'), ...b] : a;
  if (!grupos.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  return grupos.map((g) => parseInt(g, 16));
}

export function normalizarOrigen(ip: string | undefined): string {
  const texto = (ip ?? '').trim().split('%')[0]!.toLowerCase();
  if (texto === '') return ORIGEN_DESCONOCIDO;
  const v4 = ipv4(texto);
  if (v4) return v4.join('.');
  if (!texto.includes(':')) return ORIGEN_DESCONOCIDO;
  const g = ipv6(texto);
  if (!g) return ORIGEN_DESCONOCIDO;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff].join('.');
  }
  return `${g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(':')}::/64`;
}
