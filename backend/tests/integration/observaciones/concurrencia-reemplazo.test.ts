// T047 — Dos subsanaciones simultáneas sobre el mismo documento (B11, SC-010; ADR-024, ADR-027): la
// compuerta serializa, la segunda ve la observación ya cerrada y exactamente una prospera; el índice
// único parcial es la defensa en profundidad. Escrita, sin correr.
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

describe('reemplazos simultáneos (B11)', () => {
  test('dos subsanaciones sobre el mismo documento: una prospera y la otra recibe 409', async () => {
    const ing = await e.expedienteObservado();
    const [original] = await e.documentosVigentes(ing);
    const declaracion = [{ accion: 'REEMPLAZA' as const, reemplazaDocumentoId: original!.id }];
    const [a, b] = await Promise.all([
      e.enviar(ing, { archivos: [await pdfNombrado('v2-a.pdf')], declaraciones: declaracion }),
      e.enviar(ing, { archivos: [await pdfNombrado('v2-b.pdf')], declaraciones: declaracion }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const perdedora = a.status === 409 ? a : b;
    expect(['SIN_OBSERVACION_VIGENTE', 'REEMPLAZO_NO_VIGENTE']).toContain(perdedora.body.codigo);
    const filas = await e.filas(
      'SELECT reemplaza_documento_id FROM observaciones.documento_subsanacion WHERE expediente_id = $1',
      [ing.id],
    );
    expect(filas).toEqual([{ reemplaza_documento_id: original!.id }]);
  });

  test('ocho intentos a la vez: exactamente una subsanación y un documento', async () => {
    const ing = await e.expedienteObservado();
    const rs = await Promise.all(
      Array.from({ length: 8 }, async (_, i) =>
        e.enviar(ing, { archivos: [await pdfNombrado(`intento-${i}.pdf`)] }),
      ),
    );
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(7);
    expect(
      await e.filas('SELECT 1 FROM observaciones.subsanacion WHERE expediente_id = $1', [ing.id]),
    ).toHaveLength(1);
  });
});
