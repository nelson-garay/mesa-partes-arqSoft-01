// T025 — OBLIGATORIA (007, ADR-021, ADR-020; FR-008 a FR-012, SC-003): el alcance por rol con la base
// real y la API. Expedientes sembrados con derivaciones origen/destino en las áreas A, B, C y D, con una
// derivación archivada y otra no (las DOS ramas de `archivada_en`), uno sin derivación y uno con varias
// derivaciones a la misma área. Un Usuario de área o Dirección NUNCA cuenta expedientes ajenos, aunque
// manipule `areaId`; lo sin derivación solo lo cuentan el Operador y el Administrador.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { conSesion, crearArea, sesionDe, type SesionDePersonal } from '../soporte/personal.js';
import { sembrarExpediente } from './soporte.js';

type Entorno = Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
type Conteo = { RECIBIDO: number; EN_TRAMITE: number; RESPONDIDO: number; ARCHIVADO: number };

let base: BaseDePruebas;
let entorno: Entorno;
let A: string, B: string, C: string, D: string;
let operador: SesionDePersonal;
let usuarioA: SesionDePersonal;
let usuarioB: SesionDePersonal;
let direccionD: SesionDePersonal;
let admin: SesionDePersonal;

const MAYO = '2036-05-15T12:00:00-05:00';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  [A, B, C, D] = [
    await crearArea(base, 'Área A de reportes'),
    await crearArea(base, 'Área B de reportes'),
    await crearArea(base, 'Área C de reportes'),
    await crearArea(base, 'Dirección D de reportes'),
  ] as [string, string, string, string];
  operador = await sesionDe(base, entorno.app);
  usuarioA = await sesionDe(base, entorno.app, 'USUARIO_AREA', A);
  usuarioB = await sesionDe(base, entorno.app, 'USUARIO_AREA', B);
  direccionD = await sesionDe(base, entorno.app, 'DIRECCION_GENERAL', D);
  admin = await sesionDe(base, entorno.app, 'ADMINISTRADOR_SISTEMA');

  const mesa = randomUUID(); // el área que deriva: Mesa de Partes (sin FK entre esquemas)
  const s = base.superusuario;
  // 1. Sin derivación alguna: RECIBIDO. De ningún área.
  await sembrarExpediente(s, { recibidoEn: MAYO });
  // 2. Destino A, sin archivar: EN_TRAMITE.
  await sembrarExpediente(s, { recibidoEn: MAYO, derivaciones: [{ origen: mesa, destino: A }] });
  // 3. Destino A, archivada (marca + archivo): ARCHIVADO. NO es la regla de la vista Archivados.
  await sembrarExpediente(s, {
    recibidoEn: MAYO,
    archivado: true,
    derivaciones: [{ origen: mesa, destino: A, archivada: true }],
  });
  // 4. Origen A, destino B, sin archivar: EN_TRAMITE (rama `archivada_en IS NULL` del origen).
  await sembrarExpediente(s, { recibidoEn: MAYO, derivaciones: [{ origen: A, destino: B }] });
  // 5. Origen A, destino C, archivada: ARCHIVADO (rama `archivada_en IS NOT NULL` del origen).
  await sembrarExpediente(s, {
    recibidoEn: MAYO,
    archivado: true,
    derivaciones: [{ origen: A, destino: C, archivada: true }],
  });
  // 6. Varias derivaciones al mismo área (origen y destino), con respuesta: RESPONDIDO, una sola vez.
  await sembrarExpediente(s, {
    recibidoEn: MAYO,
    conRespuesta: true,
    derivaciones: [
      { origen: mesa, destino: A },
      { origen: B, destino: A },
      { origen: A, destino: C },
      { origen: A, destino: B },
    ],
  });
  // 7, 8, 9. Solo de B, solo de C, solo de D.
  await sembrarExpediente(s, { recibidoEn: MAYO, derivaciones: [{ origen: mesa, destino: B }] });
  await sembrarExpediente(s, { recibidoEn: MAYO, derivaciones: [{ origen: mesa, destino: C }] });
  await sembrarExpediente(s, { recibidoEn: MAYO, derivaciones: [{ origen: mesa, destino: D }] });
  // Fuera del periodo (junio) y de A: nunca debe entrar en mayo.
  await sembrarExpediente(s, {
    recibidoEn: '2036-06-01T00:00:00-05:00',
    derivaciones: [{ origen: mesa, destino: A }],
  });
});
afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const reporte = (s: SesionDePersonal, consulta: Record<string, string>) =>
  conSesion(s, request(s.app).get('/api/v1/reportes/expedientes').query(consulta));

