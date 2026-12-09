// T041 — Concurrencia real contra Postgres (research D2 y D16): dos operadores derivan el mismo
// ingreso, y desactivar un área compite con derivar hacia ella.
// T092 — Dos confirmaciones de la misma derivación a la vez.
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import {
  confirmarRecepcion,
  conSesion,
  crearArea,
  derivar,
  sesionDe,
} from '../soporte/personal.js';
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
