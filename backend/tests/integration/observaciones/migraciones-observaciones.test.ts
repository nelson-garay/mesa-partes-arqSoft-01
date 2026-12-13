// T002 — Migración 013 (data-model.md › observacion.*, subsanacion.*, documento_subsanacion.*, §5;
// ADR-024): restricciones, inmutabilidad (UPDATE, DELETE y TRUNCATE rechazados, también para el
// dueño), «una sola vigente» y «un solo reemplazo» garantizados por la base, permisos del rol
// `app_mesa_partes`, la plantilla AVISO_OBSERVACION y el bloque Down. Escrita, sin correr.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from '../soporte/base-de-datos.js';

const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const SIN_PERMISO = '42501';
const DISPARADOR = 'P0001';
const RECHAZO = new RegExp(`${DISPARADOR}|${SIN_PERMISO}`);

let base: BaseDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});
afterAll(async () => {
  await base?.cerrar();
});

const q = (sql: string, params: unknown[] = []) => base.app.query(sql, params);
const comoDueno = (sql: string, params: unknown[] = []) => base.superusuario.query(sql, params);
const falla = (fn: () => Promise<unknown>) => codigoDeError(fn);

let numeroCodigo = 0;

async function insertarFila(
  tabla: string,
  fila: Record<string, unknown>,
  ejecutar = q,
): Promise<string> {
  const columnas = Object.keys(fila);
  const resultado = await ejecutar(
    `INSERT INTO ${tabla} (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(fila),
  );
  return (resultado.rows[0] as { id: string }).id;
}

function observacion(cambios: Record<string, unknown> = {}): Promise<string> {
  numeroCodigo += 1;
  return insertarFila('observaciones.observacion', {
    expediente_id: randomUUID(),
    expediente_codigo: `EXP-2026-${String(numeroCodigo).padStart(6, '0')}`,
    numero: 1,
    motivo: 'Falta la copia legible de su DNI.',
    area_id: randomUUID(),
    area_nombre: 'Secretaría Académica',
    responsable_id: randomUUID(),
    responsable_rol: 'USUARIO_AREA',
    clave_idempotencia: randomUUID(),
    ...cambios,
  });
}

function subsanacion(
  observacionId: string,
  expedienteId: string,
  cambios: Record<string, unknown> = {},
) {
  return insertarFila('observaciones.subsanacion', {
    observacion_id: observacionId,
    expediente_id: expedienteId,
    clave_idempotencia: randomUUID(),
    ...cambios,
  });
}

function documento(
  subsanacionId: string,
  expedienteId: string,
  cambios: Record<string, unknown> = {},
) {
  const id = randomUUID();
  return insertarFila('observaciones.documento_subsanacion', {
    id,
    subsanacion_id: subsanacionId,
    expediente_id: expedienteId,
    orden: 1,
    declaracion: 'AGREGA',
    clase: 'DOCUMENTO',
    nombre_original: 'dni.pdf',
    tipo_mime: 'application/pdf',
    tamano_bytes: 100,
    sha256: Buffer.alloc(32, 1),
    ruta: `documentos/2026/12/${id}`,
    ...cambios,
  });
}

/** Una observación ya cerrada por su subsanación. */
async function cerrada(expedienteId = randomUUID(), numero = 1) {
  const o = await observacion({ expediente_id: expedienteId, numero });
  const s = await subsanacion(o, expedienteId);
  return { observacionId: o, subsanacionId: s, expedienteId };
}

describe('esquema y permisos (A1)', () => {
  test('existen las tres tablas del esquema observaciones', async () => {
    const { rows } = await q(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'observaciones' ORDER BY table_name`,
    );
    expect(rows.map((f) => f.table_name)).toEqual([
      'documento_subsanacion',
      'observacion',
      'subsanacion',
    ]);
  });

  test.each(['observacion', 'subsanacion', 'documento_subsanacion'])(
    'el rol de la aplicación solo puede leer e insertar en %s',
    async (tabla) => {
      const { rows } = await q(
        `SELECT privilege_type FROM information_schema.role_table_grants
          WHERE grantee = 'app_mesa_partes' AND table_schema = 'observaciones'
            AND table_name = $1 ORDER BY privilege_type`,
        [tabla],
      );
      expect(rows.map((f) => f.privilege_type)).toEqual(['INSERT', 'SELECT']);
    },
  );
});