const MES = { periodo: 'MES', valor: '2036-05' };
const conteo = (r: Conteo): Conteo => r;

describe('Operador', () => {
  test('ve todo el sistema en el periodo', async () => {
    const res = await reporte(operador, MES);
    expect(res.status).toBe(200);
    expect(res.body.alcance).toEqual({ tipo: 'GLOBAL' });
    expect(res.body.total).toBe(9);
    expect(res.body.porEstado).toEqual(
      conteo({ RECIBIDO: 1, EN_TRAMITE: 5, RESPONDIDO: 1, ARCHIVADO: 2 }),
    );
    expect(res.body.pendientes).toBe(6);
  });

  test('con `areaId` ve los expedientes de esa área, destino u origen, archivados o no', async () => {
    const a = await reporte(operador, { ...MES, areaId: A });
    expect(a.status).toBe(200);
    expect(a.body.alcance).toMatchObject({
      tipo: 'AREA',
      areaId: A,
      areaNombre: 'Área A de reportes',
    });
    expect(a.body.filtros.areaId).toBe(A);
    // 2, 3, 4, 5 y 6 (el 6 una sola vez aunque tenga cuatro derivaciones).
    expect(a.body.total).toBe(5);
    expect(a.body.porEstado).toEqual(
      conteo({ RECIBIDO: 0, EN_TRAMITE: 2, RESPONDIDO: 1, ARCHIVADO: 2 }),
    );

    const b = await reporte(operador, { ...MES, areaId: B });
    expect(b.body.total).toBe(3); // 4 (destino), 6 (origen y destino), 7
    const c = await reporte(operador, { ...MES, areaId: C });
    expect(c.body.total).toBe(3); // 5 (destino archivada), 6 (destino), 8
    const d = await reporte(operador, { ...MES, areaId: D });
    expect(d.body.total).toBe(1);
  });

  test('con `areaId` no cuenta lo que no tiene derivación (el 1) ni lo de otro periodo', async () => {
    const a = await reporte(operador, { ...MES, areaId: A });
    expect(a.body.porEstado.RECIBIDO).toBe(0);
    const junio = await reporte(operador, { periodo: 'MES', valor: '2036-06', areaId: A });
    expect(junio.body.total).toBe(1);
  });

  test('la suma de los cuatro estados es el total en toda respuesta (SC-001)', async () => {
    for (const consulta of [MES, { ...MES, areaId: A }, { ...MES, areaId: C }]) {
      const { body } = await reporte(operador, consulta);
      const { RECIBIDO, EN_TRAMITE, RESPONDIDO, ARCHIVADO } = body.porEstado as Conteo;
      expect(RECIBIDO + EN_TRAMITE + RESPONDIDO + ARCHIVADO).toBe(body.total);
    }
  });

  test('`areaId` inexistente → 404 AREA_NO_ENCONTRADA', async () => {
    const res = await reporte(operador, { ...MES, areaId: randomUUID() });
    expect(res.status).toBe(404);
    expect(res.body.codigo).toBe('AREA_NO_ENCONTRADA');
    expect(res.headers['content-type']).toMatch(/problem\+json/);
  });

  test('un área desactivada se acepta y devuelve sus conteos', async () => {
    const desactivada = await crearArea(base, 'Área desactivada de reportes');
    await sembrarExpediente(base.superusuario, {
      recibidoEn: '2037-02-10T10:00:00-05:00',
      derivaciones: [{ origen: randomUUID(), destino: desactivada }],
    });
    await base.superusuario.query(
      "UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1",
      [desactivada],
    );
    const res = await reporte(operador, { periodo: 'ANIO', valor: '2037', areaId: desactivada });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.alcance.areaNombre).toBe('Área desactivada de reportes');
  });
});

