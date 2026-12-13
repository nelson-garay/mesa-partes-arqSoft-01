// T032 — Observar un expediente de extremo a extremo (A2 a A6, A12, A13; FR-001 a FR-010, SC-008):
// permisos por rol y competencia, archivado, ya vigente, derivaciones intactas, repetición con la
// misma Idempotency-Key y evento de historial. Escrita, sin correr.
import { randomUUID } from 'node:crypto';
import { archivar } from '../soporte/personal.js';
import {
  iniciarEscenarioObservaciones,
  listarObservaciones,
  observar,
  prepararObservacion,
  type EscenarioObservaciones,
} from './soporte.js';

let e: EscenarioObservaciones;
beforeAll(async () => {
  e = await iniciarEscenarioObservaciones();
});
afterAll(async () => {
  await e?.cerrar();
});

const derivaciones = (expedienteId: string) =>
  e.filas('SELECT * FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY id', [
    expedienteId,
  ]);
const observacionesDe = (expedienteId: string) =>
  e.filas('SELECT * FROM observaciones.observacion WHERE expediente_id = $1', [expedienteId]);

describe('observar con atención vigente (A2)', () => {
  test('201: queda con el área, el responsable, el motivo y la hora del servidor, más el evento', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const res = await observar(secretaria, expedienteId, { motivo: '  Falta el DNI.  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      expedienteId,
      numero: 1,
      motivo: 'Falta el DNI.',
      aviso: { estado: 'SIN_CORREO' },
    });
    const [fila] = await observacionesDe(expedienteId);
    expect(fila).toMatchObject({
      responsable_id: secretaria.usuarioId,
      responsable_rol: 'USUARIO_AREA',
      motivo: 'Falta el DNI.',
      numero: 1,
      envio_id: null,
    });
    const eventos = await e.filas(
      `SELECT detalle FROM historial.evento WHERE accion = 'OBSERVACION_REGISTRADA' AND entidad_id = $1`,
      [expedienteId],
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.detalle).toMatchObject({
      observacionId: res.body.id,
      numero: 1,
      aviso: false,
    });
  });

  test('la preparación dice que puede, y después que ya hay una vigente', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await prepararObservacion(secretaria, expedienteId)).body).toEqual({
      puedeObservar: true,
      motivo: null,
    });
    await observar(secretaria, expedienteId);
    expect((await prepararObservacion(secretaria, expedienteId)).body).toEqual({
      puedeObservar: false,
      motivo: 'OBSERVACION_YA_VIGENTE',
    });
  });

  test('el listado devuelve la observación vigente con su aviso', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const creada = await observar(secretaria, expedienteId);
    const lista = await listarObservaciones(secretaria, expedienteId);
    expect(lista.status).toBe(200);
    expect(lista.body.observaciones).toHaveLength(1);
    expect(lista.body.observaciones[0]).toMatchObject({
      id: creada.body.id,
      vigente: true,
      subsanacion: null,
    });
  });
});

describe('motivo inválido (A3)', () => {
  test.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['2001 caracteres', 'x'.repeat(2001)],
  ])('400 con el motivo %s y no queda nada', async (_nombre, motivo) => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const res = await observar(secretaria, expedienteId, { motivo });
    expect(res.status).toBe(400);
    expect(await observacionesDe(expedienteId)).toHaveLength(0);
  });

  test('2000 caracteres es válido', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await observar(secretaria, expedienteId, { motivo: 'x'.repeat(2000) })).status).toBe(
      201,
    );
  });

  test('428 sin Idempotency-Key', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await observar(secretaria, expedienteId, {}, null)).status).toBe(428);
  });
});

describe('quién no puede observar (A4, FR-003, FR-010)', () => {
  test('Mesa de Partes recibe 403 y no queda nada', async () => {
    const { expedienteId } = await e.expedienteEnAtencion();
    const res = await observar(e.operador, expedienteId);
    expect(res.status).toBe(403);
    expect(await observacionesDe(expedienteId)).toHaveLength(0);
    expect((await prepararObservacion(e.operador, expedienteId)).status).toBe(403);
  });

  test('un área solo con conocimiento: 403 SOLO_CONOCIMIENTO y queda ACCESO_DENEGADO sin el motivo', async () => {
    const id = await e.ingreso();
    const area = await e.areaNueva();
    await e.derivarA(id, area, 'CONOCIMIENTO');
    const personal = await e.personalDe(area);
    const res = await observar(personal, id, { motivo: 'Motivo reservado.' });
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('SOLO_CONOCIMIENTO');
    const eventos = await e.filas(
      `SELECT detalle FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND entidad_id = $1`,
      [id],
    );
    expect(
      eventos.some((x) => (x.detalle as { motivo?: string }).motivo === 'SOLO_CONOCIMIENTO'),
    ).toBe(true);
    expect(JSON.stringify(eventos)).not.toContain('Motivo reservado');
    expect(await observacionesDe(id)).toHaveLength(0);
  });

  test('un área con la atención aún sin recibir: 403 SIN_ATENCION_VIGENTE', async () => {
    const id = await e.ingreso();
    const area = await e.areaNueva();
    await e.derivarA(id, area, 'ATENCION');
    const personal = await e.personalDe(area);
    const res = await observar(personal, id);
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('SIN_ATENCION_VIGENTE');
  });

  test('un área sin derivación: 403 SIN_ATENCION_VIGENTE', async () => {
    const { expedienteId } = await e.expedienteEnAtencion();
    const otra = await e.personalDe(await e.areaNueva());
    const res = await observar(otra, expedienteId);
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('SIN_ATENCION_VIGENTE');
  });

  test('un expediente inexistente es 404', async () => {
    const { secretaria } = await e.expedienteEnAtencion();
    expect((await observar(secretaria, randomUUID())).status).toBe(404);
  });
});

