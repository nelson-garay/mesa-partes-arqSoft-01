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

// T081 — 005 (FR-025): un expediente archivado conserva exactamente el mismo acceso (sus derivaciones
// siguen vigentes) y solo agrega `archivado`; no cuenta como acción pendiente. Se amplía sin tocar
// los casos de 003 de arriba.
describe('un expediente archivado (005, FR-025)', () => {
  const archivarPorSql = (expedienteId: string) =>
    base.app.query(
      'UPDATE derivacion.derivacion SET archivada_en = now() WHERE expediente_id = $1',
      [expedienteId],
    );

  test.each([
    ['RECIBIDA', 'ATENCION', 1],
    ['RECIBIDA', 'CONOCIMIENTO', 0],
    ['PENDIENTE_RECEPCION', 'ATENCION', 1],
  ] as const)(
    '%s de %s: mismos datos, documentos, voucher y motivo; agrega archivado',
    async (...caso) => {
      const [estado, finalidad, pendientesAntes] = caso;
      const { expedienteId, areaId } = await escenario(estado, finalidad);
      const consulta = crearConsultaAcceso(base.app);
      const antes = await consulta.accesoDeArea(expedienteId, areaId);
      expect(antes).not.toHaveProperty('archivado');
      expect(await consulta.contarPendientesDeAccion(areaId)).toBe(pendientesAntes);

      await archivarPorSql(expedienteId);
      expect(await consulta.accesoDeArea(expedienteId, areaId)).toEqual({
        ...antes,
        archivado: true,
      });
      expect(await consulta.tieneDerivacionVigente(expedienteId, areaId)).toBe(true);
      // No hay nada que hacer sobre un archivado: no cuenta ni bloquea desactivar el área.
      expect(await consulta.contarPendientesDeAccion(areaId)).toBe(0);
    },
  );

  test('solo se descuentan los archivados: el resto de los pendientes del área sigue contando', async () => {
    const areaId = randomUUID();
    const archivado = randomUUID();
    await derivacionEn(base.app, 'RECIBIDA', { expediente_id: archivado, area_destino_id: areaId });
    await derivacionEn(base.app, 'RECIBIDA', { area_destino_id: areaId });
    await derivacionEn(base.app, 'PENDIENTE_RECEPCION', { area_destino_id: areaId });
    const consulta = crearConsultaAcceso(base.app);
    expect(await consulta.contarPendientesDeAccion(areaId)).toBe(3);
    await archivarPorSql(archivado);
    expect(await consulta.contarPendientesDeAccion(areaId)).toBe(2);
  });
});
