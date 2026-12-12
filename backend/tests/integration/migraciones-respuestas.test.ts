// T009 — Migración 010 (data-model.md › respuesta.*, documento_respuesta.*, §1.3): restricciones,
// inmutabilidad (UPDATE, DELETE y TRUNCATE rechazados), coherencia de `corrige_id` con el mismo
// expediente, permisos del rol `app_mesa_partes` y la plantilla AVISO_RESPUESTA en
// `notificaciones.envio`.
import { randomUUID } from 'node:crypto';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from './soporte/base-de-datos.js';

const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const VIOLA_FK = '23503';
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
const falla = (fn: () => Promise<unknown>) => codigoDeError(fn);

let numero = 0;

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

function respuesta(cambios: Record<string, unknown> = {}): Promise<string> {
  numero += 1;
  return insertarFila('respuestas.respuesta', {
    expediente_id: randomUUID(),
    expediente_codigo: `EXP-2026-${String(numero).padStart(6, '0')}`,
    area_id: randomUUID(),
    area_nombre: 'Secretaría Académica',
    responsable_id: randomUUID(),
    responsable_rol: 'USUARIO_AREA',
    texto: 'Se atendió su solicitud.',
    clave_idempotencia: randomUUID(),
    ...cambios,
  });
}

function documento(
  respuestaId: string,
  expedienteId: string,
  cambios: Record<string, unknown> = {},
) {
  const id = randomUUID();
  return insertarFila('respuestas.documento_respuesta', {
    id,
    respuesta_id: respuestaId,
    expediente_id: expedienteId,
    nombre_original: 'resolucion.pdf',
    tipo_mime: 'application/pdf',
    tamano_bytes: 100,
    sha256: Buffer.alloc(32, 1),
    ruta: `documentos/2026/12/${id}`,
    ...cambios,
  });
}

