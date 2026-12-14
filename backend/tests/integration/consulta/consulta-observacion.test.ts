// T044 — La consulta pública con observación (B1, B2; FR-015, FR-016, FR-017; ADR-028): `observacion` con
// `desde`, `motivo` y los documentos vigentes (nombre, clase y fecha); ausente si nunca se observó o ya se
// subsanó; sin nombres de personal, sin huella y con el estado en uno de los cuatro. Escrita, sin correr.
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  type EscenarioSubsanacion,
} from '../observaciones/soporte-subsanar.js';

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

describe('con una observación vigente (B1)', () => {
  test('trae desde, motivo y los documentos vigentes, y el estado sigue siendo uno de los cuatro', async () => {
    const ing = await e.expedienteObservado('Falta la copia legible de su DNI.');
    const res = await e.consultarSeguimiento(ing);
    expect(res.status).toBe(200);
    expect(['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO']).toContain(res.body.estado);
    expect(res.body.observacion).toMatchObject({
      motivo: 'Falta la copia legible de su DNI.',
      desde: expect.stringMatching(/-05:00$/),
    });
    expect(res.body.observacion.documentos.length).toBeGreaterThanOrEqual(1);
    for (const d of res.body.observacion.documentos) {
      expect(Object.keys(d).sort()).toEqual(['clase', 'id', 'nombre', 'presentadoEn']);
    }
    expect(Object.keys(res.body.observacion).sort()).toEqual(['desde', 'documentos', 'motivo']);
  });

  test('no filtra personal, rol, área, huella, ruta ni datos del aviso, y el recorrido no cambia', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.consultarSeguimiento(ing);
    const texto = JSON.stringify(res.body.observacion);
    expect(texto).not.toMatch(/sha256|huella|ruta|rol|responsable|envio|aviso|areaId|secretaria/i);
    // Sin pasos nuevos «Observación registrada» ni «Subsanación recibida» (ADR-028, decisión).
    expect(JSON.stringify(res.body.recorrido)).not.toMatch(/observa|subsana/i);
  });
});

describe('sin observación vigente (B2, FR-015)', () => {
  test('uno nunca observado no tiene la clave `observacion`', async () => {
    const ing = await e.expedienteEnAtencion();
    const res = await e.consultarSeguimiento(ing);
    expect(res.status).toBe(200);
    expect('observacion' in res.body).toBe(false);
  });

  test('uno ya subsanado tampoco la tiene, aunque haya habido una', async () => {
    const ing = await e.expedienteObservado();
    const envio = await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
    expect(envio.status).toBe(201);
    const res = await e.consultarSeguimiento(ing);
    expect(res.status).toBe(200);
    expect('observacion' in res.body).toBe(false);
  });
});
