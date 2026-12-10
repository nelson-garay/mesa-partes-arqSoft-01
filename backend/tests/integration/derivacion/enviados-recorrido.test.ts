// T112 — Enviados y recorrido contra Postgres (003, historia 3; H3-E8, FR-026, FR-027, FR-031).
import {
  confirmarRecepcion,
  crearArea,
  derivar,
  derivarDesde,
  enviadosArea,
  recorridoExpediente,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let areaSecretaria: string;
let areaDireccion: string;
let areaUnidad: string;
let secretaria: SesionDePersonal;
let direccion: SesionDePersonal;
let unidad: SesionDePersonal;

beforeAll(async () => {
  e = await iniciarEscenario();
  areaSecretaria = await crearArea(e.base, 'Oficina Académica de prueba US3 enviados');
  areaDireccion = await crearArea(e.base, 'Oficina Directiva de prueba US3 enviados');
  areaUnidad = await crearArea(e.base, 'Oficina Logística de prueba US3 enviados');
  secretaria = await e.personalDe(areaSecretaria);
  direccion = await e.personalDe(areaDireccion, 'DIRECCION_GENERAL');
  unidad = await e.personalDe(areaUnidad);
});
afterAll(async () => {
  await e?.cerrar();
});

/** Mesa de Partes → Secretaría (recibida) → Dirección (pendiente). */
async function recorrido() {
  const ingreso = await e.ingresoRegistrado();
  const { derivacionId } = await e.derivarA(ingreso.id, areaSecretaria);
  expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);
  const res = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaDireccion,
    indicaciones: 'Para su aprobación.',
  });
  expect(res.status).toBe(201);
  return { ingreso, primera: derivacionId, segunda: res.body.derivaciones[0].id as string };
}

test('H3-E8: enviados muestra el estado actual, con quién y cuándo, sin datos del administrado', async () => {
  const { ingreso, segunda } = await recorrido();

  let enviados = await enviadosArea(secretaria, { codigo: ingreso.codigo });
  expect(enviados.status).toBe(200);
  expect(enviados.body.total).toBe(1);
  expect(enviados.body.elementos[0]).toMatchObject({
    id: segunda,
    expedienteCodigo: ingreso.codigo,
    areaDestino: { id: areaDireccion },
    estado: 'PENDIENTE_RECEPCION',
    recibida: null,
    finalidad: 'ATENCION',
    esDevolucion: false,
    tipoTramite: expect.any(String),
  });
  expect(JSON.stringify(enviados.body)).not.toMatch(/Luis|Huamán|administrado/);
  expect(enviados.body.elementos[0].documento).toBeNull();

  expect((await confirmarRecepcion(direccion, segunda)).status).toBe(200);
  enviados = await enviadosArea(secretaria, { codigo: ingreso.codigo });
  expect(enviados.body.elementos[0]).toMatchObject({
    estado: 'RECIBIDA',
    recibida: { por: direccion.nombreUsuario, en: expect.any(String) },
  });
  // Lo que derivó Mesa de Partes no figura en los enviados de Secretaría.
  expect((await enviadosArea(secretaria, { codigo: ingreso.codigo })).body.total).toBe(1);
  const delOperador = await enviadosArea(e.operador, { codigo: ingreso.codigo });
  expect(delOperador.body.elementos[0]).toMatchObject({ estado: 'DERIVADA' });
  // Un área que no derivó nada no ve nada.
  expect((await enviadosArea(unidad, { codigo: ingreso.codigo })).body).toEqual({
    elementos: [],
    total: 0,
  });
});

test('enviados va de la más reciente a la más antigua y filtra por estado y fecha', async () => {
  const a = await recorrido();
  const b = await recorrido();
  const todos = await enviadosArea(secretaria, { tamanoPagina: 50 });
  const ids = todos.body.elementos.map((d: { id: string }) => d.id);
  expect(ids.indexOf(b.segunda)).toBeLessThan(ids.indexOf(a.segunda));

  const recibidas = await enviadosArea(secretaria, { estado: 'RECIBIDA' });
  expect(recibidas.body.elementos.every((d: { estado: string }) => d.estado === 'RECIBIDA')).toBe(
    true,
  );
  // El backend interpreta `desde` y `hasta` como días de America/Lima (`LIMA` en
  // `postgres-derivacion.repository.ts`). Con UTC, pasadas las 19:00 de Lima "hoy" ya sería mañana.
  // El formato `en-CA` da AAAA-MM-DD.
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  expect((await enviadosArea(secretaria, { desde: hoy, hasta: hoy })).body.total).toBeGreaterThan(
    0,
  );
  expect((await enviadosArea(secretaria, { hasta: '2000-01-01' })).body.total).toBe(0);
  const pagina = await enviadosArea(secretaria, { tamanoPagina: 1, pagina: 2 });
  expect(pagina.body.elementos).toHaveLength(1);
  expect(pagina.body.total).toBe(todos.body.total);
});

test('FR-027: Mesa de Partes y las áreas vigentes ven el recorrido completo, con cada actor', async () => {
  const { ingreso, primera, segunda } = await recorrido();
  for (const quien of [e.operador, direccion]) {
    const res = await recorridoExpediente(quien, ingreso.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ codigo: ingreso.codigo, completo: true });
    expect(res.body.derivaciones.map((d: { id: string }) => d.id)).toEqual([primera, segunda]);
    expect(res.body.derivaciones[0]).toMatchObject({
      areaOrigen: { id: expect.any(String) },
      areaDestino: { id: areaSecretaria },
      responsable: { nombreUsuario: e.operador.nombreUsuario, rol: 'OPERADOR_MESA_PARTES' },
      estado: 'DERIVADA',
      recibida: { por: secretaria.nombreUsuario },
      cerrada: { por: secretaria.nombreUsuario, porDerivacionId: segunda },
    });
    expect(res.body.derivaciones[1]).toMatchObject({
      derivaDesdeId: primera,
      indicaciones: 'Para su aprobación.',
    });
  }
});

test('FR-026: un área sin derivación vigente recibe solo su actuación (recorrido parcial)', async () => {
  const { ingreso, primera, segunda } = await recorrido();
  const propia = await recorridoExpediente(secretaria, ingreso.id);
  expect(propia.status).toBe(200);
  expect(propia.body.completo).toBe(false);
  expect(propia.body.derivaciones.map((d: { id: string }) => d.id)).toEqual([primera, segunda]);
  expect(propia.body.derivaciones.every((d: { documento: unknown }) => d.documento === null)).toBe(
    true,
  );

  // Una tercera área solo ve las derivaciones en las que fue origen o destino.
  const tercera = await derivar(e.operador, await e.ingreso(), { areaId: areaUnidad });
  expect(tercera.status).toBe(201);
  const ajena = await recorridoExpediente(unidad, ingreso.id);
  expect(ajena.status).toBe(200);
  expect(ajena.body).toMatchObject({ completo: false, derivaciones: [] });
});

test('el recorrido de un expediente inexistente es 404 y no pide datos del administrado', async () => {
  const res = await recorridoExpediente(e.operador, '0192f0c0-0000-7000-8000-00000000ffff');
  expect(res.status).toBe(404);
});
