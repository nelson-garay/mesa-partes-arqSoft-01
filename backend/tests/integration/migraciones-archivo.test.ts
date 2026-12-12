// T073 — Migración 012 (005; data-model.md §3): `derivacion.archivo_expediente` (solo inserción, única
// por expediente), la marca `derivacion.derivacion.archivada_en` (nula → un valor, una vez; lo demás
// sigue inmutable), `recepcion.expediente.archivado_en/archivado_por` y los índices nuevos. Las pruebas
// de 002 y 003 (`migraciones.test.ts`, `migraciones-recepcion.test.ts`, `derivacion/migracion.test.ts`)
// siguen verdes: no se tocan.
import { randomUUID } from 'node:crypto';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from './soporte/base-de-datos.js';
import { derivacionEn, insertarDerivacion } from './soporte/derivaciones.js';

const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const DISPARADOR = 'P0001';
const SIN_PERMISO = '42501';

let base: BaseDePruebas;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});
afterAll(async () => {
  await base?.cerrar();
});

const mensajeDe = async (accion: () => Promise<unknown>) => {
  try {
    await accion();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

const insertarArchivo = (cambios: Record<string, unknown> = {}, pool = base.app) => {
  const fila = {
    expediente_id: randomUUID(),
    expediente_codigo: 'EXP-2026-000001',
    titulo: 'AREA',
    area_id: randomUUID(),
    archivado_por: randomUUID(),
    archivador_rol: 'USUARIO_AREA',
    motivo: 'Concluido.',
    ...cambios,
  };
  const columnas = Object.keys(fila);
  return pool.query(
    `INSERT INTO derivacion.archivo_expediente (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(fila),
  );
};

describe('derivacion.archivo_expediente', () => {
  test('acepta un acto válido de cada título', async () => {
    await insertarArchivo({ titulo: 'AREA' });
    await insertarArchivo({ titulo: 'MESA_DE_PARTES' });
  });

  test('un expediente se archiva una sola vez (UNIQUE expediente_id)', async () => {
    const expediente_id = randomUUID();
    await insertarArchivo({ expediente_id });
    expect(await codigoDeError(() => insertarArchivo({ expediente_id }))).toBe(VIOLA_UNICO);
  });

  test.each([
    ['título desconocido', { titulo: 'OTRO' }],
    ['motivo vacío', { motivo: '   ' }],
    ['motivo de más de 2000 caracteres', { motivo: 'x'.repeat(2001) }],
  ])('rechaza %s', async (_nombre, cambios) => {
    expect(await codigoDeError(() => insertarArchivo(cambios))).toBe(VIOLA_CHECK);
  });

  test('es de solo inserción: UPDATE, DELETE y TRUNCATE se rechazan, incluso al dueño', async () => {
    await insertarArchivo();
    for (const pool of [base.app, base.superusuario]) {
      expect(
        await codigoDeError(() =>
          pool.query("UPDATE derivacion.archivo_expediente SET motivo = 'x'"),
        ),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
      expect(
        await codigoDeError(() => pool.query('DELETE FROM derivacion.archivo_expediente')),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
    }
    expect(
      await codigoDeError(() => base.superusuario.query('TRUNCATE derivacion.archivo_expediente')),
    ).toBe(DISPARADOR);
  });

  test('el rol de la aplicación solo puede leer e insertar', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT privilege_type FROM information_schema.role_table_grants
        WHERE grantee = 'app_mesa_partes' AND table_schema = 'derivacion'
          AND table_name = 'archivo_expediente' ORDER BY privilege_type`,
    );
    expect(rows.map((r) => r.privilege_type)).toEqual(['INSERT', 'SELECT']);
  });

  test('tiene sus dos índices', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'derivacion'
          AND indexname IN ('archivo_por_fecha', 'archivo_por_area')`,
    );
    expect(rows).toHaveLength(2);
  });
});

describe('derivacion.derivacion.archivada_en', () => {
  const marcar = (pool: typeof base.app, id: string) =>
    pool.query('UPDATE derivacion.derivacion SET archivada_en = now() WHERE id = $1', [id]);

  test.each(['PENDIENTE_RECEPCION', 'RECIBIDA', 'DEVUELTA', 'DERIVADA'] as const)(
    'pasa de nula a un valor en una derivación %s, sin cambiar su estado',
    async (estado) => {
      const id = await derivacionEn(base.app, estado);
      const antes = (
        await base.superusuario.query('SELECT * FROM derivacion.derivacion WHERE id = $1', [id])
      ).rows[0];
      await marcar(base.app, id);
      const despues = (
        await base.superusuario.query('SELECT * FROM derivacion.derivacion WHERE id = $1', [id])
      ).rows[0];
      expect(despues.archivada_en).not.toBeNull();
      expect({ ...despues, archivada_en: null }).toEqual({ ...antes, archivada_en: null });
    },
  );

  test('una sola vez: no se cambia ni se borra después', async () => {
    const id = await derivacionEn(base.app, 'RECIBIDA');
    await marcar(base.app, id);
    expect(await codigoDeError(() => marcar(base.app, id))).toBe(DISPARADOR);
    expect(
      await codigoDeError(() =>
        base.app.query('UPDATE derivacion.derivacion SET archivada_en = NULL WHERE id = $1', [id]),
      ),
    ).toBe(DISPARADOR);
  });

  test('una derivación archivada ya no cambia de estado', async () => {
    const id = await derivacionEn(base.app, 'PENDIENTE_RECEPCION');
    await marcar(base.app, id);
    expect(
      await mensajeDe(() =>
        base.app.query(
          `UPDATE derivacion.derivacion SET estado = 'RECIBIDA', recibida_en = now(), recibida_por = $2
            WHERE id = $1`,
          [id, randomUUID()],
        ),
      ),
    ).toMatch(/archivada|solo lectura/);
  });

  test('archivar no cambia nada más: marcar y cambiar un dato en el mismo UPDATE falla', async () => {
    const id = await derivacionEn(base.app, 'RECIBIDA');
    expect(
      await codigoDeError(() =>
        base.superusuario.query(
          `UPDATE derivacion.derivacion SET archivada_en = now(), indicaciones = 'otra' WHERE id = $1`,
          [id],
        ),
      ),
    ).toBe(DISPARADOR);
  });

  test('una derivación nace sin marca de archivo', async () => {
    expect(
      await codigoDeError(() => insertarDerivacion(base.app, { archivada_en: new Date() })),
    ).toBe(DISPARADOR);
  });

  test('el rol de la aplicación puede actualizar archivada_en y no otras columnas de datos', async () => {
    const id = await derivacionEn(base.app, 'RECIBIDA');
    await marcar(base.app, id);
    expect(
      await codigoDeError(() =>
        base.app.query("UPDATE derivacion.derivacion SET indicaciones = 'x' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
  });

  test('los índices parciales llevan el predicado de archivo y se conservan los de acceso', async () => {
    const { rows } = await base.superusuario.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'derivacion'`,
    );
    const def = (n: string) => rows.find((r) => r.indexname === n)?.indexdef ?? '';
    expect(def('derivacion_bandeja_vigente')).toMatch(/archivada_en IS NULL/);
    expect(def('derivacion_enviados')).toMatch(/archivada_en IS NULL/);
    expect(def('derivacion_archivadas_destino')).toMatch(/archivada_en IS NOT NULL/);
    expect(def('derivacion_archivadas_origen')).toMatch(/archivada_en IS NOT NULL/);
    for (const n of [
      'derivacion_vigente_por_area',
      'derivacion_bandeja',
      'derivacion_por_expediente',
    ]) {
      expect(def(n)).not.toBe('');
    }
    expect(def('derivacion_vigente_por_area')).not.toMatch(/archivada_en/);
  });
});

