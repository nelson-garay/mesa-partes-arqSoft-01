// T067 — COMPLEMENTO CON DOCKER de T087 y T088 (no los sustituye; 007, ADR-022; FR-016, FR-017, FR-020,
// FR-021, SC-007): con la base real, (1) el Operador recibe un PDF y existe EXACTAMENTE un evento
// REPORTE_EXPEDIENTES_GENERADO, tipo REPORTE, sin id, con el usuario y los filtros, anterior a la entrega;
// (2) con el historial caído DE VERDAD (se le quita al rol de la aplicación el permiso de INSERT sobre
// historial.evento) la respuesta es 503 AUDITORIA_NO_DISPONIBLE y no se entrega PDF; (3) usuario de área,
// Dirección y Administrador → 403 y NINGÚN evento del informe; (4) ver el reporte en pantalla no genera
// evento; (5) cabeceras no-store y attachment.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  comoBuffer,
  conSesion,
  crearArea,
  sesionDe,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { sembrarExpediente } from './soporte.js';

type Entorno = Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

const ACCION = 'REPORTE_EXPEDIENTES_GENERADO';
const MES = { periodo: 'MES', valor: '2041-03' };
const RUTA_INFORME = '/api/v1/reportes/expedientes/informe';

let base: BaseDePruebas;
let entorno: Entorno;
let operador: SesionDePersonal;
let secretaria: SesionDePersonal;
let direccion: SesionDePersonal;
let admin: SesionDePersonal;
let area: string;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  area = await crearArea(base, 'Área del informe');
  operador = await sesionDe(base, entorno.app);
  secretaria = await sesionDe(base, entorno.app, 'USUARIO_AREA', area);
  direccion = await sesionDe(base, entorno.app, 'DIRECCION_GENERAL', area);
  admin = await sesionDe(base, entorno.app, 'ADMINISTRADOR_SISTEMA');
  await sembrarExpediente(base.superusuario, {
    recibidoEn: '2041-03-09T11:00:00-05:00',
    conRespuesta: true,
    derivaciones: [{ origen: randomUUID(), destino: area }],
  });
  await sembrarExpediente(base.superusuario, { recibidoEn: '2041-03-10T11:00:00-05:00' });
});
afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const informe = (s: SesionDePersonal, consulta: Record<string, string> = MES) =>
  comoBuffer(conSesion(s, request(s.app).get(RUTA_INFORME).query(consulta)));

const reporte = (s: SesionDePersonal, consulta: Record<string, string> = MES) =>
  conSesion(s, request(s.app).get('/api/v1/reportes/expedientes').query(consulta));

const eventosDelInforme = async () =>
  (
    await base.superusuario.query(
      'SELECT * FROM historial.evento WHERE accion = $1 ORDER BY secuencia',
      [ACCION],
    )
  ).rows;

describe('el Operador genera el informe y queda auditado', () => {
  test('(1) recibe un PDF y existe exactamente un evento, anterior a la entrega, con usuario y filtros', async () => {
    const antes = (await eventosDelInforme()).length;
    const res = await informe(operador, { ...MES, estado: 'ARCHIVADO', areaId: area });
    const entregadoEn = new Date();

    expect(res.status).toBe(200);
    expect((res.body as Buffer).subarray(0, 4).toString('latin1')).toBe('%PDF');

    const eventos = await eventosDelInforme();
    expect(eventos).toHaveLength(antes + 1);
    const e = eventos[eventos.length - 1];
    expect(e.entidad_tipo).toBe('REPORTE');
    expect(e.entidad_id).toBeNull();
    expect(e.actor_tipo).toBe('USUARIO');
    expect(e.actor_id).toBe(operador.usuarioId);
    expect(e.actor_nombre_usuario).toBe(operador.nombreUsuario);
    expect(e.actor_rol).toBe('OPERADOR_MESA_PARTES');
    expect(e.detalle).toMatchObject({
      periodo: 'MES',
      valor: '2041-03',
      estado: 'ARCHIVADO',
      areaId: area,
      formato: 'PDF',
    });
    // El evento se anexó antes de que la respuesta llegara.
    expect(new Date(e.fecha_hora).getTime()).toBeLessThanOrEqual(entregadoEn.getTime());
  });

  test('(5) cabeceras: no-store y attachment', async () => {
    const res = await informe(operador);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="reporte-expedientes.pdf"',
    );
  });

  test('cada informe deja su propio evento (dos informes, dos eventos más)', async () => {
    const antes = (await eventosDelInforme()).length;
    await informe(operador);
    await informe(operador);
    expect(await eventosDelInforme()).toHaveLength(antes + 2);
  });
});

describe('(2) con el historial caído de verdad: 503 y sin PDF', () => {
  test('sin permiso de INSERT sobre historial.evento → 503 AUDITORIA_NO_DISPONIBLE y ningún evento nuevo', async () => {
    const antes = (await eventosDelInforme()).length;
    await base.superusuario.query('REVOKE INSERT ON historial.evento FROM app_mesa_partes');
    try {
      const res = await informe(operador);
      expect(res.status).toBe(503);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ status: 503, codigo: 'AUDITORIA_NO_DISPONIBLE' });
      expect(res.headers['content-disposition']).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('%PDF');
      // El detalle interno del fallo no llega al cliente.
      expect(JSON.stringify(res.body)).not.toMatch(/permission denied|historial\.evento/i);
    } finally {
      await base.superusuario.query('GRANT INSERT ON historial.evento TO app_mesa_partes');
    }
    expect(await eventosDelInforme()).toHaveLength(antes);
  });

  test('al volver el historial, el mismo Operador vuelve a recibir el PDF', async () => {
    const res = await informe(operador);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).subarray(0, 4).toString('latin1')).toBe('%PDF');
  });
});

describe('(3) los demás roles: 403 y ningún evento del informe', () => {
  test.each([
    ['Usuario de área', () => secretaria],
    ['Dirección General', () => direccion],
    ['Administrador', () => admin],
  ])('%s', async (_rol, sesion) => {
    const antes = (await eventosDelInforme()).length;
    const res = await informe(sesion());
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ codigo: 'ACCESO_DENEGADO' });
    expect((res.body as unknown as Buffer).toString()).not.toContain('%PDF');
    expect(await eventosDelInforme()).toHaveLength(antes);
  });

  test('sin sesión → 401 y ningún evento', async () => {
    const antes = (await eventosDelInforme()).length;
    const res = await request(entorno.app).get(RUTA_INFORME).query(MES);
    expect(res.status).toBe(401);
    expect(await eventosDelInforme()).toHaveLength(antes);
  });
});

describe('(4) ver el reporte en pantalla no genera evento (FR-016)', () => {
  test('GET /reportes/expedientes de los cuatro roles no deja REPORTE_EXPEDIENTES_GENERADO', async () => {
    const antes = (await eventosDelInforme()).length;
    for (const s of [operador, secretaria, direccion, admin]) {
      expect((await reporte(s)).status).toBe(200);
    }
    expect(await eventosDelInforme()).toHaveLength(antes);
  });
});
