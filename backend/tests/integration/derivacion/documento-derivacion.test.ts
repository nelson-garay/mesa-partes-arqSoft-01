// T043 — Documento de derivación (FR-005, research D9, ADR-012): pasa a documentos/ con `link`,
// de solo lectura y con su SHA-256; si algo falla, no queda ni la derivación ni el archivo.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { derivar, sesionDe, subirAdjuntoDerivacion } from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;

beforeAll(async () => {
  e = await iniciarEscenario();
});
afterAll(async () => {
  await e?.cerrar();
});

async function subir(sesion = e.operador) {
  const contenido = await pdfValido(`proveído ${randomUUID()}`);
  const res = await subirAdjuntoDerivacion(sesion, contenido);
  expect(res.status).toBe(201);
  return { id: res.body.id as string, contenido };
}
const temporal = (id: string) => path.join(e.sistema.raizArchivos, 'temporal', id);

/** Cuántos archivos hay bajo documentos/. */
async function documentosEnDisco(): Promise<number> {
  const entradas = await readdir(path.join(e.sistema.raizArchivos, 'documentos'), {
    recursive: true,
    withFileTypes: true,
  });
  return entradas.filter((x) => x.isFile()).length;
}

test('se guarda de solo lectura, con su huella, ligado a la operación y con su evento', async () => {
  const id = await e.ingreso();
  const doc = await subir();
  const res = await derivar(e.operador, id, { areaId: e.destino }, { documentoTemporalId: doc.id });
  expect(res.status).toBe(201);
  const huella = createHash('sha256').update(doc.contenido).digest('hex');
  expect(res.body.derivaciones[0].documento).toMatchObject({
    nombre: 'proveido.pdf',
    tamanoBytes: doc.contenido.length,
    huella,
  });
  const [fila] = await e.filas(
    `SELECT ruta, encode(sha256, 'hex') AS huella, incorporado_por
       FROM derivacion.documento_derivacion WHERE operacion_id = $1`,
    [res.body.operacionId],
  );
  expect(fila).toMatchObject({ huella, incorporado_por: e.operador.usuarioId });
  const archivo = path.join(e.sistema.raizArchivos, fila!.ruta as string);
  expect((await stat(archivo)).mode & 0o222).toBe(0);
  expect(existsSync(temporal(doc.id))).toBe(false);
  const [evento] = await e.filas(
    `SELECT detalle FROM historial.evento
      WHERE accion = 'DOCUMENTO_DERIVACION_INCORPORADO' AND entidad_id = $1`,
    [id],
  );
  expect(evento!.detalle).toMatchObject({ operacionId: res.body.operacionId, huella });
});

test('si el archivo no se puede confirmar, la derivación no se registra', async () => {
  const id = await e.ingreso();
  const doc = await subir();
  await rm(temporal(doc.id));
  const res = await derivar(e.operador, id, { areaId: e.destino }, { documentoTemporalId: doc.id });
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(
    await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [id]),
  ).toHaveLength(0);
});

test('un fallo posterior al enlace no deja un documento huérfano y el temporal sigue', async () => {
  const id = await e.ingreso();
  const doc = await subir();
  const antes = await documentosEnDisco();
  await e.base.superusuario.query(`
    CREATE FUNCTION historial.fallar_derivado() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fallo forzado'; END; $$;
    CREATE TRIGGER fallar_derivado BEFORE INSERT ON historial.evento
      FOR EACH ROW WHEN (NEW.accion = 'EXPEDIENTE_DERIVADO')
      EXECUTE FUNCTION historial.fallar_derivado();
  `);
  try {
    const res = await derivar(
      e.operador,
      id,
      { areaId: e.destino },
      { documentoTemporalId: doc.id },
    );
    expect(res.status).toBe(500);
  } finally {
    await e.base.superusuario.query(`
      DROP TRIGGER fallar_derivado ON historial.evento;
      DROP FUNCTION historial.fallar_derivado();
    `);
  }
  expect(await documentosEnDisco()).toBe(antes);
  expect(existsSync(temporal(doc.id))).toBe(true);
});

test('el adjunto de otro usuario no se puede usar → 409 ADJUNTO_NO_DISPONIBLE', async () => {
  const otro = await sesionDe(e.base, e.sistema.app);
  const doc = await subir(otro);
  const id = await e.ingreso();
  const res = await derivar(e.operador, id, { areaId: e.destino }, { documentoTemporalId: doc.id });
  expect(res.status).toBe(409);
  expect(res.body.codigo).toBe('ADJUNTO_NO_DISPONIBLE');
});
