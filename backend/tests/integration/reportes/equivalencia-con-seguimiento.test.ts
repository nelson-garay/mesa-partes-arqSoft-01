// T017 — OBLIGATORIA (aprobación A, ADR-018; SC-002): el estado que ve el ciudadano en
// `POST /publico/seguimiento` es el mismo en que `GET /reportes/expedientes` cuenta ese expediente.
// SIN ningún INSERT directo: los expedientes se crean con los casos de uso reales por la API,
// reutilizando el escenario de la 005 (`iniciarEscenarioConsulta`: ingreso con código y clave reales,
// derivar y recibir, responder con documento, consultar con un origen nuevo por llamada). Una sola
// consulta pública por expediente: el contador por código no se acerca a su límite.
// El escenario crea sus propios expedientes y NO comparte base con la prueba T014.
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import { archivar, conSesion } from '../soporte/personal.js';
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
  type IngresoConClave,
} from '../consulta/soporte.js';

const ESTADOS = ['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO'] as const;
type Estado = (typeof ESTADOS)[number];
type Conteo = Record<Estado, number>;

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

/** El año de Lima de hoy: todos los expedientes del escenario se ingresan ahora. */
const anioDeLima = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(
    new Date(),
  );

/** El reporte del Operador para el año en curso. */
const reporte = () =>
  conSesion(
    e.operador,
    request(e.sistema.app)
      .get('/api/v1/reportes/expedientes')
      .set(CSRF)
      .query({ periodo: 'ANIO', valor: anioDeLima() }),
  );

async function conteo(): Promise<{ total: number; porEstado: Conteo; pendientes: number }> {
  const res = await reporte();
  expect(res.status).toBe(200);
  const { total, porEstado, pendientes } = res.body as {
    total: number;
    porEstado: Conteo;
    pendientes: number;
  };
  // SC-001 en cada respuesta: la suma de los cuatro estados es el total.
  expect(ESTADOS.reduce((suma, s) => suma + porEstado[s], 0)).toBe(total);
  expect(pendientes).toBe(porEstado.RECIBIDO + porEstado.EN_TRAMITE);
  return { total, porEstado, pendientes };
}

/** Lo que ve el ciudadano: una sola consulta pública, desde un origen nuevo. */
async function estadoQueVeElCiudadano(ing: IngresoConClave): Promise<Estado> {
  const res = await e.consultar({ codigo: ing.codigo, clave: ing.clave });
  expect(res.status).toBe(200);
  return res.body.estado as Estado;
}

/**
 * Crea un expediente con el escenario dado y comprueba, expediente por expediente, que el reporte lo
 * cuenta en el estado exacto que ve el ciudadano: ese estado sube en 1, el total sube en 1 y los
 * otros tres no cambian.
 */
async function comprobar(
  esperado: Estado,
  crear: () => Promise<IngresoConClave>,
): Promise<IngresoConClave> {
  const antes = await conteo();
  const ingreso = await crear();
  const visto = await estadoQueVeElCiudadano(ingreso);
  expect(visto).toBe(esperado); // lo que dice la consulta pública para este escenario
  const despues = await conteo();
  expect(despues.total).toBe(antes.total + 1);
  for (const estado of ESTADOS) {
    expect(despues.porEstado[estado] - antes.porEstado[estado]).toBe(estado === visto ? 1 : 0);
  }
  return ingreso;
}

describe('el reporte cuenta cada expediente en el estado que ve el ciudadano', () => {
  const vistos: Estado[] = [];

  test('base: sin expedientes, todo en cero', async () => {
    const c = await conteo();
    expect(c.total).toBe(0);
    expect(c.porEstado).toEqual({ RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 });
  });

  test('E1 recibido: ingreso sin derivar → RECIBIDO', async () => {
    await comprobar('RECIBIDO', () => e.ingreso());
    vistos.push('RECIBIDO');
  });

  test('E2 en trámite: derivado al área y recibido → EN_TRAMITE', async () => {
    await comprobar('EN_TRAMITE', async () => {
      const ing = await e.ingreso();
      await e.derivarYRecibir(ing.id);
      return ing;
    });
    vistos.push('EN_TRAMITE');
  });

  test('E3 respondido: el área responde con documento → RESPONDIDO', async () => {
    await comprobar('RESPONDIDO', async () => {
      const ing = await e.ingreso();
      await e.derivarYRecibir(ing.id);
      await e.responderConDocumento(ing.id);
      return ing;
    });
    vistos.push('RESPONDIDO');
  });

  test('E4 respondido y luego archivado → ARCHIVADO en el reporte y en la consulta (SC-002)', async () => {
    await comprobar('ARCHIVADO', async () => {
      const ing = await e.ingreso();
      await e.derivarYRecibir(ing.id);
      await e.responderConDocumento(ing.id);
      expect((await archivar(e.secretaria, ing.id)).status).toBe(201);
      return ing;
    });
    vistos.push('ARCHIVADO');
  });

  test('E6 archivado sin derivación: Mesa de Partes lo archiva sin derivar → ARCHIVADO', async () => {
    await comprobar('ARCHIVADO', async () => {
      const ing = await e.ingreso();
      expect((await archivar(e.operador, ing.id, 'Oficio informativo.')).status).toBe(201);
      return ing;
    });
    vistos.push('ARCHIVADO');
  });

  test('al final, el reporte global coincide con lo que vio el ciudadano, estado por estado', async () => {
    const esperado: Conteo = { RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 };
    for (const v of vistos) esperado[v] += 1;
    expect(vistos).toHaveLength(5);

    const c = await conteo();
    expect(c.porEstado).toEqual(esperado); // { RECIBIDO: 1, EN_TRAMITE: 1, RESPONDIDO: 1, ARCHIVADO: 2 }
    expect(c.total).toBe(5);
    expect(c.pendientes).toBe(2);
  });

  test('un expediente respondido y luego archivado NO cuenta como Respondido', async () => {
    const c = await conteo();
    expect(c.porEstado.RESPONDIDO).toBe(1); // solo E3
    expect(c.porEstado.ARCHIVADO).toBe(2); // E4 y E6
  });
});
