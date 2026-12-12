// T017 — La verificación de documentos con varias fuentes (FR-027, research D8): un documento de
// respuesta con su fila no es huérfano; uno alterado o faltante se informa; un archivo sin fila
// sigue siendo huérfano; nunca se borra nada.
import { chmod, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { subirAdjuntoRespuesta, responder } from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenarioRespuestas, type EscenarioRespuestas } from '../respuestas/soporte.js';

let e: EscenarioRespuestas;

beforeAll(async () => {
  e = await iniciarEscenarioRespuestas();
});
afterAll(async () => {
  await e?.cerrar();
});

const enDisco = (ruta: string) => path.join(e.sistema.raizArchivos, ruta);

/** Responde con un documento y devuelve su ruta. */
async function responderConDocumento(): Promise<string> {
  const { expedienteId, secretaria } = await e.expedienteEnAtencion();
  const adjunto = await subirAdjuntoRespuesta(
    secretaria,
    await pdfValido(`respuesta ${randomUUID()}`),
  );
  expect(adjunto.status).toBe(201);
  const res = await responder(secretaria, expedienteId, { adjuntos: [adjunto.body.id] });
  expect(res.status).toBe(201);
  const [fila] = await e.filas(
    'SELECT ruta FROM respuestas.documento_respuesta WHERE respuesta_id = $1',
    [res.body.id],
  );
  return fila!.ruta as string;
}

async function conPermiso<T>(archivo: string, fn: () => Promise<T>): Promise<T> {
  await chmod(archivo, 0o644).catch(() => undefined);
  await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
  return fn();
}

describe('verificarDocumentos() con documentos de derivación y de respuesta', () => {
  test('un documento de respuesta íntegro con su fila no es huérfano ni alterado', async () => {
    const ruta = await responderConDocumento();
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.huerfanos).not.toContain(ruta);
    expect(r.alterados).not.toContain(ruta);
    expect(r.faltantes).not.toContain(ruta);
    expect(r.verificados).toBeGreaterThanOrEqual(1);
    expect((await stat(enDisco(ruta))).isFile()).toBe(true);
  });

  test('alterado y faltante se informan; el huérfano real sigue siéndolo; no se borra nada', async () => {
    const rutaAlterada = await responderConDocumento();
    const rutaFaltante = await responderConDocumento();
    await conPermiso(enDisco(rutaAlterada), () =>
      writeFile(enDisco(rutaAlterada), 'contenido distinto'),
    );
    await conPermiso(enDisco(rutaFaltante), () => rm(enDisco(rutaFaltante), { force: true }));
    const huerfano = 'documentos/2033/03/huerfano-sin-fila';
    await mkdir(path.dirname(enDisco(huerfano)), { recursive: true });
    await writeFile(enDisco(huerfano), 'sin fila en la base');

    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.alterados).toContain(rutaAlterada);
    expect(r.faltantes).toContain(rutaFaltante);
    expect(r.huerfanos).toEqual([huerfano]);
    expect((await stat(enDisco(huerfano))).isFile()).toBe(true);
    expect((await stat(enDisco(rutaAlterada))).isFile()).toBe(true);
    const filas = await e.filas(
      'SELECT count(*)::int AS n FROM respuestas.documento_respuesta WHERE ruta = ANY($1)',
      [[rutaAlterada, rutaFaltante]],
    );
    expect(filas[0]!.n).toBe(2);
  });
});
