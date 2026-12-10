// T176 — La verificación de documentos incluye los de derivación (FR-033 de 003, FR-009 de 002):
// un documento de derivación con su fila no es huérfano; si su huella cambió o falta el archivo se
// informa como alterado o faltante; un archivo sin fila sigue siendo huérfano; nunca se borra nada.
import { chmod, mkdir, stat, writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { derivar, subirAdjuntoDerivacion } from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenario, type Escenario } from '../derivacion/soporte.js';

let e: Escenario;

beforeAll(async () => {
  e = await iniciarEscenario();
});
afterAll(async () => {
  await e?.cerrar();
});

const enDisco = (ruta: string) => path.join(e.sistema.raizArchivos, ruta);

/** Deriva un ingreso con un documento de derivación y devuelve la ruta del documento. */
async function derivarConDocumento(): Promise<string> {
  const id = await e.ingreso();
  const subida = await subirAdjuntoDerivacion(
    e.operador,
    await pdfValido(`proveído ${randomUUID()}`),
  );
  expect(subida.status).toBe(201);
  const res = await derivar(
    e.operador,
    id,
    { areaId: e.destino },
    { documentoTemporalId: subida.body.id as string },
  );
  expect(res.status).toBe(201);
  const [fila] = await e.filas(
    'SELECT ruta FROM derivacion.documento_derivacion WHERE operacion_id = $1',
    [res.body.operacionId],
  );
  return fila!.ruta as string;
}

async function conPermiso<T>(archivo: string, fn: () => Promise<T>): Promise<T> {
  // Los documentos quedan de solo lectura (D2): la prueba los cambia "por fuera", como un intruso.
  await chmod(archivo, 0o644).catch(() => undefined);
  await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
  return fn();
}

describe('verificarDocumentos() con documentos de derivación', () => {
  test('uno íntegro con su fila no es huérfano ni alterado y cuenta como verificado', async () => {
    const ruta = await derivarConDocumento();
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.huerfanos).not.toContain(ruta);
    expect(r.alterados).not.toContain(ruta);
    expect(r.faltantes).not.toContain(ruta);
    expect(r.verificados).toBeGreaterThanOrEqual(1);
    expect((await stat(enDisco(ruta))).isFile()).toBe(true);
  });

  test('alterado, faltante y huérfano real: se informan, quedan en el evento y no se borra nada', async () => {
    const rutaAlterada = await derivarConDocumento();
    const rutaFaltante = await derivarConDocumento();
    await conPermiso(enDisco(rutaAlterada), () =>
      writeFile(enDisco(rutaAlterada), 'contenido distinto'),
    );
    await conPermiso(enDisco(rutaFaltante), () => rm(enDisco(rutaFaltante), { force: true }));
    const huerfano = 'documentos/2032/03/huerfano-sin-fila';
    await mkdir(path.dirname(enDisco(huerfano)), { recursive: true });
    await writeFile(enDisco(huerfano), 'sin fila en la base');

    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.alterados).toContain(rutaAlterada);
    expect(r.faltantes).toContain(rutaFaltante);
    expect(r.huerfanos).toEqual([huerfano]);

    const eventos = await e.filas(
      `SELECT actor_tipo, detalle FROM historial.evento
        WHERE accion = 'DOCUMENTOS_VERIFICADOS' ORDER BY secuencia DESC LIMIT 1`,
    );
    expect(eventos[0]!.actor_tipo).toBe('SISTEMA');
    expect(eventos[0]!.detalle).toMatchObject({
      alterados: expect.arrayContaining([rutaAlterada]),
      faltantes: expect.arrayContaining([rutaFaltante]),
      huerfanos: [huerfano],
    });
    // Nunca borra: el huérfano y el alterado siguen en el disco; las filas siguen en la base.
    expect((await stat(enDisco(huerfano))).isFile()).toBe(true);
    expect((await stat(enDisco(rutaAlterada))).isFile()).toBe(true);
    const filas = await e.filas(
      'SELECT count(*)::int AS n FROM derivacion.documento_derivacion WHERE ruta = ANY($1)',
      [[rutaAlterada, rutaFaltante]],
    );
    expect(filas[0]!.n).toBe(2);
  });
});
