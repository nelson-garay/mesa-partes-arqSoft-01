// T049 — Versiones de documentos para el área (D2 a D4; FR-029, FR-033; ADR-030): el listado por
// documento con AGREGA o REEMPLAZA y la huella, la descarga de una versión de subsanación (con su evento
// antes de entregar, y 503 si el historial no responde), la descarga de la original por la ruta de
// Derivación de siempre, y 403 sin derivación vigente. Escrita, sin correr.
import { createHash } from 'node:crypto';
import request from 'supertest';
import { API_OBSERVACIONES, listarObservaciones } from './soporte.js';
import {
  conSesion,
  comoBuffer,
  descargarDocumentoArea,
  type SesionDePersonal,
} from '../soporte/personal.js';
import {
  conFallo,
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

const descargar = (
  s: SesionDePersonal,
  expedienteId: string,
  subsanacionId: string,
  documentoId: string,
) =>
  comoBuffer(
    conSesion(
      s,
      request(s.app).get(
        `${API_OBSERVACIONES}/expedientes/${expedienteId}/subsanaciones/${subsanacionId}/documentos/${documentoId}`,
      ),
    ),
  );

async function subsanadoConDosVersiones() {
  const ing = await e.expedienteObservado();
  const [original] = await e.documentosVigentes(ing);
  const nuevo = await pdfNombrado('dni.pdf');
  const reemplazo = await pdfNombrado('solicitud-v2.pdf');
  const res = await e.enviar(ing, {
    archivos: [nuevo, reemplazo],
    declaraciones: [
      { accion: 'AGREGA' },
      { accion: 'REEMPLAZA', reemplazaDocumentoId: original!.id },
    ],
  });
  expect(res.status).toBe(201);
  const lista = await listarObservaciones(e.secretaria, ing.id);
  const subsanacion = lista.body.observaciones[0].subsanacion;
  return { ing, original: original!, nuevo, reemplazo, subsanacion };
}

describe('listado por documento (D2, FR-029)', () => {
  test('cada documento trae AGREGA o REEMPLAZA, la versión que reemplaza y su huella', async () => {
    const { original, nuevo, reemplazo, subsanacion } = await subsanadoConDosVersiones();
    const [agrega, reemplaza] = subsanacion.documentos;
    expect(agrega).toMatchObject({
      orden: 1,
      accion: 'AGREGA',
      nombre: 'dni.pdf',
      reemplaza: null,
    });
    expect(agrega.huella).toBe(createHash('sha256').update(nuevo.contenido).digest('hex'));
    expect(reemplaza).toMatchObject({
      orden: 2,
      accion: 'REEMPLAZA',
      nombre: 'solicitud-v2.pdf',
      reemplaza: { documentoId: original.id, origen: 'RECEPCION', nombre: original.nombre },
    });
    expect(reemplaza.huella).toBe(createHash('sha256').update(reemplazo.contenido).digest('hex'));
    expect(subsanacion.recibidaEn).toMatch(/Z$/);
  });
});

describe('descarga de una versión de subsanación (D3)', () => {
  test('200 con los mismos bytes, nosniff, y el evento DOCUMENTO_SUBSANACION_DESCARGADO', async () => {
    const { ing, nuevo, subsanacion } = await subsanadoConDosVersiones();
    const res = await descargar(e.secretaria, ing.id, subsanacion.id, subsanacion.documentos[0].id);
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(res.body as Buffer).equals(nuevo.contenido)).toBe(true);
    const eventos = await e.filas(
      `SELECT detalle FROM historial.evento WHERE accion = 'DOCUMENTO_SUBSANACION_DESCARGADO' AND entidad_id = $1`,
      [ing.id],
    );
    expect(eventos).toHaveLength(1);
    expect(JSON.stringify(eventos)).not.toContain('%PDF');
  });

  test('con el historial caído: 503 AUDITORIA_NO_DISPONIBLE y ningún archivo', async () => {
    const { ing, subsanacion } = await subsanadoConDosVersiones();
    const res = await conFallo(
      e.base,
      'historial.evento',
      `NEW.accion = 'DOCUMENTO_SUBSANACION_DESCARGADO'`,
      () => descargar(e.secretaria, ing.id, subsanacion.id, subsanacion.documentos[0].id),
    );
    expect(res.status).toBe(503);
    expect((res.body as { codigo?: string }).codigo).toBe('AUDITORIA_NO_DISPONIBLE');
    expect(Buffer.isBuffer(res.body)).toBe(false);
  });

  test('un documento que no es de esa subsanación o de ese expediente: 404', async () => {
    const { ing, subsanacion } = await subsanadoConDosVersiones();
    const otro = await subsanadoConDosVersiones();
    const res = await descargar(
      e.secretaria,
      ing.id,
      subsanacion.id,
      otro.subsanacion.documentos[0].id,
    );
    expect(res.status).toBe(404);
  });
});

describe('la versión original (D2)', () => {
  test('se descarga por la ruta de Derivación que ya existe, sin cambios', async () => {
    const { ing, original } = await subsanadoConDosVersiones();
    const res = await descargarDocumentoArea(e.secretaria, ing.id, original.id);
    expect(res.status).toBe(200);
  });
});

describe('acceso (D4, FR-032)', () => {
  test('un área sin derivación vigente: 403 y ACCESO_DENEGADO sin revelar contenido', async () => {
    const { ing, subsanacion } = await subsanadoConDosVersiones();
    const ajena = await e.personalDe(await e.areaNueva());
    const res = await descargar(ajena, ing.id, subsanacion.id, subsanacion.documentos[0].id);
    expect(res.status).toBe(403);
    expect(Buffer.isBuffer(res.body)).toBe(false);
    const eventos = await e.filas(
      `SELECT detalle FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND entidad_id = $1`,
      [ing.id],
    );
    expect(eventos.length).toBeGreaterThanOrEqual(1);
  });

  test('Mesa de Partes no usa esta ruta: 403', async () => {
    const { ing, subsanacion } = await subsanadoConDosVersiones();
    const res = await descargar(e.operador, ing.id, subsanacion.id, subsanacion.documentos[0].id);
    expect(res.status).toBe(403);
  });
});
