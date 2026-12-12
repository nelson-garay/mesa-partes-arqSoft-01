// T091A — La compuerta por expediente lee el valor REAL de `archivado` (005, ADR-011, ADR-015): la
// marca `archivada_en` de las derivaciones, leída dentro del bloqueo, tras la migración 012. Antes era
// un `false` fijo. De extremo a extremo: responder sobre un archivado es 409; sin competencia, 403.
import { randomUUID } from 'node:crypto';
import { crearCompuertaExpediente } from '../../../src/modules/derivacion/index.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { pino } from 'pino';
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import { archivar, crearArea, responder, sesionDe } from '../soporte/personal.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const compuerta = () => crearCompuertaExpediente(e.base.app);

describe('crearCompuertaExpediente con la migración 012', () => {
  test('consultar: archivado=false sin archivar y true con el expediente archivado', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const antes = await compuerta().consultar(ingreso.id, e.destino);
    expect(antes).toMatchObject({ atencionVigente: true, archivado: false });

    expect((await archivar(e.secretaria, ingreso.id)).status).toBe(201);
    expect(await compuerta().consultar(ingreso.id, e.destino)).toMatchObject({
      atencionVigente: true,
      archivado: true,
    });
  });

  test('adquirir (bajo el bloqueo) entrega el mismo valor real', async () => {
    const uow = new UnidadDeTrabajoPg(e.base.app, pino({ level: 'silent' }));
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    expect(await uow.ejecutar(() => compuerta().adquirir(ingreso.id, e.destino))).toMatchObject({
      archivado: false,
    });
    await archivar(e.secretaria, ingreso.id);
    expect(await uow.ejecutar(() => compuerta().adquirir(ingreso.id, e.destino))).toMatchObject({
      archivado: true,
    });
  });

  test('un expediente sin derivaciones o ajeno no está archivado', async () => {
    expect(await compuerta().consultar(randomUUID(), e.destino)).toMatchObject({
      archivado: false,
    });
  });

  test('la marca se lee dentro de la transacción: ve lo que todavía no se confirmó', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const uow = new UnidadDeTrabajoPg(e.base.app, pino({ level: 'silent' }));
    const { clienteActual } = await import('../../../src/shared/db/pool.js');
    const visto = await uow
      .ejecutar(async () => {
        await clienteActual(e.base.app).query(
          'UPDATE derivacion.derivacion SET archivada_en = now() WHERE expediente_id = $1',
          [ingreso.id],
        );
        const dentro = await compuerta().adquirir(ingreso.id, e.destino);
        throw Object.assign(new Error('revertir'), { dentro });
      })
      .catch((error: Error & { dentro?: { archivado: boolean } }) => {
        if (error.message !== 'revertir') throw error;
        return error.dentro!.archivado;
      });
    expect(visto).toBe(true);
    expect((await compuerta().consultar(ingreso.id, e.destino)).archivado).toBe(false);
  });
});

describe('RegistrarRespuestaUseCase de extremo a extremo', () => {
  test('sobre un archivado responde 409 EXPEDIENTE_ARCHIVADO y no crea la respuesta', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    await archivar(e.secretaria, ingreso.id);
    const res = await responder(e.secretaria, ingreso.id, { texto: 'Tarde.' });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    const { rows } = await e.base.superusuario.query(
      'SELECT 1 FROM respuestas.respuesta WHERE expediente_id = $1',
      [ingreso.id],
    );
    expect(rows).toHaveLength(0);
  });

  test('un área sin competencia sigue recibiendo 403, aunque esté archivado', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    await archivar(e.secretaria, ingreso.id);
    const ajena = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', await crearArea(e.base));
    expect((await responder(ajena, ingreso.id, { texto: 'No me corresponde.' })).status).toBe(403);
  });

  test('sin archivar, responder sigue funcionando', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    expect((await responder(e.secretaria, ingreso.id, { texto: 'Atendido.' })).status).toBe(201);
  });
});