describe('recepcion.expediente.archivado_en y archivado_por', () => {
  test('existen, son nulas por omisión y van juntas (CHECK)', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = 'recepcion' AND table_name = 'expediente'
          AND column_name IN ('archivado_en', 'archivado_por') ORDER BY column_name`,
    );
    expect(rows).toEqual([
      { column_name: 'archivado_en', is_nullable: 'YES' },
      { column_name: 'archivado_por', is_nullable: 'YES' },
    ]);
    const { rows: c } = await base.superusuario.query(
      `SELECT 1 FROM pg_constraint WHERE conname = 'expediente_archivado_completo'`,
    );
    expect(c).toHaveLength(1);
  });

  test('el rol de la aplicación puede actualizar solo esas dos columnas (más las de 002 y 003)', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT column_name FROM information_schema.column_privileges
        WHERE grantee = 'app_mesa_partes' AND table_schema = 'recepcion'
          AND table_name = 'expediente' AND privilege_type = 'UPDATE' ORDER BY column_name`,
    );
    expect(rows.map((r) => r.column_name)).toEqual(
      expect.arrayContaining(['archivado_en', 'archivado_por', 'derivado_en', 'derivado_por']),
    );
    expect(rows.map((r) => r.column_name)).not.toContain('codigo');
  });

  test('el índice expediente_por_derivar de 002 y 003 se conserva', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'recepcion' AND indexname = 'expediente_por_derivar'`,
    );
    expect(rows[0]?.indexdef).toMatch(/\(recibido_en\).*WHERE \(derivado_en IS NULL\)/);
  });
});
