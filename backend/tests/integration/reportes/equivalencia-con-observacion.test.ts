// T050 — 004 no cambia lo que cuenta el reporte (ADR-028, FR-015, SC-004): «observado» es una
// condición, no un estado. Antes, durante y después de observar y de subsanar, el estado de la
// consulta pública es el mismo en que `GET /reportes/expedientes` cuenta el expediente; el filtro
// `estado=OBSERVADO` no existe. Archivado con observación vigente sigue siendo ARCHIVADO.
// No edita `equivalencia-con-seguimiento.test.ts` (007). Escrita, sin correr.
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import { conSesion } from '../soporte/personal.js';
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  type EscenarioSubsanacion,
} from '../observaciones/soporte-subsanar.js';
import { observar } from '../observaciones/soporte.js';

const ESTADOS = ['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO'] as const;
type Conteo = Record<(typeof ESTADOS)[number], number>;

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

const anioDeLima = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(
    new Date(),
  );

const reporte = (extra: Record<string, string> = {}) =>
  conSesion(
    e.operador,
    request(e.sistema.app)
      .get('/api/v1/reportes/expedientes')
      .set(CSRF)
      .query({ periodo: 'ANIO', valor: anioDeLima(), ...extra }),
  );

async function conteo(): Promise<{ total: number; porEstado: Conteo }> {
  const res = await reporte();
  expect(res.status).toBe(200);
  const { total, porEstado } = res.body as { total: number; porEstado: Conteo };
  expect(ESTADOS.reduce((suma, s) => suma + porEstado[s], 0)).toBe(total);
  return { total, porEstado };
}

/** Cuánto cambió cada estado entre dos conteos. */
const delta = (antes: Conteo, despues: Conteo) =>
  Object.fromEntries(ESTADOS.map((s) => [s, despues[s] - antes[s]])) as Conteo;

describe('el reporte cuenta igual con y sin observación', () => {
  test('En trámite: observar y subsanar no mueven ningún conteo', async () => {
    const ing = await e.expedienteEnAtencion();
    const base = await conteo();
    expect((await e.consultarSeguimiento(ing)).body.estado).toBe('EN_TRAMITE');

    expect(
      (await observar(e.secretaria, ing.id, { motivo: 'Falta la copia de su DNI.' })).status,
    ).toBe(201);
    const observado = await e.consultarSeguimiento(ing);
    expect(observado.body.estado).toBe('EN_TRAMITE');
    expect(observado.body.observacion).toBeDefined();
    const durante = await conteo();
    expect(durante.total).toBe(base.total);
    expect(durante.porEstado).toEqual(base.porEstado);

    const res = await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
    expect(res.status).toBe(201);
    const despues = await e.consultarSeguimiento(ing);
    expect(despues.body.estado).toBe('EN_TRAMITE');
    expect(despues.body.observacion).toBeUndefined();
    const final = await conteo();
    expect(final.total).toBe(base.total);
    expect(final.porEstado).toEqual(base.porEstado);
  });

  test('Respondido: observar mantiene RESPONDIDO en la consulta y en el reporte', async () => {
    const ing = await e.expedienteEnAtencion();
    await e.responderConDocumento(ing.id);
    const antes = await conteo();
    expect((await e.consultarSeguimiento(ing)).body.estado).toBe('RESPONDIDO');

    expect((await observar(e.secretaria, ing.id, { motivo: 'Aclare su dirección.' })).status).toBe(
      201,
    );
    const visto = await e.consultarSeguimiento(ing);
    expect(visto.body.estado).toBe('RESPONDIDO');
    expect(visto.body.observacion).toBeDefined();
    const despues = await conteo();
    expect(delta(antes.porEstado, despues.porEstado)).toEqual({
      RECIBIDO: 0,
      EN_TRAMITE: 0,
      RESPONDIDO: 0,
      ARCHIVADO: 0,
    });
    expect(despues.total).toBe(antes.total);
  });

  test('Archivado con observación vigente: sigue ARCHIVADO y la consulta aún muestra la observación', async () => {
    const ing = await e.expedienteEnAtencion();
    await e.responderConDocumento(ing.id);
    expect((await observar(e.secretaria, ing.id, { motivo: 'Falta un dato.' })).status).toBe(201);
    const antes = await conteo();

    expect((await e.archivar(ing.id)).status).toBe(201);
    const despues = await conteo();
    expect(delta(antes.porEstado, despues.porEstado)).toEqual({
      RECIBIDO: 0,
      EN_TRAMITE: 0,
      RESPONDIDO: -1,
      ARCHIVADO: 1,
    });
    const visto = await e.consultarSeguimiento(ing);
    expect(visto.body.estado).toBe('ARCHIVADO');
    expect(visto.body.observacion).toBeDefined();
  });

  test('Recibido (sin derivar) no se puede observar: 403 y el conteo no cambia', async () => {
    const ing = await e.ingreso();
    const antes = await conteo();
    const res = await observar(e.secretaria, ing.id, { motivo: 'No procede.' });
    expect(res.status).toBe(403);
    const despues = await conteo();
    expect(despues).toEqual(antes);
    expect((await e.consultarSeguimiento(ing)).body.estado).toBe('RECIBIDO');
  });

  test('`estado=OBSERVADO` no existe como filtro del reporte: 400', async () => {
    const res = await reporte({ estado: 'OBSERVADO' });
    expect(res.status).toBe(400);
  });
});
