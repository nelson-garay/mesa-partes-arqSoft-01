// T049 — Descarga de un documento de respuesta (005, research D4; H3-E3, H3-E7): el documento
// propio se entrega tras comprobar la huella y registra DOCUMENTO_RESPUESTA_DESCARGADO; el de otro
// expediente, uno inexistente o uno presentado dan la misma 401 que la clave incorrecta; uno alterado
// no se entrega (error genérico y DOCUMENTO_ALTERADO). Cabeceras no-store, nosniff y attachment.
import { randomUUID } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { iniciarEscenarioConsulta, type EscenarioConsulta } from './soporte.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

async function conRespuesta() {
  const ingreso = await e.ingreso();
  await e.derivarYRecibir(ingreso.id);
  const doc = await e.responderConDocumento(ingreso.id);
  return { ingreso, ...doc };
}

test('entrega el documento propio con las cabeceras seguras y registra la descarga', async () => {
  const { ingreso, documentoId } = await conRespuesta();
  const res = await e.descargar(documentoId, ingreso);
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toMatch(/application\/pdf/);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['content-disposition']).toMatch(/^attachment/);
  expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  const ev = (await e.eventos('DOCUMENTO_RESPUESTA_DESCARGADO')).find(
    (x) => x.entidad_id === ingreso.id,
  );
  expect(ev).toBeDefined();
  expect(ev.detalle.documentoId).toBe(documentoId);
});

test('un documento de otro expediente, inexistente o con forma inválida da la misma 401 que la clave incorrecta', async () => {
  const a = await conRespuesta();
  const b = await conRespuesta();
  const ajeno = await e.descargar(b.documentoId, a.ingreso);
  const inexistente = await e.descargar(randomUUID(), a.ingreso);
  const forma = await e.descargar('no-es-un-uuid', a.ingreso);
  const mala = await e.descargar(a.documentoId, {
    codigo: a.ingreso.codigo,
    clave: 'ZZZZ9999ZZZZ',
  });
  for (const r of [ajeno, inexistente, forma, mala]) {
    expect(r.status).toBe(401);
    expect(r.body).toEqual(mala.body);
  }
});

test('un documento presentado (no de respuesta) tampoco se entrega', async () => {
  const ingreso = await e.ingreso();
  const { rows } = await e.base.superusuario.query(
    'SELECT id FROM recepcion.documento WHERE expediente_id = $1',
    [ingreso.id],
  );
  const res = await e.descargar(rows[0].id, ingreso);
  expect(res.status).toBe(401);
});

test('un documento alterado no se entrega: error genérico y DOCUMENTO_ALTERADO', async () => {
  const { ingreso, documentoId } = await conRespuesta();
  const { rows } = await e.base.superusuario.query(
    'SELECT ruta FROM respuestas.documento_respuesta WHERE id = $1',
    [documentoId],
  );
  const archivo = path.join(e.sistema.raizArchivos, rows[0].ruta as string);
  // Los documentos quedan de solo lectura (002, D2): se cambian "por fuera", como lo haría un intruso.
  const original = await readFile(archivo);
  await chmod(archivo, 0o644);
  await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
  await writeFile(archivo, Buffer.concat([original, Buffer.from('alterado')]));
  const res = await e.descargar(documentoId, ingreso);
  expect(res.status).toBe(502);
  expect(JSON.stringify(res.body)).not.toMatch(/huella|ruta|TI/);
  const ev = (await e.eventos('DOCUMENTO_ALTERADO')).find((x) => x.entidad_id === ingreso.id);
  expect(ev).toBeDefined();
});
