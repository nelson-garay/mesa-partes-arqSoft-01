// T014 — La lectura de conteos con la base real (007, ADR-018; FR-012, FR-014; SC-001): siembra las 8
// combinaciones de hechos con INSERT directos y comprueba que cada expediente se cuenta una sola vez
// aunque tenga varias derivaciones, que un periodo sin datos da cero filas y que la suma es el total.
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import { conteosDesdeFilas } from '../../../src/modules/reportes/domain/reporte.js';
import { PostgresLecturaDeConteos } from '../../../src/modules/reportes/infrastructure/postgres-lectura-de-conteos.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { COMBINACIONES, sembrarCombinacion, sembrarExpediente } from './soporte.js';

let base: BaseDePruebas;
let lectura: PostgresLecturaDeConteos;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  // La aplicación lee con su propio rol (`app_mesa_partes`), sin ningún permiso nuevo (ADR-019).
  lectura = new PostgresLecturaDeConteos(base.app);
});
afterAll(async () => {
  await base?.cerrar();
});

const GLOBAL = { tipo: 'GLOBAL' } as const;

describe('las 8 combinaciones de hechos', () => {
  // Un año propio por prueba: la base se comparte entre las pruebas del archivo.
  const ANIO = '2031';
  const INGRESO = '2031-06-15T10:00:00-05:00';

  beforeAll(async () => {
    // La combinación k se siembra k+1 veces (1, 2, …, 8) para distinguir cada fila en el resultado.
    for (const [k, c] of COMBINACIONES.entries()) {
      for (let i = 0; i <= k; i += 1) await sembrarCombinacion(base.superusuario, INGRESO, c);
    }
  });

  test('devuelve una fila por combinación con su cantidad exacta (≤ 8 filas)', async () => {
    const filas = await lectura.contarPorHechos(crearPeriodo('ANIO', ANIO), GLOBAL);
    expect(filas).toHaveLength(8);
    for (const [k, c] of COMBINACIONES.entries()) {
      const fila = filas.find(
        (f) =>
          f.archivado === c.archivado &&
          f.conRespuesta === c.conRespuesta &&
          f.conDerivacion === c.conDerivacion,
      );
      expect(fila?.cantidad).toBe(k + 1);
    }
  });

  test('la cantidad es un número (no una cadena) y la fila no trae ningún dato de un expediente', async () => {
    const filas = await lectura.contarPorHechos(crearPeriodo('ANIO', ANIO), GLOBAL);
    for (const f of filas) {
      expect(typeof f.cantidad).toBe('number');
      expect(Object.keys(f).sort()).toEqual([
        'archivado',
        'cantidad',
        'conDerivacion',
        'conRespuesta',
      ]);
    }
  });

  test('los conteos por estado y la suma son el total (SC-001)', async () => {
    const c = conteosDesdeFilas(await lectura.contarPorHechos(crearPeriodo('ANIO', ANIO), GLOBAL));
    // RECIBIDO: 1 · EN_TRAMITE: 2 · RESPONDIDO: 3 + 4 · ARCHIVADO: 5 + 6 + 7 + 8
    expect(c.porEstado).toEqual({ RECIBIDO: 1, EN_TRAMITE: 2, RESPONDIDO: 7, ARCHIVADO: 26 });
    expect(c.total).toBe(36);
    expect(c.pendientes).toBe(3);
  });

  test('el mismo resultado por día, por mes y por año del ingreso', async () => {
    for (const periodo of [
      crearPeriodo('DIA', '2031-06-15'),
      crearPeriodo('MES', '2031-06'),
      crearPeriodo('ANIO', ANIO),
    ]) {
      expect(conteosDesdeFilas(await lectura.contarPorHechos(periodo, GLOBAL)).total).toBe(36);
    }
  });
});

describe('cada expediente cuenta una sola vez (FR-012)', () => {
  test('varias derivaciones (de áreas distintas, archivadas o no) no multiplican el conteo', async () => {
    await sembrarExpediente(base.superusuario, {
      recibidoEn: '2032-03-10T09:00:00-05:00',
      conRespuesta: true,
      derivaciones: [{}, {}, { archivada: false }, {}], // cuatro derivaciones, un expediente
    });
    const filas = await lectura.contarPorHechos(crearPeriodo('DIA', '2032-03-10'), GLOBAL);
    expect(filas).toEqual([
      { archivado: false, conRespuesta: true, conDerivacion: true, cantidad: 1 },
    ]);
  });

  test('varias respuestas tampoco lo multiplican', async () => {
    const { id, codigo } = await sembrarExpediente(base.superusuario, {
      recibidoEn: '2032-04-10T09:00:00-05:00',
      derivaciones: [{}],
    });
    for (let i = 0; i < 3; i += 1) {
      await base.superusuario.query(
        `INSERT INTO respuestas.respuesta
           (expediente_id, expediente_codigo, area_id, area_nombre, responsable_id, responsable_rol,
            texto, clave_idempotencia)
         VALUES ($1, $2, gen_random_uuid(), 'Área', gen_random_uuid(), 'USUARIO_AREA', 'x',
                 gen_random_uuid())`,
        [id, codigo],
      );
    }
    const c = conteosDesdeFilas(
      await lectura.contarPorHechos(crearPeriodo('DIA', '2032-04-10'), GLOBAL),
    );
    expect(c.total).toBe(1);
    expect(c.porEstado.RESPONDIDO).toBe(1);
  });
});

describe('periodo sin datos (FR-014)', () => {
  test('devuelve cero filas y los conteos quedan en cero, sin error', async () => {
    const filas = await lectura.contarPorHechos(crearPeriodo('DIA', '2090-01-01'), GLOBAL);
    expect(filas).toEqual([]);
    const c = conteosDesdeFilas(filas);
    expect(c.total).toBe(0);
    expect(c.porEstado).toEqual({ RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 });
  });

  test('un periodo futuro dentro del rango válido también da ceros', async () => {
    const filas = await lectura.contarPorHechos(crearPeriodo('ANIO', '2100'), GLOBAL);
    expect(filas).toEqual([]);
  });
});

describe('la lectura no devuelve datos de otros periodos', () => {
  test('un día vecino no cuenta lo del día de al lado', async () => {
    await sembrarExpediente(base.superusuario, { recibidoEn: '2033-07-10T12:00:00-05:00' });
    expect(
      conteosDesdeFilas(await lectura.contarPorHechos(crearPeriodo('DIA', '2033-07-09'), GLOBAL))
        .total,
    ).toBe(0);
    expect(
      conteosDesdeFilas(await lectura.contarPorHechos(crearPeriodo('DIA', '2033-07-10'), GLOBAL))
        .total,
    ).toBe(1);
    expect(
      conteosDesdeFilas(await lectura.contarPorHechos(crearPeriodo('DIA', '2033-07-11'), GLOBAL))
        .total,
    ).toBe(0);
  });
});
