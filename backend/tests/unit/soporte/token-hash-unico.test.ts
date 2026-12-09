// T183 — `verificacion_token_unico` (UNIQUE en token_hash) hacía fallar a veces limpiar-temporales:
// la prueba usaba Buffer.alloc(32, <1 a 250 al azar>), solo 250 valores posibles. Con n filas, la
// probabilidad de colisión es 1 − ∏(1 − k/250): ≈ 16 % con 10 filas y ≈ 50 % con 20 (paradoja del
// cumpleaños). El ayudante nuevo deriva el hash de randomUUID(): 122 bits, sin colisiones prácticas.
import { tokenHashUnico } from '../../integration/soporte/token-hash.js';

test('32 bytes (como exige el CHECK de la columna) y distintos entre sí', () => {
  const vistos = new Set<string>();
  for (let i = 0; i < 5000; i += 1) {
    const hash = tokenHashUnico();
    expect(hash).toHaveLength(32);
    vistos.add(hash.toString('hex'));
  }
  expect(vistos.size).toBe(5000);
});
