// T034 — Dos observaciones simultáneas sobre el mismo expediente (A6, SC-010; ADR-027): la compuerta
// serializa y la segunda ve la primera como vigente. Una da 201 y la otra 409 OBSERVACION_YA_VIGENTE,
// y queda exactamente una fila. Escrita, sin correr.
import { iniciarEscenarioObservaciones, observar, type EscenarioObservaciones } from './soporte.js';

let e: EscenarioObservaciones;
beforeAll(async () => {
  e = await iniciarEscenarioObservaciones();
});
afterAll(async () => {
  await e?.cerrar();
});

describe('observar en paralelo (A6)', () => {
  test('una gana con 201, la otra recibe 409 OBSERVACION_YA_VIGENTE y queda una sola fila', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const [a, b] = await Promise.all([
      observar(secretaria, expedienteId, { motivo: 'Primera observación.' }),
      observar(secretaria, expedienteId, { motivo: 'Segunda observación.' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const perdedora = a.status === 409 ? a : b;
    expect(perdedora.body.codigo).toBe('OBSERVACION_YA_VIGENTE');
    const filas = await e.filas(
      'SELECT numero FROM observaciones.observacion WHERE expediente_id = $1',
      [expedienteId],
    );
    expect(filas).toEqual([{ numero: 1 }]);
  });

  test('con 8 intentos simultáneos solo uno se registra', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const rs = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        observar(secretaria, expedienteId, { motivo: `Intento ${i + 1}.` }),
      ),
    );
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(7);
    const filas = await e.filas(
      'SELECT 1 FROM observaciones.observacion WHERE expediente_id = $1',
      [expedienteId],
    );
    expect(filas).toHaveLength(1);
  });
});
