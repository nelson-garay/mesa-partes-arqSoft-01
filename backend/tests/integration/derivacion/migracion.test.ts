// T008 — Migración 009 (data-model.md › operacion.*, derivacion.*, documento_derivacion.*):
// restricciones, unicidad, inmutabilidad, transiciones e índices, con el rol `app_mesa_partes`.
import { randomUUID } from 'node:crypto';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from '../soporte/base-de-datos.js';
import {
  cerrar,
  derivacionEn,
  insertarDerivacion,
  insertarOperacion,
  recibir,
} from '../soporte/derivaciones.js';

const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const SIN_PERMISO = '42501';
const DISPARADOR = 'P0001';

let base: BaseDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});

afterAll(async () => {
  await base?.cerrar();
});

const q = (sql: string, params: unknown[] = []) => base.app.query(sql, params);
const comoDueno = (sql: string, params: unknown[] = []) => base.superusuario.query(sql, params);
const insertar = (cambios: Record<string, unknown> = {}) => insertarDerivacion(base.app, cambios);
const falla = (fn: () => Promise<unknown>) => codigoDeError(fn);

function insertarDocumento(cambios: Record<string, unknown> = {}) {
  const fila: Record<string, unknown> = {
    operacion_id: null,
    nombre_original: 'oficio.pdf',
    tipo_mime: 'application/pdf',
    tamano_bytes: 100,
    sha256: Buffer.alloc(32, 1),
    ruta: `documentos/2026/12/${randomUUID()}`,
    incorporado_por: randomUUID(),
    ...cambios,
  };
  const columnas = Object.keys(fila);
  return q(
    `INSERT INTO derivacion.documento_derivacion (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(fila),
  );
}

describe('restricciones', () => {
  test('valores permitidos de tipo, finalidad y estado', async () => {
    expect(await falla(() => insertarOperacion(base.app, { tipo: 'ARCHIVO' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => insertar({ finalidad: 'INFORMACION' }))).toBe(VIOLA_CHECK);
    const id = await insertar();
    expect(
      await falla(() =>
        q("UPDATE derivacion.derivacion SET estado = 'ANULADA' WHERE id = $1", [id]),
      ),
    ).toMatch(new RegExp(`${VIOLA_CHECK}|${DISPARADOR}`));
  });

  test('una derivación nace PENDIENTE_RECEPCION', async () => {
    expect(
      await falla(() =>
        insertar({ estado: 'RECIBIDA', recibida_en: new Date(), recibida_por: randomUUID() }),
      ),
    ).toBe(DISPARADOR);
  });

  test('el destino es distinto del origen y el responsable es del área de origen', async () => {
    const area = randomUUID();
    expect(await falla(() => insertar({ area_origen_id: area, area_destino_id: area }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => insertar({ responsable_area_id: randomUUID() }))).toBe(VIOLA_CHECK);
  });

  test('indicaciones de 1 a 2000 caracteres sin contar los espacios de los extremos', async () => {
    expect(await falla(() => insertar({ indicaciones: '   ' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => insertar({ indicaciones: 'x'.repeat(2001) }))).toBe(VIOLA_CHECK);
    await insertar({ indicaciones: `  ${'x'.repeat(2000)}  ` });
  });

  test('es_devolucion exige devuelve_id y al revés', async () => {
    const original = await insertar();
    expect(await falla(() => insertar({ es_devolucion: true }))).toBe(VIOLA_CHECK);
    expect(await falla(() => insertar({ devuelve_id: original }))).toBe(VIOLA_CHECK);
  });

  test('coherencia entre el estado y las columnas de recepción y cierre', async () => {
    const id = await insertar();
    expect(
      await falla(() =>
        q("UPDATE derivacion.derivacion SET estado = 'RECIBIDA' WHERE id = $1", [id]),
      ),
    ).toBe(VIOLA_CHECK);
    expect(
      await falla(() =>
        q(
          "UPDATE derivacion.derivacion SET estado = 'RECIBIDA', recibida_en = now() WHERE id = $1",
          [id],
        ),
      ),
    ).toBe(VIOLA_CHECK);
    expect(
      await falla(() =>
        q("UPDATE derivacion.derivacion SET estado = 'DEVUELTA' WHERE id = $1", [id]),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('únicos: idempotencia por usuario, devuelve_id y destino por operación', async () => {
    const usuario = randomUUID();
    const clave = randomUUID();
    await insertarOperacion(base.app, { usuario_id: usuario, clave_idempotencia: clave });
    expect(
      await falla(() =>
        insertarOperacion(base.app, { usuario_id: usuario, clave_idempotencia: clave }),
      ),
    ).toBe(VIOLA_UNICO);

    const original = await insertar();
    await insertar({ es_devolucion: true, devuelve_id: original });
    expect(await falla(() => insertar({ es_devolucion: true, devuelve_id: original }))).toBe(
      VIOLA_UNICO,
    );

    const operacion = await insertarOperacion(base.app);
    const destino = randomUUID();
    await insertar({ operacion_id: operacion, area_destino_id: destino });
    expect(await falla(() => insertar({ operacion_id: operacion, area_destino_id: destino }))).toBe(
      VIOLA_UNICO,
    );
  });

  test('documento: un tipo permitido, tamaño, huella, uno por operación y ruta única', async () => {
    const operacion = await insertarOperacion(base.app);
    const ruta = `documentos/2026/12/${randomUUID()}`;
    await insertarDocumento({ operacion_id: operacion, ruta });
    expect(await falla(() => insertarDocumento({ operacion_id: operacion }))).toBe(VIOLA_UNICO);
    const otra = await insertarOperacion(base.app);
    expect(await falla(() => insertarDocumento({ operacion_id: otra, ruta }))).toBe(VIOLA_UNICO);
    for (const cambios of [
      { tipo_mime: 'image/png' },
      { tamano_bytes: 0 },
      { sha256: Buffer.alloc(31) },
    ]) {
      expect(await falla(() => insertarDocumento({ operacion_id: otra, ...cambios }))).toBe(
        VIOLA_CHECK,
      );
    }
  });
});

describe('inmutabilidad y transiciones (research D4)', () => {
  test('la aplicación no cambia ninguna columna fuera de las de estado, ni borra', async () => {
    const id = await insertar();
    for (const sql of [
      "UPDATE derivacion.derivacion SET indicaciones = 'x' WHERE id = $1",
      'DELETE FROM derivacion.derivacion WHERE id = $1',
    ]) {
      expect(await falla(() => q(sql, [id]))).toBe(SIN_PERMISO);
    }
    expect(await falla(() => q('TRUNCATE derivacion.derivacion'))).toBe(SIN_PERMISO);
    expect(await falla(() => q("UPDATE derivacion.operacion SET tipo = 'DEVOLUCION'"))).toBe(
      SIN_PERMISO,
    );
  });

  test('tampoco el dueño: los disparadores lo impiden (FR-006, FR-029)', async () => {
    const id = await insertar();
    for (const sql of [
      `UPDATE derivacion.derivacion SET indicaciones = 'x' WHERE id = '${id}'`,
      `DELETE FROM derivacion.derivacion WHERE id = '${id}'`,
      'TRUNCATE derivacion.derivacion CASCADE',
      "UPDATE derivacion.operacion SET tipo = 'DEVOLUCION'",
      'TRUNCATE derivacion.documento_derivacion',
    ]) {
      expect(await falla(() => comoDueno(sql))).toBe(DISPARADOR);
    }
  });

  test('transiciones válidas', async () => {
    await derivacionEn(base.app, 'RECIBIDA');
    await derivacionEn(base.app, 'DEVUELTA');
    await derivacionEn(base.app, 'DERIVADA');
    const id = await derivacionEn(base.app, 'RECIBIDA');
    await cerrar(base.app, id, 'DEVUELTA');
  });

  test('transiciones no válidas', async () => {
    const pendiente = await insertar();
    expect(await falla(() => cerrar(base.app, pendiente, 'DERIVADA'))).toBe(DISPARADOR);

    const recibida = await derivacionEn(base.app, 'RECIBIDA');
    expect(await falla(() => recibir(base.app, recibida))).toBe(DISPARADOR);

    const cerrada = await derivacionEn(base.app, 'DEVUELTA');
    expect(await falla(() => recibir(base.app, cerrada))).toBe(DISPARADOR);
    expect(await falla(() => cerrar(base.app, cerrada, 'DEVUELTA'))).toBe(DISPARADOR);
  });

  test('devolver sin confirmar no inventa una recepción', async () => {
    const pendiente = await insertar();
    const nueva = await insertar();
    expect(
      await falla(() =>
        q(
          `UPDATE derivacion.derivacion
              SET estado = 'DEVUELTA', recibida_en = now(), recibida_por = $2,
                  cerrada_en = now(), cerrada_por = $2, cerrada_por_derivacion_id = $3
            WHERE id = $1`,
          [pendiente, randomUUID(), nueva],
        ),
      ),
    ).toBe(DISPARADOR);
  });
});

test('existen los seis índices (data-model.md, research D7)', async () => {
  const { rows } = await comoDueno(
    "SELECT indexname FROM pg_indexes WHERE schemaname = 'derivacion'",
  );
  expect(rows.map((r) => r.indexname)).toEqual(
    expect.arrayContaining([
      'derivacion_bandeja_vigente',
      'derivacion_bandeja',
      'derivacion_enviados',
      'derivacion_por_expediente',
      'derivacion_vigente_por_area',
      'derivacion_por_codigo',
    ]),
  );
});
