// T026 — OBLIGATORIA (007, ADR-021; FR-010, SC-004; aprobación D): el Administrador recibe solo conteos
// globales y su respuesta no contiene ningún campo de expediente; `areaId` → 400; sigue sin poder abrir
// ningún expediente ni documento. La garantía es estructural: la consulta no lee columnas personales.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  API_PERSONAL,
  API_DERIVACION,
  conSesion,
  crearArea,
  sesionDe,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { sembrarExpediente } from './soporte.js';

type Entorno = Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

let base: BaseDePruebas;
let entorno: Entorno;
let admin: SesionDePersonal;
let operador: SesionDePersonal;
let area: string;
let expediente: { id: string; codigo: string };

const MES = { periodo: 'MES', valor: '2040-09' };

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  admin = await sesionDe(base, entorno.app, 'ADMINISTRADOR_SISTEMA');
  operador = await sesionDe(base, entorno.app);
  area = await crearArea(base, 'Área del Administrador');
  expediente = await sembrarExpediente(base.superusuario, {
    recibidoEn: '2040-09-09T11:00:00-05:00',
    conRespuesta: true,
    derivaciones: [{ origen: randomUUID(), destino: area }],
  });
  await sembrarExpediente(base.superusuario, { recibidoEn: '2040-09-10T11:00:00-05:00' });
});
afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const reporte = (s: SesionDePersonal, consulta: Record<string, string>) =>
  conSesion(s, request(s.app).get('/api/v1/reportes/expedientes').query(consulta));

describe('el Administrador recibe solo conteos globales', () => {
  test('200 con alcance global y los conteos de todo el sistema', async () => {
    const res = await reporte(admin, MES);
    expect(res.status).toBe(200);
    expect(res.body.alcance).toEqual({ tipo: 'GLOBAL' });
    expect(res.body.total).toBe(2);
    expect(res.body.porEstado).toEqual({ RECIBIDO: 1, EN_TRAMITE: 0, RESPONDIDO: 1, ARCHIVADO: 0 });
  });

  test('es exactamente la misma forma que recibe el Operador (la garantía es estructural, no una máscara)', async () => {
    const delAdmin = await reporte(admin, MES);
    const delOperador = await reporte(operador, MES);
    expect(Object.keys(delAdmin.body).sort()).toEqual(Object.keys(delOperador.body).sort());
    expect(delAdmin.body.porEstado).toEqual(delOperador.body.porEstado);
  });

  test('la respuesta no contiene ningún campo ni valor de expediente (additionalProperties: false)', async () => {
    const res = await reporte(admin, MES);
    expect(Object.keys(res.body).sort()).toEqual([
      'alcance',
      'avisoEstadoActual',
      'filtros',
      'generadoEn',
      'pendientes',
      'periodo',
      'porEstado',
      'total',
    ]);
    expect(Object.keys(res.body.alcance)).toEqual(['tipo']);
    expect(Object.keys(res.body.periodo).sort()).toEqual(['desde', 'hasta', 'tipo', 'valor']);
    expect(Object.keys(res.body.filtros).sort()).toEqual(['areaId', 'estado']);
    expect(Object.keys(res.body.porEstado).sort()).toEqual([
      'ARCHIVADO',
      'EN_TRAMITE',
      'RECIBIDO',
      'RESPONDIDO',
    ]);
    const texto = JSON.stringify(res.body);
    for (const dato of [
      expediente.id,
      expediente.codigo,
      'EXP-',
      area,
      'Huamán',
      'Luis',
      '45678912',
    ]) {
      expect(texto).not.toContain(dato);
    }
    expect(texto.toLowerCase()).not.toContain('atendid');
  });

  test('sin datos: ceros, no un error', async () => {
    const res = await reporte(admin, { periodo: 'DIA', valor: '2099-01-01' });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });
});

describe('el Administrador no tiene filtro de área', () => {
  test.each([
    ['un área existente', () => area],
    ['un área inexistente', () => randomUUID()],
  ])('`areaId` de %s → 400 FILTRO_NO_PERMITIDO', async (_n, areaId) => {
    const res = await reporte(admin, { ...MES, areaId: areaId() });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('FILTRO_NO_PERMITIDO');
    expect(res.body.total).toBeUndefined();
  });
});

describe('sigue sin poder abrir expedientes ni documentos (SC-004)', () => {
  test('el Administrador no accede a los expedientes de Recepción ni de Derivación', async () => {
    const detalle = await conSesion(
      admin,
      request(entorno.app).get(`${API_PERSONAL}/expedientes/${expediente.id}`),
    );
    expect(detalle.status).toBe(403);
    const lista = await conSesion(admin, request(entorno.app).get(`${API_PERSONAL}/expedientes`));
    expect(lista.status).toBe(403);
    const enArea = await conSesion(
      admin,
      request(entorno.app).get(`${API_DERIVACION}/expedientes/${expediente.id}`),
    );
    expect(enArea.status).toBe(403);
    const recorrido = await conSesion(
      admin,
      request(entorno.app).get(`${API_DERIVACION}/expedientes/${expediente.id}/recorrido`),
    );
    expect(recorrido.status).toBe(403);
  });

  test('ni a un documento, ni a la bandeja, ni a la vista de archivados', async () => {
    const documento = await conSesion(
      admin,
      request(entorno.app).get(
        `${API_PERSONAL}/expedientes/${expediente.id}/documentos/${randomUUID()}`,
      ),
    );
    expect(documento.status).toBe(403);
    for (const ruta of ['/derivacion/bandeja', '/derivacion/enviados', '/derivacion/archivados']) {
      const res = await conSesion(admin, request(entorno.app).get(`/api/v1${ruta}`));
      expect(res.status).toBe(403);
    }
  });

  test('ver el reporte no le abre nada: su respuesta del reporte no trae ni el id del expediente', async () => {
    const res = await reporte(admin, MES);
    expect(JSON.stringify(res.body)).not.toContain(expediente.id);
  });
});

describe('el Administrador no genera informe (Fase 4) ni usa rutas ajenas al reporte', () => {
  test('sin sesión no hay reporte (401)', async () => {
    const res = await request(entorno.app).get('/api/v1/reportes/expedientes').query(MES);
    expect(res.status).toBe(401);
  });
});
