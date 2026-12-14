// T032 (repuesta en la fase B) — Observar y derivar a otra área (FR-005, FR-007, ADR-027). Reponen los dos
// casos que la fase A quitó de `observar.test.ts` por tener expectativas ambiguas (derivar a otra área; el
// que aceptaba 201 o 409), ahora con expectativas exactas: la observación vigente NO impide derivar; la
// observación sigue siendo del área que la hizo; y otra área con atención no puede registrar una segunda
// mientras la primera siga vigente. Escrita, sin correr.
import { confirmarRecepcion, derivarDesde } from '../soporte/personal.js';
import {
  iniciarEscenarioObservaciones,
  listarObservaciones,
  observar,
  type EscenarioObservaciones,
} from './soporte.js';

let e: EscenarioObservaciones;
beforeAll(async () => {
  e = await iniciarEscenarioObservaciones();
});
afterAll(async () => {
  await e?.cerrar();
});

const observacionesDe = (expedienteId: string) =>
  e.filas('SELECT * FROM observaciones.observacion WHERE expediente_id = $1', [expedienteId]);

describe('con una observación vigente, la derivación a otra área sigue permitida (FR-007)', () => {
  test('derivar para atención a otra área: 201, y la segunda área no puede observar: 409 OBSERVACION_YA_VIGENTE', async () => {
    const { expedienteId, derivacionId, secretaria } = await e.expedienteEnAtencion();
    const primera = await observar(secretaria, expedienteId, { motivo: 'Falta el DNI.' });
    expect(primera.status).toBe(201);

    const otraArea = await e.areaNueva();
    const derivada = await derivarDesde(secretaria, expedienteId, derivacionId, {
      areaId: otraArea,
      finalidad: 'ATENCION',
      indicaciones: 'Para su atención.',
    });
    expect(derivada.status).toBe(201);

    const personalNuevo = await e.personalDe(otraArea);
    const nuevaDerivacion = derivada.body.derivaciones[0].id as string;
    expect((await confirmarRecepcion(personalNuevo, nuevaDerivacion)).status).toBe(200);

    const segunda = await observar(personalNuevo, expedienteId, { motivo: 'Otra observación.' });
    expect(segunda.status).toBe(409);
    expect(segunda.body.codigo).toBe('OBSERVACION_YA_VIGENTE');

    const filas = await observacionesDe(expedienteId);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      id: primera.body.id,
      motivo: 'Falta el DNI.',
      area_id: e.destino,
    });
  });

  test('derivar con conocimiento a otra área: 201; esa área no puede observar (403 SOLO_CONOCIMIENTO) y la observación sigue vigente', async () => {
    const { expedienteId, derivacionId, secretaria } = await e.expedienteEnAtencion();
    const primera = await observar(secretaria, expedienteId, { motivo: 'Falta el DNI.' });
    expect(primera.status).toBe(201);

    const otraArea = await e.areaNueva();
    const derivada = await derivarDesde(secretaria, expedienteId, derivacionId, {
      areaId: otraArea,
      finalidad: 'CONOCIMIENTO',
    });
    expect(derivada.status).toBe(201);

    const personalNuevo = await e.personalDe(otraArea);
    const res = await observar(personalNuevo, expedienteId, { motivo: 'No me corresponde.' });
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('SOLO_CONOCIMIENTO');

    const lista = await listarObservaciones(secretaria, expedienteId);
    expect(lista.status).toBe(200);
    expect(lista.body.observaciones).toHaveLength(1);
    expect(lista.body.observaciones[0]).toMatchObject({ id: primera.body.id, vigente: true });
    expect(await observacionesDe(expedienteId)).toHaveLength(1);
  });
});