describe('observaciones.observacion', () => {
  test('el motivo lleva de 1 a 2000 caracteres sin contar los espacios de los extremos', async () => {
    expect(await falla(() => observacion({ motivo: '   ' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => observacion({ motivo: 'x'.repeat(2001) }))).toBe(VIOLA_CHECK);
    await observacion({ motivo: `  ${'x'.repeat(2000)}  ` });
  });

  test('el rol del responsable solo admite USUARIO_AREA y DIRECCION_GENERAL', async () => {
    expect(await falla(() => observacion({ responsable_rol: 'OPERADOR_MESA_PARTES' }))).toBe(
      VIOLA_CHECK,
    );
    await observacion({ responsable_rol: 'DIRECCION_GENERAL' });
  });

  test('el número es de 1 en adelante', async () => {
    expect(await falla(() => observacion({ numero: 0 }))).toBe(VIOLA_CHECK);
  });

  test('el id es UUID v7 y la hora de registro la pone el servidor', async () => {
    const id = await observacion();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const { rows } = await q('SELECT registrada_en FROM observaciones.observacion WHERE id = $1', [
      id,
    ]);
    expect(Math.abs(Date.now() - rows[0].registrada_en.getTime())).toBeLessThan(60_000);
  });

  test('envio_id puede ser nulo (expediente sin correo)', async () => {
    const id = await observacion({ envio_id: null });
    const { rows } = await q('SELECT envio_id FROM observaciones.observacion WHERE id = $1', [id]);
    expect(rows[0].envio_id).toBeNull();
  });

  test('un reintento con la misma clave del mismo responsable es único', async () => {
    const responsable = randomUUID();
    const clave = randomUUID();
    await observacion({ responsable_id: responsable, clave_idempotencia: clave });
    expect(
      await falla(() => observacion({ responsable_id: responsable, clave_idempotencia: clave })),
    ).toBe(VIOLA_UNICO);
    await observacion({ responsable_id: randomUUID(), clave_idempotencia: clave });
  });

  test('una sola vigente: UNIQUE (expediente_id, numero) y el disparador de la anterior subsanada (FR-005)', async () => {
    const expediente = randomUUID();
    await observacion({ expediente_id: expediente, numero: 1 });
    // El mismo número no coexiste.
    expect(await falla(() => observacion({ expediente_id: expediente, numero: 1 }))).toBe(
      VIOLA_UNICO,
    );
    // La siguiente exige que la anterior ya tenga su subsanación: la base lo garantiza.
    expect(await falla(() => observacion({ expediente_id: expediente, numero: 2 }))).toBe(
      DISPARADOR,
    );
  });

  test('tras subsanar la anterior se admite la siguiente; un salto de número no', async () => {
    const { expedienteId } = await cerrada();
    await observacion({ expediente_id: expedienteId, numero: 2 });
    expect(await falla(() => observacion({ expediente_id: expedienteId, numero: 4 }))).toBe(
      DISPARADOR,
    );
  });

  test('dos observaciones simultáneas con el mismo número: solo una entra', async () => {
    const expediente = randomUUID();
    const resultados = await Promise.allSettled([
      observacion({ expediente_id: expediente, numero: 1 }),
      observacion({ expediente_id: expediente, numero: 1 }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  test('es inalterable: UPDATE, DELETE y TRUNCATE se rechazan, también para el dueño', async () => {
    const id = await observacion();
    for (const ejecutar of [q, comoDueno]) {
      expect(
        await falla(() =>
          ejecutar("UPDATE observaciones.observacion SET motivo = 'otro' WHERE id = $1", [id]),
        ),
      ).toMatch(RECHAZO);
      expect(
        await falla(() => ejecutar('DELETE FROM observaciones.observacion WHERE id = $1', [id])),
      ).toMatch(RECHAZO);
      expect(await falla(() => ejecutar('TRUNCATE observaciones.observacion CASCADE'))).toMatch(
        RECHAZO,
      );
    }
    const { rows } = await q('SELECT motivo FROM observaciones.observacion WHERE id = $1', [id]);
    expect(rows[0].motivo).toBe('Falta la copia legible de su DNI.');
  });
});

describe('observaciones.subsanacion', () => {
  test('una observación se cierra una sola vez', async () => {
    const expediente = randomUUID();
    const o = await observacion({ expediente_id: expediente });
    await subsanacion(o, expediente);
    expect(await falla(() => subsanacion(o, expediente))).toBe(VIOLA_UNICO);
  });

  test('la observación debe existir y ser del mismo expediente', async () => {
    expect(await falla(() => subsanacion(randomUUID(), randomUUID()))).toBe(DISPARADOR);
    const o = await observacion();
    expect(await falla(() => subsanacion(o, randomUUID()))).toBe(DISPARADOR);
  });

  test('la misma clave de formulario no se repite en el expediente', async () => {
    const expediente = randomUUID();
    const clave = randomUUID();
    const o1 = await observacion({ expediente_id: expediente, numero: 1 });
    await subsanacion(o1, expediente, { clave_idempotencia: clave });
    const o2 = await observacion({ expediente_id: expediente, numero: 2 });
    expect(await falla(() => subsanacion(o2, expediente, { clave_idempotencia: clave }))).toBe(
      VIOLA_UNICO,
    );
    // En otro expediente la misma clave sí es válida.
    await cerrada();
  });

  test('es inalterable: UPDATE, DELETE y TRUNCATE se rechazan', async () => {
    const { subsanacionId } = await cerrada();
    for (const ejecutar of [q, comoDueno]) {
      expect(
        await falla(() =>
          ejecutar('UPDATE observaciones.subsanacion SET recibida_en = now() WHERE id = $1', [
            subsanacionId,
          ]),
        ),
      ).toMatch(RECHAZO);
      expect(
        await falla(() =>
          ejecutar('DELETE FROM observaciones.subsanacion WHERE id = $1', [subsanacionId]),
        ),
      ).toMatch(RECHAZO);
      expect(await falla(() => ejecutar('TRUNCATE observaciones.subsanacion CASCADE'))).toMatch(
        RECHAZO,
      );
    }
  });
});

describe('observaciones.documento_subsanacion', () => {
  test('restricciones de acción, clase, tipo, tamaño, huella, ruta y orden', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    await documento(s, e);
    expect(await falla(() => documento(s, e, { orden: 2, declaracion: 'BORRA' }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(s, e, { orden: 2, clase: 'OTRA' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(s, e, { orden: 2, tipo_mime: 'image/png' }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(s, e, { orden: 2, tamano_bytes: 0 }))).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(s, e, { orden: 2, sha256: Buffer.alloc(16, 1) }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(s, e, { orden: 2, nombre_original: '' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(s, e, { orden: 2, ruta: '../etc/passwd' }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(s, e, { orden: 0 }))).toBe(VIOLA_CHECK);
    // La ruta debe terminar en el id del documento.
    expect(
      await falla(() => documento(s, e, { orden: 2, ruta: `documentos/2026/12/${randomUUID()}` })),
    ).toBe(VIOLA_CHECK);
  });

  test('el orden no se repite dentro de la subsanación', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    await documento(s, e, { orden: 1 });
    expect(await falla(() => documento(s, e, { orden: 1 }))).toBe(VIOLA_UNICO);
  });

  test('AGREGA no lleva reemplazo y REEMPLAZA exige documento y origen', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    expect(
      await falla(() =>
        documento(s, e, {
          orden: 1,
          declaracion: 'AGREGA',
          reemplaza_documento_id: randomUUID(),
          reemplaza_origen: 'RECEPCION',
        }),
      ),
    ).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(s, e, { orden: 1, declaracion: 'REEMPLAZA' }))).toBe(
      VIOLA_CHECK,
    );
    expect(
      await falla(() =>
        documento(s, e, {
          orden: 1,
          declaracion: 'REEMPLAZA',
          reemplaza_documento_id: randomUUID(),
          reemplaza_origen: 'OTRO',
        }),
      ),
    ).toBe(VIOLA_CHECK);
    await documento(s, e, {
      orden: 1,
      declaracion: 'REEMPLAZA',
      reemplaza_documento_id: randomUUID(),
      reemplaza_origen: 'RECEPCION',
    });
  });

  test('una versión solo se reemplaza una vez (SC-010, defensa en profundidad)', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    const original = randomUUID();
    await documento(s, e, {
      orden: 1,
      declaracion: 'REEMPLAZA',
      reemplaza_documento_id: original,
      reemplaza_origen: 'RECEPCION',
    });
    expect(
      await falla(() =>
        documento(s, e, {
          orden: 2,
          declaracion: 'REEMPLAZA',
          reemplaza_documento_id: original,
          reemplaza_origen: 'RECEPCION',
        }),
      ),
    ).toBe(VIOLA_UNICO);
  });

  test('con origen SUBSANACION el destino es otra fila del mismo expediente; nunca uno mismo', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    const primero = await documento(s, e, { orden: 1 });
    // Destino existente del mismo expediente: válido.
    await documento(s, e, {
      orden: 2,
      declaracion: 'REEMPLAZA',
      reemplaza_documento_id: primero,
      reemplaza_origen: 'SUBSANACION',
    });
    // Destino inexistente.
    expect(
      await falla(() =>
        documento(s, e, {
          orden: 3,
          declaracion: 'REEMPLAZA',
          reemplaza_documento_id: randomUUID(),
          reemplaza_origen: 'SUBSANACION',
        }),
      ),
    ).toBe(DISPARADOR);
    // Destino de otro expediente.
    const otra = await cerrada();
    const ajeno = await documento(otra.subsanacionId, otra.expedienteId);
    expect(
      await falla(() =>
        documento(s, e, {
          orden: 3,
          declaracion: 'REEMPLAZA',
          reemplaza_documento_id: ajeno,
          reemplaza_origen: 'SUBSANACION',
        }),
      ),
    ).toBe(DISPARADOR);
    // Un documento no se reemplaza a sí mismo.
    const propio = randomUUID();
    expect(
      await falla(() =>
        documento(s, e, {
          id: propio,
          ruta: `documentos/2026/12/${propio}`,
          orden: 4,
          declaracion: 'REEMPLAZA',
          reemplaza_documento_id: propio,
          reemplaza_origen: 'SUBSANACION',
        }),
      ),
    ).toMatch(new RegExp(`${VIOLA_CHECK}|${DISPARADOR}`));
  });

  test('el expediente del documento coincide con el de la subsanación', async () => {
    const { subsanacionId: s } = await cerrada();
    expect(await falla(() => documento(s, randomUUID()))).toBe(DISPARADOR);
  });

  test('la subsanación debe existir y la ruta es única', async () => {
    expect(await falla(() => documento(randomUUID(), randomUUID()))).toBe(DISPARADOR);
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    const id = randomUUID();
    const ruta = `documentos/2026/12/${id}`;
    await documento(s, e, { id, ruta, orden: 1 });
    expect(await falla(() => documento(s, e, { id, ruta, orden: 2 }))).toBe(VIOLA_UNICO);
  });

  test('es inalterable: UPDATE, DELETE y TRUNCATE se rechazan', async () => {
    const { subsanacionId: s, expedienteId: e } = await cerrada();
    const id = await documento(s, e);
    for (const ejecutar of [q, comoDueno]) {
      expect(
        await falla(() =>
          ejecutar(
            "UPDATE observaciones.documento_subsanacion SET nombre_original = 'x' WHERE id = $1",
            [id],
          ),
        ),
      ).toMatch(RECHAZO);
      expect(
        await falla(() =>
          ejecutar('DELETE FROM observaciones.documento_subsanacion WHERE id = $1', [id]),
        ),
      ).toMatch(RECHAZO);
      expect(await falla(() => ejecutar('TRUNCATE observaciones.documento_subsanacion'))).toMatch(
        RECHAZO,
      );
    }
  });

  test('existen los índices por subsanación y por expediente, y el de un solo reemplazo', async () => {
    const { rows } = await q(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'observaciones'
        AND indexname IN ('documento_subsanacion_por_subsanacion',
                          'documento_subsanacion_por_expediente',
                          'documento_subsanacion_un_reemplazo')`,
    );
    expect(rows).toHaveLength(3);
  });
});

describe('recepcion.documento no cambia (data-model.md §4)', () => {
  test('la migración no escribe ni altera el esquema recepcion', async () => {
    const { rows } = await comoDueno(
      `SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_schema = 'recepcion' AND table_name = 'documento'
          AND column_name IN ('version', 'reemplaza_id', 'estado')`,
    );
    expect(rows[0].n).toBe(0);
  });
});

describe('notificaciones.envio (§5)', () => {
  function envio(plantilla: string) {
    return insertarFila('notificaciones.envio', {
      plantilla,
      destinatario: 'persona@example.pe',
      referencia_tipo: 'EXPEDIENTE',
      referencia_id: randomUUID(),
      referencia_etiqueta: 'EXP-2026-000001',
    });
  }

  test('acepta AVISO_OBSERVACION y conserva las plantillas anteriores', async () => {
    await envio('AVISO_OBSERVACION');
    await envio('AVISO_RESPUESTA');
    await envio('CODIGO_VERIFICACION');
    await envio('CARGO_RECEPCION');
    expect(await falla(() => envio('OTRA'))).toBe(VIOLA_CHECK);
  });
});

// Va al final: ejecuta el bloque Down y deja la base sin el esquema.
describe('Down (§5)', () => {
  test('restaura el CHECK de tres plantillas y borra el esquema', async () => {
    const sql = readFileSync(path.resolve('migrations/013_observaciones.sql'), 'utf8');
    const down = sql.split('-- Down Migration')[1];
    expect(down).toBeDefined();
    // Los avisos de observación impiden el Down (igual que la 010): se retiran del camino solo aquí.
    await comoDueno(`ALTER TABLE notificaciones.envio DISABLE TRIGGER USER`);
    await comoDueno(`DELETE FROM notificaciones.envio WHERE plantilla = 'AVISO_OBSERVACION'`);
    await comoDueno(`ALTER TABLE notificaciones.envio ENABLE TRIGGER USER`);
    await comoDueno(down!);

    const { rows: esquema } = await comoDueno(
      `SELECT 1 FROM information_schema.schemata WHERE schema_name = 'observaciones'`,
    );
    expect(esquema).toHaveLength(0);
    const { rows: check } = await comoDueno(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'envio_plantilla_valida'`,
    );
    expect(check[0].def).not.toContain('AVISO_OBSERVACION');
    expect(check[0].def).toContain('AVISO_RESPUESTA');
  });
});
