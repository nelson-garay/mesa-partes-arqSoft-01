// T048 — Integridad de los documentos de subsanación (B14, FR-027; ADR-026, Principio II): la
// verificación periódica los comprueba y no los informa como huérfanos; si uno se altera o falta se
// informa; nunca se borra nada; y el área no recibe un archivo alterado. Escrita, sin correr.
import { chmod, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { API_OBSERVACIONES, listarObservaciones } from './soporte.js';
import { conSesion, comoBuffer } from '../soporte/personal.js';
import request from 'supertest';
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  type EscenarioSubsanacion,
} from './soporte-subsanar.js';

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

const enDisco = (ruta: string) => path.join(e.sistema.raizArchivos, ruta);

async function subsanado() {
  const ing = await e.expedienteObservado();
  const res = await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
  expect(res.status).toBe(201);
  const [doc] = await e.filas(
    'SELECT id, subsanacion_id, ruta FROM observaciones.documento_subsanacion WHERE expediente_id = $1',
    [ing.id],
  );
  return {
    ing,
    ruta: doc!.ruta as string,
    documentoId: doc!.id as string,
    subsanacionId: doc!.subsanacion_id as string,
  };
}

describe('verificarDocumentos() con documentos de subsanación (B14)', () => {
  test('uno íntegro con su fila no es huérfano ni alterado y cuenta como verificado', async () => {
    const { ruta } = await subsanado();
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.huerfanos).not.toContain(ruta);
    expect(r.alterados).not.toContain(ruta);
    expect(r.faltantes).not.toContain(ruta);
    expect(r.verificados).toBeGreaterThanOrEqual(1);
  });

  test('si se altera, se informa como alterado y no se borra; el área no lo recibe (DOCUMENTO_ALTERADO)', async () => {
    const { ing, ruta, documentoId, subsanacionId } = await subsanado();
    const archivo = enDisco(ruta);
    await chmod(archivo, 0o644);
    await writeFile(archivo, Buffer.concat([await readFile(archivo), Buffer.from('alterado')]));
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.alterados).toContain(ruta);
    expect(await readFile(archivo)).toBeTruthy();

    const res = await comoBuffer(
      conSesion(
        e.secretaria,
        request(e.secretaria.app).get(
          `${API_OBSERVACIONES}/expedientes/${ing.id}/subsanaciones/${subsanacionId}/documentos/${documentoId}`,
        ),
      ),
    );
    expect(res.status).toBe(500);
    expect((res.body as { codigo?: string }).codigo).toBe('DOCUMENTO_ALTERADO');
  });

  test('si falta el archivo, se informa como faltante', async () => {
    const { ruta } = await subsanado();
    const archivo = enDisco(ruta);
    await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
    await rm(archivo, { force: true });
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.faltantes).toContain(ruta);
  });

  test('un archivo en documentos/ sin fila sigue siendo huérfano', async () => {
    const { ruta } = await subsanado();
    const huerfano = `${path.dirname(ruta)}/00000000-0000-7000-8000-00000000f0f0`;
    await writeFile(enDisco(huerfano), 'sin fila');
    const r = await e.sistema.modulos.recepcion.verificarDocumentos();
    expect(r.huerfanos).toContain(huerfano);
    expect(r.huerfanos).not.toContain(ruta);
  });

  test('el listado del área sigue funcionando con la huella registrada', async () => {
    const { ing } = await subsanado();
    const lista = await listarObservaciones(e.secretaria, ing.id);
    expect(lista.status).toBe(200);
  });
});