describe('respuestas.respuesta', () => {
  test('el texto lleva de 1 a 5000 caracteres sin contar los espacios de los extremos', async () => {
    expect(await falla(() => respuesta({ texto: '   ' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => respuesta({ texto: 'x'.repeat(5001) }))).toBe(VIOLA_CHECK);
    await respuesta({ texto: `  ${'x'.repeat(5000)}  ` });
  });

  test('el id es UUID v7 y la hora de registro la pone el servidor', async () => {
    const id = await respuesta();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const { rows } = await q('SELECT registrada_en FROM respuestas.respuesta WHERE id = $1', [id]);
    expect(Math.abs(Date.now() - rows[0].registrada_en.getTime())).toBeLessThan(60_000);
  });

  test('un reintento con la misma clave del mismo responsable es único', async () => {
    const responsable = randomUUID();
    const clave = randomUUID();
    await respuesta({ responsable_id: responsable, clave_idempotencia: clave });
    expect(
      await falla(() => respuesta({ responsable_id: responsable, clave_idempotencia: clave })),
    ).toBe(VIOLA_UNICO);
    await respuesta({ responsable_id: randomUUID(), clave_idempotencia: clave });
  });

  test('corrige_id: no puede ser la propia respuesta ni una de otro expediente', async () => {
    const expediente = randomUUID();
    const original = await respuesta({ expediente_id: expediente });
    // Una respuesta puede tener varias correcciones.
    await respuesta({ expediente_id: expediente, corrige_id: original });
    await respuesta({ expediente_id: expediente, corrige_id: original });
    expect(await falla(() => respuesta({ corrige_id: original }))).toBe(DISPARADOR);
    // La respuesta corregida debe existir en el mismo expediente: lo comprueba el disparador.
    expect(await falla(() => respuesta({ corrige_id: randomUUID() }))).toBe(DISPARADOR);
    const propio = randomUUID();
    expect(await falla(() => respuesta({ id: propio, corrige_id: propio }))).toMatch(
      new RegExp(`${VIOLA_CHECK}|${DISPARADOR}`),
    );
  });

  test('es inalterable: UPDATE, DELETE y TRUNCATE se rechazan, también para el dueño', async () => {
    const id = await respuesta();
    for (const ejecutar of [q, comoDueno]) {
      expect(
        await falla(() =>
          ejecutar("UPDATE respuestas.respuesta SET texto = 'otro' WHERE id = $1", [id]),
        ),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
      expect(
        await falla(() => ejecutar('DELETE FROM respuestas.respuesta WHERE id = $1', [id])),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
      expect(await falla(() => ejecutar('TRUNCATE respuestas.respuesta CASCADE'))).toMatch(
        new RegExp(`${DISPARADOR}|${SIN_PERMISO}`),
      );
    }
    const { rows } = await q('SELECT texto FROM respuestas.respuesta WHERE id = $1', [id]);
    expect(rows[0].texto).toBe('Se atendió su solicitud.');
  });

  test('el rol de la aplicación solo puede leer e insertar', async () => {
    const { rows } = await q(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'app_mesa_partes' AND table_schema = 'respuestas'
         AND table_name = 'respuesta' ORDER BY privilege_type`,
    );
    expect(rows.map((f) => f.privilege_type)).toEqual(['INSERT', 'SELECT']);
  });

  test('existe el índice por expediente', async () => {
    const { rows } = await q(
      `SELECT 1 FROM pg_indexes
       WHERE schemaname = 'respuestas' AND indexname = 'respuesta_por_expediente'`,
    );
    expect(rows).toHaveLength(1);
  });
});

describe('respuestas.documento_respuesta', () => {
  test('restricciones de tipo, tamaño, huella y ruta', async () => {
    const expediente = randomUUID();
    const r = await respuesta({ expediente_id: expediente });
    await documento(r, expediente);
    expect(await falla(() => documento(r, expediente, { tipo_mime: 'image/png' }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(r, expediente, { tamano_bytes: 0 }))).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(r, expediente, { sha256: Buffer.alloc(16, 1) }))).toBe(
      VIOLA_CHECK,
    );
    expect(await falla(() => documento(r, expediente, { nombre_original: '' }))).toBe(VIOLA_CHECK);
    expect(await falla(() => documento(r, expediente, { ruta: '../etc/passwd' }))).toBe(
      VIOLA_CHECK,
    );
    // La ruta debe terminar en el id del documento.
    expect(
      await falla(() => documento(r, expediente, { ruta: `documentos/2026/12/${randomUUID()}` })),
    ).toBe(VIOLA_CHECK);
  });

  test('la ruta es única y la respuesta debe existir', async () => {
    const expediente = randomUUID();
    const r = await respuesta({ expediente_id: expediente });
    const id = randomUUID();
    const ruta = `documentos/2026/12/${id}`;
    await documento(r, expediente, { id, ruta });
    expect(await falla(() => documento(r, expediente, { id, ruta }))).toMatch(
      new RegExp(`${VIOLA_UNICO}`),
    );
    expect(await falla(() => documento(randomUUID(), expediente))).toBe(VIOLA_FK);
  });

  test('es inalterable: UPDATE, DELETE y TRUNCATE se rechazan', async () => {
    const expediente = randomUUID();
    const r = await respuesta({ expediente_id: expediente });
    const id = await documento(r, expediente);
    for (const ejecutar of [q, comoDueno]) {
      expect(
        await falla(() =>
          ejecutar(
            "UPDATE respuestas.documento_respuesta SET nombre_original = 'x' WHERE id = $1",
            [id],
          ),
        ),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
      expect(
        await falla(() =>
          ejecutar('DELETE FROM respuestas.documento_respuesta WHERE id = $1', [id]),
        ),
      ).toMatch(new RegExp(`${DISPARADOR}|${SIN_PERMISO}`));
      expect(await falla(() => ejecutar('TRUNCATE respuestas.documento_respuesta'))).toMatch(
        new RegExp(`${DISPARADOR}|${SIN_PERMISO}`),
      );
    }
  });

  test('existen los índices por respuesta y por expediente', async () => {
    const { rows } = await q(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'respuestas'
       AND indexname IN ('documento_respuesta_por_respuesta', 'documento_respuesta_por_expediente')`,
    );
    expect(rows).toHaveLength(2);
  });
});

describe('notificaciones.envio (§1.3)', () => {
  function envio(plantilla: string) {
    return insertarFila('notificaciones.envio', {
      plantilla,
      destinatario: 'persona@example.pe',
      referencia_tipo: 'EXPEDIENTE',
      referencia_id: randomUUID(),
      referencia_etiqueta: 'EXP-2026-000001',
    });
  }

  test('acepta AVISO_RESPUESTA y conserva las plantillas anteriores', async () => {
    await envio('AVISO_RESPUESTA');
    await envio('CODIGO_VERIFICACION');
    await envio('CARGO_RECEPCION');
    expect(await falla(() => envio('OTRA'))).toBe(VIOLA_CHECK);
  });
});
