// T041 — Migración 011 (data-model.md §2.1): `consulta.contador_intento` con su clave primaria
// (tipo, clave), sus restricciones y los permisos del rol de la aplicación (solo esa tabla).
import { randomBytes } from 'node:crypto';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from './soporte/base-de-datos.js';

const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const SIN_PERMISO = '42501';

let base: BaseDePruebas;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});
afterAll(async () => {
  await base?.cerrar();
});

const insertar = (cambios: Record<string, unknown> = {}) => {
  const fila = {
    tipo: 'CODIGO',
    clave: randomBytes(32),
    ventana_desde: new Date(),
    intentos: 1,
    ...cambios,
  };
  const columnas = Object.keys(fila);
  return base.app.query(
    `INSERT INTO consulta.contador_intento (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(fila),
  );
};

describe('consulta.contador_intento', () => {
  test('acepta un contador válido de cada tipo', async () => {
    await insertar({ tipo: 'CODIGO' });
    await insertar({ tipo: 'ORIGEN' });
  });

  test('la clave primaria es (tipo, clave): el mismo HMAC puede estar en ambos tipos', async () => {
    const clave = randomBytes(32);
    await insertar({ tipo: 'CODIGO', clave });
    await insertar({ tipo: 'ORIGEN', clave });
    expect(await codigoDeError(() => insertar({ tipo: 'CODIGO', clave }))).toBe(VIOLA_UNICO);
  });

  test.each([
    ['tipo desconocido', { tipo: 'OTRO' }],
    ['clave que no es un HMAC-SHA256 (32 bytes)', { clave: randomBytes(16) }],
    ['intentos negativos', { intentos: -1 }],
  ])('rechaza %s', async (_nombre, cambios) => {
    expect(await codigoDeError(() => insertar(cambios))).toBe(VIOLA_CHECK);
  });

  test('el rol de la aplicación puede actualizar y borrar solo esta tabla', async () => {
    const clave = randomBytes(32);
    await insertar({ clave });
    await base.app.query('UPDATE consulta.contador_intento SET intentos = 2 WHERE clave = $1', [
      clave,
    ]);
    await base.app.query('DELETE FROM consulta.contador_intento WHERE clave = $1', [clave]);
    await expect(base.app.query('CREATE TABLE consulta.intruso (id int)')).rejects.toMatchObject({
      code: SIN_PERMISO,
    });
  });

  test('tiene el índice de vencimiento para la limpieza', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = 'consulta' AND indexname = 'contador_intento_vencimiento'`,
    );
    expect(rows).toHaveLength(1);
  });
});
