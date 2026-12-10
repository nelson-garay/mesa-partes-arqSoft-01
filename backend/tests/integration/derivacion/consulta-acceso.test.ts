// T012 — crearConsultaAcceso contra PostgreSQL (ADR-015, research D5 y D16).
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import { crearConsultaAcceso } from '../../../src/modules/derivacion/index.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { derivacionEn, type EstadoDePrueba } from '../soporte/derivaciones.js';

let base: BaseDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});

afterAll(async () => {
  await base?.cerrar();
});

async function escenario(estado: EstadoDePrueba, finalidad: 'ATENCION' | 'CONOCIMIENTO') {
  const expedienteId = randomUUID();
  const areaId = randomUUID();
  await derivacionEn(base.app, estado, {
    expediente_id: expedienteId,
    area_destino_id: areaId,
    finalidad,
  });
  return { expedienteId, areaId };
}

test.each([
  ['PENDIENTE_RECEPCION', 'ATENCION', true, true, 1],
  ['PENDIENTE_RECEPCION', 'CONOCIMIENTO', true, false, 1],
  ['RECIBIDA', 'ATENCION', true, true, 1],
  // Da acceso, pero no requiere acción: no bloquea la desactivación del área (D16, [PENDIENTE]).
  ['RECIBIDA', 'CONOCIMIENTO', true, false, 0],
  ['DEVUELTA', 'ATENCION', false, false, 0],
  ['DERIVADA', 'ATENCION', false, false, 0],
] as const)('%s de %s: acceso %s, voucher %s, pendientes %i', async (...caso) => {
  const [estado, finalidad, vigente, voucher, pendientes] = caso;
  const { expedienteId, areaId } = await escenario(estado, finalidad);
  const consulta = crearConsultaAcceso(base.app);
  expect(await consulta.tieneDerivacionVigente(expedienteId, areaId)).toBe(vigente);
  expect(await consulta.accesoDeArea(expedienteId, areaId)).toEqual({
    datos: vigente,
    documentos: vigente,
    voucher,
    motivo: vigente ? 'DERIVACION_VIGENTE' : 'SIN_DERIVACION_VIGENTE',
  });
  expect(await consulta.contarPendientesDeAccion(areaId)).toBe(pendientes);
});

test('sin derivación no hay acceso ni pendientes', async () => {
  const consulta = crearConsultaAcceso(base.app);
  expect(await consulta.tieneDerivacionVigente(randomUUID(), randomUUID())).toBe(false);
  expect(await consulta.contarPendientesDeAccion(randomUUID())).toBe(0);
});

test('usa la transacción abierta: ve lo que todavía no se confirmó', async () => {
  const uow = new UnidadDeTrabajoPg(base.app, pino({ level: 'silent' }));
  const consulta = crearConsultaAcceso(base.app);
  const areaId = randomUUID();
  await uow
    .ejecutar(async () => {
      const { clienteActual } = await import('../../../src/shared/db/pool.js');
      await derivacionEn(clienteActual(base.app) as typeof base.app, 'PENDIENTE_RECEPCION', {
        area_destino_id: areaId,
      });
      expect(await consulta.contarPendientesDeAccion(areaId)).toBe(1);
      throw new Error('revertir');
    })
    .catch((error: Error) => {
      if (error.message !== 'revertir') throw error;
    });
  expect(await consulta.contarPendientesDeAccion(areaId)).toBe(0);
});
