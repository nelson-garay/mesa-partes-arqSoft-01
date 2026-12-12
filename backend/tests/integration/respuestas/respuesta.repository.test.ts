// T015 — RespuestaRepository y CompuertaExpediente con PostgreSQL real (H1-E8, FR-004, FR-005,
// research D11): inmutabilidad, idempotencia, corrección del mismo expediente, el mismo bloqueo
// `derivacion:<id>` que 003, y que responder NO cambia ninguna derivación.
import { randomUUID } from 'node:crypto';
import { crearCompuertaExpediente } from '../../../src/modules/derivacion/index.js';
import { derivarDesde, devolver, responder, subirAdjuntoRespuesta } from '../soporte/personal.js';
import { codigoDeError } from '../soporte/base-de-datos.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenarioRespuestas, type EscenarioRespuestas } from './soporte.js';

let e: EscenarioRespuestas;

beforeAll(async () => {
  e = await iniciarEscenarioRespuestas();
});
afterAll(async () => {
  await e?.cerrar();
});

describe('registrar una respuesta', () => {
  test('201 y queda guardada con su área, su responsable y su documento', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const adjunto = await subirAdjuntoRespuesta(secretaria, await pdfValido(randomUUID()));
    expect(adjunto.status).toBe(201);
    const res = await responder(secretaria, expedienteId, { adjuntos: [adjunto.body.id] });
    expect(res.status).toBe(201);
    const [fila] = await e.filas('SELECT * FROM respuestas.respuesta WHERE id = $1', [res.body.id]);
    expect(fila).toMatchObject({
      expediente_id: expedienteId,
      responsable_id: secretaria.usuarioId,
      responsable_rol: 'USUARIO_AREA',
    });
    const docs = await e.filas(
      'SELECT ruta, id FROM respuestas.documento_respuesta WHERE respuesta_id = $1',
      [res.body.id],
    );
    expect(docs).toHaveLength(1);
    expect((docs[0]!.ruta as string).endsWith(docs[0]!.id as string)).toBe(true);
  });

  test('la misma Idempotency-Key devuelve la original (200) sin duplicar', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const clave = randomUUID();
    const a = await responder(secretaria, expedienteId, {}, clave);
    const b = await responder(secretaria, expedienteId, {}, clave);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body.id).toBe(a.body.id);
    const [cuenta] = await e.filas(
      'SELECT count(*)::int AS n FROM respuestas.respuesta WHERE expediente_id = $1',
      [expedienteId],
    );
    expect(cuenta!.n).toBe(1);
  });

  test('una corrección apunta a la anterior, que no cambia; la de otro expediente se rechaza', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const original = await responder(secretaria, expedienteId, { texto: 'Primera.' });
    const corr = await responder(secretaria, expedienteId, {
      texto: 'Corregida.',
      corrigeId: original.body.id,
    });
    expect(corr.status).toBe(201);
    expect(corr.body.corrigeId).toBe(original.body.id);
    const [fila] = await e.filas('SELECT texto FROM respuestas.respuesta WHERE id = $1', [
      original.body.id,
    ]);
    expect(fila!.texto).toBe('Primera.');

    const otro = await e.expedienteEnAtencion();
    const ajena = await responder(otro.secretaria, otro.expedienteId, {
      corrigeId: original.body.id,
    });
    expect(ajena.status).toBe(409);
    expect(ajena.body.codigo).toBe('CORRECCION_INVALIDA');
  });

  test('la base rechaza una corrección ajena aunque se salte la aplicación', async () => {
    const a = await e.expedienteEnAtencion();
    const b = await e.expedienteEnAtencion();
    const original = await responder(a.secretaria, a.expedienteId);
    const codigo = await codigoDeError(() =>
      e.base.app.query(
        `INSERT INTO respuestas.respuesta
           (expediente_id, expediente_codigo, area_id, area_nombre, responsable_id, responsable_rol,
            texto, corrige_id, clave_idempotencia)
         VALUES ($1, 'EXP-X', $2, 'Área', $3, 'USUARIO_AREA', 'x', $4, $5)`,
        [b.expedienteId, e.destino, b.secretaria.usuarioId, original.body.id, randomUUID()],
      ),
    );
    expect(codigo).toBe('P0001');
  });
});

describe('inmutabilidad', () => {
  test('UPDATE y DELETE de una respuesta se rechazan', async () => {
    const { expedienteId, secretaria } = await e.expedienteEnAtencion();
    const res = await responder(secretaria, expedienteId);
    expect(
      await codigoDeError(() =>
        e.base.app.query('UPDATE respuestas.respuesta SET texto = $2 WHERE id = $1', [
          res.body.id,
          'otro',
        ]),
      ),
    ).toMatch(/42501|P0001/);
    expect(
      await codigoDeError(() =>
        e.base.app.query('DELETE FROM respuestas.respuesta WHERE id = $1', [res.body.id]),
      ),
    ).toMatch(/42501|P0001/);
  });
});

describe('FR-005: responder no cambia las derivaciones', () => {
  const DERIVACIONES =
    'SELECT id, estado, recibida_en, cerrada_en FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY id';

  test('el estado de las derivaciones es el mismo y el área puede seguir derivando', async () => {
    const { expedienteId, derivacionId, secretaria } = await e.expedienteEnAtencion();
    const antes = await e.filas(DERIVACIONES, [expedienteId]);
    expect((await responder(secretaria, expedienteId)).status).toBe(201);
    expect(await e.filas(DERIVACIONES, [expedienteId])).toEqual(antes);

    const derivada = await derivarDesde(secretaria, expedienteId, derivacionId, {
      areaId: await e.areaNueva(),
    });
    expect(derivada.status).toBe(201);
  });

  test('el área puede devolver después de responder', async () => {
    const { expedienteId, derivacionId, secretaria } = await e.expedienteEnAtencion();
    await responder(secretaria, expedienteId);
    const res = await devolver(secretaria, derivacionId, 'Corresponde a otra oficina.');
    expect(res.status).toBe(201);
  });
});

describe('CompuertaExpediente', () => {
  test('falla fuera de una unidad de trabajo', async () => {
    const compuerta = crearCompuertaExpediente(e.base.app);
    await expect(compuerta.adquirir(randomUUID(), e.destino)).rejects.toThrow(/unidad de trabajo/);
  });

  test('toma el mismo bloqueo derivacion:<id> que 003: responder y derivar esperan al bloqueo', async () => {
    const { expedienteId, derivacionId, secretaria } = await e.expedienteEnAtencion();
    const nuevaArea = await e.areaNueva();
    const cliente = await e.base.superusuario.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('derivacion:' || $1::text, 0))`,
        [expedienteId],
      );
      const respondiendo = responder(secretaria, expedienteId);
      const derivando = derivarDesde(secretaria, expedienteId, derivacionId, { areaId: nuevaArea });
      const espera = await Promise.race([
        respondiendo.then(() => 'terminó'),
        new Promise((r) => setTimeout(() => r('esperando'), 1500)),
      ]);
      expect(espera).toBe('esperando');
      await cliente.query('COMMIT');
      const [r, d] = await Promise.all([respondiendo, derivando]);
      // Se serializan: ninguna falla por error de servidor.
      expect(r.status).toBeLessThan(500);
      expect(d.status).toBeLessThan(500);
    } finally {
      cliente.release();
    }
  });
});
