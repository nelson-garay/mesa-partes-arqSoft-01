// T017 — Unidad de trabajo (ADR-011): una sola transacción compartida con AsyncLocalStorage.
import { jest } from '@jest/globals';
import { pino } from 'pino';
import { clienteActual } from '../../../src/shared/db/pool.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

let base: BaseDePruebas;
let uow: UnidadDeTrabajoPg;

beforeAll(async () => {
  base = await iniciarBaseDePruebas({ migrar: false });
  await base.superusuario.query('CREATE TABLE prueba_uow (valor text NOT NULL)');
  uow = new UnidadDeTrabajoPg(base.superusuario, pino({ level: 'silent' }));
});

afterAll(async () => {
  await base.cerrar();
});

beforeEach(async () => {
  await base.superusuario.query('TRUNCATE prueba_uow');
});

async function valores(): Promise<string[]> {
  const { rows } = await base.superusuario.query<{ valor: string }>(
    'SELECT valor FROM prueba_uow ORDER BY valor',
  );
  return rows.map((f) => f.valor);
}

function insertar(valor: string) {
  return clienteActual(base.superusuario).query('INSERT INTO prueba_uow (valor) VALUES ($1)', [
    valor,
  ]);
}

test('confirma la transacción cuando la función termina bien', async () => {
  await uow.ejecutar(async () => {
    await insertar('a');
    await insertar('b');
  });
  expect(await valores()).toEqual(['a', 'b']);
});

test('revierte todo cuando la función lanza un error', async () => {
  await expect(
    uow.ejecutar(async () => {
      await insertar('a');
      throw new Error('falla a mitad de la operación');
    }),
  ).rejects.toThrow('falla a mitad de la operación');
  expect(await valores()).toEqual([]);
});

test('las llamadas anidadas reutilizan la transacción abierta', async () => {
  let pidExterno = 0;
  let pidInterno = 0;
  await expect(
    uow.ejecutar(async () => {
      pidExterno = (await clienteActual(base.superusuario).query('SELECT pg_backend_pid() AS p'))
        .rows[0].p;
      await insertar('externo');
      await uow.ejecutar(async () => {
        pidInterno = (await clienteActual(base.superusuario).query('SELECT pg_backend_pid() AS p'))
          .rows[0].p;
        await insertar('interno');
      });
      throw new Error('revierte también lo del nivel interno');
    }),
  ).rejects.toThrow();
  expect(pidInterno).toBe(pidExterno);
  expect(await valores()).toEqual([]);
});

test('fuera de una transacción, clienteActual usa el pool', async () => {
  await insertar('suelto');
  expect(await valores()).toEqual(['suelto']);
});

test('despuesDeConfirmar se ejecuta solo después de un commit exitoso', async () => {
  const visto: string[][] = [];
  await uow.ejecutar(async () => {
    await insertar('x');
    uow.despuesDeConfirmar(async () => {
      // Al ejecutarse, el cambio ya está confirmado y lo ve otra conexión.
      visto.push(await valores());
    });
    expect(visto).toEqual([]);
  });
  expect(visto).toEqual([['x']]);
});

test('despuesDeConfirmar nunca se ejecuta si la transacción se revierte', async () => {
  const accion = jest.fn(async () => undefined);
  await expect(
    uow.ejecutar(async () => {
      uow.despuesDeConfirmar(accion);
      throw new Error('revertir');
    }),
  ).rejects.toThrow();
  expect(accion).not.toHaveBeenCalled();
});

test('un error en una acción posterior no deshace la operación ya confirmada', async () => {
  await uow.ejecutar(async () => {
    await insertar('confirmado');
    uow.despuesDeConfirmar(async () => {
      throw new Error('falla la acción posterior');
    });
  });
  expect(await valores()).toEqual(['confirmado']);
});