describe('archivado (A5, FR-004)', () => {
  test('409 EXPEDIENTE_ARCHIVADO y no queda nada', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await archivar(secretaria, expedienteId)).status).toBe(201);
    const res = await observar(secretaria, expedienteId);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    expect(await observacionesDe(expedienteId)).toHaveLength(0);
  });
});

describe('ya hay una vigente (A6, FR-005)', () => {
  test('la segunda se rechaza con 409 OBSERVACION_YA_VIGENTE y no queda otra fila', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await observar(secretaria, expedienteId)).status).toBe(201);
    const segunda = await observar(secretaria, expedienteId);
    expect(segunda.status).toBe(409);
    expect(segunda.body.codigo).toBe('OBSERVACION_YA_VIGENTE');
    expect(await observacionesDe(expedienteId)).toHaveLength(1);
  });

  test('sin subsanación no hay forma de saltarse la regla: el disparador de la base la rechaza (ADR-024)', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    expect((await observar(secretaria, expedienteId)).status).toBe(201);
    await expect(
      e.base.app.query(
        `INSERT INTO observaciones.observacion
           (expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre, responsable_id,
            responsable_rol, clave_idempotencia)
         VALUES ($1, 'EXP-X', 2, 'x', $2, 'Área', $3, 'USUARIO_AREA', $4)`,
        [expedienteId, randomUUID(), randomUUID(), randomUUID()],
      ),
    ).rejects.toThrow(/OBSERVACION_YA_VIGENTE/);
  });

  test('tras la subsanación se puede observar de nuevo y se conservan todas (FR-005)', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const primera = await observar(secretaria, expedienteId, { motivo: 'Primera.' });
    // La subsanación llega en la fase B: aquí se simula su fila para probar la regla de la base.
    await e.filas(
      `INSERT INTO observaciones.subsanacion (observacion_id, expediente_id, clave_idempotencia)
       VALUES ($1, $2, $3)`,
      [primera.body.id, expedienteId, randomUUID()],
    );
    const segunda = await observar(secretaria, expedienteId, { motivo: 'Segunda.' });
    expect(segunda.status).toBe(201);
    expect(segunda.body.numero).toBe(2);
    expect(await observacionesDe(expedienteId)).toHaveLength(2);
    const lista = await listarObservaciones(secretaria, expedienteId);
    expect(lista.body.observaciones.map((o: { numero: number }) => o.numero)).toEqual([2, 1]);
    expect(lista.body.observaciones[1].vigente).toBe(false);
  });
});

describe('las derivaciones no cambian (A12, FR-007, SC-008)', () => {
  test('la comparación antes y después no tiene diferencias', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const antes = await derivaciones(expedienteId);
    expect((await observar(secretaria, expedienteId)).status).toBe(201);
    expect(await derivaciones(expedienteId)).toEqual(antes);
  });
});

describe('repetición (A13, FR-009)', () => {
  test('la misma Idempotency-Key devuelve la original (200) sin duplicar', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const clave = randomUUID();
    const a = await observar(secretaria, expedienteId, {}, clave);
    const b = await observar(secretaria, expedienteId, {}, clave);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body.id).toBe(a.body.id);
    expect(await observacionesDe(expedienteId)).toHaveLength(1);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'OBSERVACION_REGISTRADA' AND entidad_id = $1`,
        [expedienteId],
      ),
    ).toHaveLength(1);
  });
});

describe('listado y acceso (FR-029)', () => {
  test('un área sin derivación vigente recibe 403 y queda ACCESO_DENEGADO sin contenido', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    await observar(secretaria, expedienteId, { motivo: 'Contenido reservado.' });
    const ajena = await e.personalDe(await e.areaNueva());
    const res = await listarObservaciones(ajena, expedienteId);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('Contenido reservado');
    const eventos = await e.filas(
      `SELECT detalle FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND entidad_id = $1`,
      [expedienteId],
    );
    expect(eventos.length).toBeGreaterThanOrEqual(1);
  });

  test('Mesa de Partes no usa esta ruta: 403', async () => {
    const { expedienteId } = await e.expedienteEnAtencion();
    expect((await listarObservaciones(e.operador, expedienteId)).status).toBe(403);
  });
});