describe('Usuario de área y Dirección General: nunca cuentan expedientes ajenos (SC-003)', () => {
  test('el Usuario de área A cuenta solo los de A', async () => {
    const res = await reporte(usuarioA, MES);
    expect(res.status).toBe(200);
    expect(res.body.alcance).toMatchObject({ tipo: 'AREA', areaId: A });
    expect(res.body.total).toBe(5);
    expect(res.body.porEstado).toEqual(
      conteo({ RECIBIDO: 0, EN_TRAMITE: 2, RESPONDIDO: 1, ARCHIVADO: 2 }),
    );
  });

  test('el Usuario de área B cuenta solo los de B', async () => {
    const res = await reporte(usuarioB, MES);
    expect(res.body.alcance).toMatchObject({ tipo: 'AREA', areaId: B });
    expect(res.body.total).toBe(3);
  });

  test('Dirección General cuenta solo los de su área (igual que un área)', async () => {
    const res = await reporte(direccionD, MES);
    expect(res.status).toBe(200);
    expect(res.body.alcance).toMatchObject({ tipo: 'AREA', areaId: D });
    expect(res.body.total).toBe(1);
    expect(res.body.porEstado.EN_TRAMITE).toBe(1);
  });

  test('el resultado es el mismo que obtiene el Operador filtrando por esa área', async () => {
    const delOperador = await reporte(operador, { ...MES, areaId: A });
    const delUsuario = await reporte(usuarioA, MES);
    expect(delUsuario.body.porEstado).toEqual(delOperador.body.porEstado);
    expect(delUsuario.body.total).toBe(delOperador.body.total);
  });

  test.each(['usuarioA', 'direccionD'] as const)(
    '%s con `areaId` AJENO → 400 FILTRO_NO_PERMITIDO, sin conteos',
    async (quien) => {
      const sesion = quien === 'usuarioA' ? usuarioA : direccionD;
      for (const ajena of [B, C, randomUUID()]) {
        const res = await reporte(sesion, { ...MES, areaId: ajena });
        expect(res.status).toBe(400);
        expect(res.body.codigo).toBe('FILTRO_NO_PERMITIDO');
        expect(res.body.total).toBeUndefined();
        expect(res.body.porEstado).toBeUndefined();
      }
    },
  );

  test('tampoco puede enviar el `areaId` de su propia área (ningún valor de la petición entra)', async () => {
    const res = await reporte(usuarioA, { ...MES, areaId: A });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('FILTRO_NO_PERMITIDO');
  });

  test('un `areaId` mal formado de un no Operador es 400 (forma o filtro), nunca 200', async () => {
    const res = await reporte(usuarioA, { ...MES, areaId: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('lo que no tiene derivación solo lo cuentan el Operador y el Administrador', () => {
  const DIA = { periodo: 'DIA', valor: '2038-03-03' };

  beforeAll(async () => {
    await sembrarExpediente(base.superusuario, { recibidoEn: '2038-03-03T09:00:00-05:00' }); // RECIBIDO
    await sembrarExpediente(base.superusuario, {
      recibidoEn: '2038-03-03T10:00:00-05:00',
      archivado: true, // archivado por Mesa de Partes sin derivar
    });
  });

  test('Operador y Administrador cuentan los dos', async () => {
    for (const s of [operador, admin]) {
      const res = await reporte(s, DIA);
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.porEstado).toEqual(
        conteo({ RECIBIDO: 1, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 1 }),
      );
    }
  });

  test('Usuario de área y Dirección cuentan cero, sin error (FR-014)', async () => {
    for (const s of [usuarioA, usuarioB, direccionD]) {
      const res = await reporte(s, DIA);
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
    }
  });

  test('el Operador, filtrando por cualquier área, tampoco los cuenta', async () => {
    for (const area of [A, B, C, D]) {
      expect((await reporte(operador, { ...DIA, areaId: area })).body.total).toBe(0);
    }
  });
});

describe('un expediente con varias derivaciones cuenta una vez (FR-012)', () => {
  test('cuatro derivaciones del mismo área (destino y origen) son un solo expediente', async () => {
    await sembrarExpediente(base.superusuario, {
      recibidoEn: '2039-08-08T09:00:00-05:00',
      derivaciones: [
        { origen: randomUUID(), destino: A },
        { origen: randomUUID(), destino: A, archivada: false },
        { origen: A, destino: randomUUID() },
        { origen: A, destino: randomUUID(), archivada: true },
      ],
    });
    const DIA = { periodo: 'DIA', valor: '2039-08-08' };
    expect((await reporte(operador, { ...DIA, areaId: A })).body.total).toBe(1);
    expect((await reporte(usuarioA, DIA)).body.total).toBe(1);
    expect((await reporte(operador, DIA)).body.total).toBe(1);
  });
});

describe('el filtro `estado` es de presentación (aprobación F)', () => {
  test('no oculta nada: los cuatro estados y el total son los mismos, y se repite el estado', async () => {
    const sin = await reporte(usuarioA, MES);
    const con = await reporte(usuarioA, { ...MES, estado: 'ARCHIVADO' });
    expect(con.status).toBe(200);
    expect(con.body.filtros.estado).toBe('ARCHIVADO');
    expect(con.body.porEstado).toEqual(sin.body.porEstado);
    expect(con.body.total).toBe(sin.body.total);
  });
});

describe('el reporte no se puede usar sin sesión', () => {
  test('401 sin cookie', async () => {
    const res = await request(entorno.app).get('/api/v1/reportes/expedientes').query(MES);
    expect(res.status).toBe(401);
  });
});
