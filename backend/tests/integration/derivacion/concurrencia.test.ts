// T041 — Concurrencia real contra Postgres (research D2 y D16): dos operadores derivan el mismo
// ingreso, y desactivar un área compite con derivar hacia ella.
// T092 — Dos confirmaciones de la misma derivación a la vez.
// T113 — Dos derivaciones para atención a la vez desde la misma derivación recibida.
// T134 — Devolver contra confirmar, dos devoluciones y desactivar el área de origen contra devolver.
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import {
  confirmarRecepcion,
  conSesion,
  crearArea,
  derivar,
  derivarDesde,
  devolver,
  sesionDe,
} from '../soporte/personal.js';
import { insertarDerivacion } from '../soporte/derivaciones.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;

beforeAll(async () => {
  e = await iniciarEscenario();
});
afterAll(async () => {
  await e?.cerrar();
});

test('dos operadores a la vez sobre el mismo ingreso: una gana y la otra no deja nada', async () => {
  const otro = await sesionDe(e.base, e.sistema.app);
  for (let intento = 0; intento < 3; intento += 1) {
    const id = await e.ingreso();
    const respuestas = await Promise.all([
      derivar(e.operador, id, { areaId: e.destino }),
      derivar(otro, id, { areaId: e.destino }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body.codigo).toBe('EXPEDIENTE_YA_DERIVADO');
    expect(
      await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(1);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'EXPEDIENTE_DERIVADO' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(1);
  }
});

// T092 — Dos personas del área confirman la misma derivación a la vez (H2-E4, research D2).
test('dos confirmaciones simultáneas: una gana, la otra 409 con el estado actual y sin eventos de más', async () => {
  const area = await crearArea(e.base);
  const primera = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  const segunda = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  for (let intento = 0; intento < 3; intento += 1) {
    const id = await e.ingreso();
    const { derivacionId } = await e.derivarA(id, area);
    const respuestas = await Promise.all([
      confirmarRecepcion(primera, derivacionId),
      confirmarRecepcion(segunda, derivacionId),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'RECIBIDA',
    });
    const ganadora = respuestas.find((r) => r.status === 200)!;
    const [fila] = await e.filas(
      'SELECT estado, recibida_por FROM derivacion.derivacion WHERE id = $1',
      [derivacionId],
    );
    expect(fila!.estado).toBe('RECIBIDA');
    expect([primera.nombreUsuario, segunda.nombreUsuario]).toContain(ganadora.body.recibida.por);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'DERIVACION_RECIBIDA' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(1);
  }
});

test('desactivar un área y derivar hacia ella: nunca queda desactivada con una vigente', async () => {
  const admin = await sesionDe(e.base, e.sistema.app, 'ADMINISTRADOR_SISTEMA');
  for (let intento = 0; intento < 5; intento += 1) {
    const area = await crearArea(e.base);
    const id = await e.ingreso();
    const [derivacion, desactivacion] = await Promise.all([
      derivar(e.operador, id, { areaId: area }),
      conSesion(
        admin,
        request(e.sistema.app).put(`/api/v1/areas/${area}/estado`).set(CSRF).set('If-Match', '"1"'),
      ).send({ estado: 'DESACTIVADA' }),
    ]);
    // Exactamente una de las dos se impone.
    expect([
      [201, 409],
      [409, 200],
    ]).toContainEqual([derivacion.status, desactivacion.status]);
    const [fila] = await e.filas(
      `SELECT a.estado,
              (SELECT count(*)::int FROM derivacion.derivacion d
                WHERE d.area_destino_id = a.id AND d.estado = 'PENDIENTE_RECEPCION') AS vigentes
         FROM administracion.area a WHERE a.id = $1`,
      [area],
    );
    expect(fila!.estado === 'DESACTIVADA' && (fila!.vigentes as number) > 0).toBe(false);
  }
});

// T113 — Dos derivaciones para atención a la vez desde la misma derivación recibida, con
// FR-017 en no (H3-E1, research D2): una gana y la otra no deja nada.
test('dos personas del área derivan a la vez: una gana, la otra 409 con el estado actual y sin eventos de más', async () => {
  const area = await crearArea(e.base);
  const destinoA = await crearArea(e.base);
  const destinoB = await crearArea(e.base);
  const primera = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  const segunda = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  for (let intento = 0; intento < 3; intento += 1) {
    const id = await e.ingreso();
    const { derivacionId } = await e.derivarA(id, area);
    expect((await confirmarRecepcion(primera, derivacionId)).status).toBe(200);
    const respuestas = await Promise.all([
      derivarDesde(primera, id, derivacionId, { areaId: destinoA }),
      derivarDesde(segunda, id, derivacionId, { areaId: destinoB }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'DERIVADA',
    });
    const [original] = await e.filas(
      'SELECT estado, cerrada_por_derivacion_id FROM derivacion.derivacion WHERE id = $1',
      [derivacionId],
    );
    expect(original!.estado).toBe('DERIVADA');
    // Solo la del ingreso y la ganadora; una sola atención vigente en el expediente.
    expect(
      await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(2);
    expect(
      await e.filas(
        `SELECT 1 FROM derivacion.derivacion
          WHERE expediente_id = $1 AND finalidad = 'ATENCION'
            AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')`,
        [id],
      ),
    ).toHaveLength(1);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'EXPEDIENTE_DERIVADO' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(2);
  }
});

test('derivar desde el área y confirmar la recepción de la nueva a la vez no deja estados cruzados', async () => {
  const area = await crearArea(e.base);
  const destino2 = await crearArea(e.base);
  const origen = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  const receptor = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', destino2);
  const id = await e.ingreso();
  const { derivacionId } = await e.derivarA(id, area);
  expect((await confirmarRecepcion(origen, derivacionId)).status).toBe(200);
  const nueva = await derivarDesde(origen, id, derivacionId, { areaId: destino2 });
  expect(nueva.status).toBe(201);
  const [recibida, repetida] = await Promise.all([
    confirmarRecepcion(receptor, nueva.body.derivaciones[0].id),
    derivarDesde(origen, id, derivacionId, { areaId: destino2 }),
  ]);
  expect(recibida.status).toBe(200);
  expect(repetida.status).toBe(409);
});

// T134 — Confirmar la recepción y devolver la misma derivación a la vez (D2): se aplican una tras
// otra. Si la devolución gana, la confirmación responde 409 con el estado actual; si gana la
// confirmación, la devolución parte de RECIBIDA. Nunca quedan dos derivaciones inversas.
test('confirmar y devolver a la vez: nunca queda un estado cruzado ni dos inversas', async () => {
  const area = await crearArea(e.base);
  const primera = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  const segunda = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  for (let intento = 0; intento < 5; intento += 1) {
    const id = await e.ingreso();
    const { derivacionId } = await e.derivarA(id, area);
    const [confirmacion, devolucion] = await Promise.all([
      confirmarRecepcion(primera, derivacionId),
      devolver(segunda, derivacionId),
    ]);
    expect(devolucion.status).toBe(201);
    expect([200, 409]).toContain(confirmacion.status);
    if (confirmacion.status === 409) {
      expect(confirmacion.body).toMatchObject({
        codigo: 'DERIVACION_CAMBIO_ESTADO',
        estadoActual: 'DEVUELTA',
      });
    }
    const [original] = await e.filas(
      'SELECT estado, recibida_por FROM derivacion.derivacion WHERE id = $1',
      [derivacionId],
    );
    expect(original!.estado).toBe('DEVUELTA');
    // Si la recepción se confirmó antes, quedó registrada; si no, no hay recepción ni evento.
    expect(original!.recibida_por !== null).toBe(confirmacion.status === 200);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'DERIVACION_RECIBIDA' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(confirmacion.status === 200 ? 1 : 0);
    expect(
      await e.filas(
        'SELECT 1 FROM derivacion.derivacion WHERE devuelve_id = $1 AND es_devolucion',
        [derivacionId],
      ),
    ).toHaveLength(1);
  }
});

test('dos devoluciones a la vez: una gana, la otra 409 con el estado actual y sin registros de más', async () => {
  const area = await crearArea(e.base);
  const primera = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  const segunda = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', area);
  for (let intento = 0; intento < 5; intento += 1) {
    const id = await e.ingreso();
    const { derivacionId } = await e.derivarA(id, area);
    const respuestas = await Promise.all([
      devolver(primera, derivacionId, 'Una.'),
      devolver(segunda, derivacionId, 'Otra.'),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)!.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'DEVUELTA',
    });
    expect(
      await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(2);
    expect(
      await e.filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'DERIVACION_DEVUELTA' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(1);
  }
});

// T134 — Desactivar el área de origen y devolver hacia ella a la vez (D16): una se impone, y nunca
// queda una devolución pendiente hacia un área desactivada.
test('desactivar el área de origen y devolver hacia ella: nunca queda una devolución pendiente hacia un área desactivada', async () => {
  const admin = await sesionDe(e.base, e.sistema.app, 'ADMINISTRADOR_SISTEMA');
  const destino = await crearArea(e.base);
  const receptor = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', destino);
  for (let intento = 0; intento < 5; intento += 1) {
    // Un área sin personal ni tipos que ya derivó todo lo suyo: se puede desactivar.
    const origen = await crearArea(e.base);
    const id = await e.ingreso();
    const [expediente] = await e.filas('SELECT codigo FROM recepcion.expediente WHERE id = $1', [
      id,
    ]);
    const derivacionId = await insertarDerivacion(e.base.superusuario, {
      expediente_id: id,
      expediente_codigo: expediente!.codigo,
      area_origen_id: origen,
      area_destino_id: destino,
    });
    const [devolucion, desactivacion] = await Promise.all([
      devolver(receptor, derivacionId),
      conSesion(
        admin,
        request(e.sistema.app)
          .put(`/api/v1/areas/${origen}/estado`)
          .set(CSRF)
          .set('If-Match', '"1"'),
      ).send({ estado: 'DESACTIVADA' }),
    ]);
    // Exactamente una de las dos se impone.
    expect([
      [201, 409],
      [409, 200],
    ]).toContainEqual([devolucion.status, desactivacion.status]);
    if (devolucion.status === 409) expect(devolucion.body.codigo).toBe('AREA_INACTIVA');
    if (desactivacion.status === 409) expect(desactivacion.body.codigo).toBe('AREA_EN_USO');
    const [fila] = await e.filas(
      `SELECT a.estado,
              (SELECT count(*)::int FROM derivacion.derivacion d
                WHERE d.area_destino_id = a.id AND d.estado = 'PENDIENTE_RECEPCION') AS pendientes
         FROM administracion.area a WHERE a.id = $1`,
      [origen],
    );
    expect(fila!.estado === 'DESACTIVADA' && (fila!.pendientes as number) > 0).toBe(false);
  }
});
