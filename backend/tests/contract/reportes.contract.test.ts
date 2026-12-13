// T027 — Contrato de `GET /reportes/expedientes` contra openapi/openapi.yaml (007, copia de
// specs/007-reportes-minimos/contracts/openapi.yaml; FR-010, FR-013): la respuesta `Reporte` válida para
// cada rol, SIN ningún dato del administrado, y los 400/401/403/404 con la forma de problema existente.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
} from '../integration/consulta/soporte.js';
import {
  cookieDe,
  crearUsuarioDePrueba,
  iniciarSesion,
} from '../integration/soporte/aplicacion.js';
import { conSesion, sesionDe, type SesionDePersonal } from '../integration/soporte/personal.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let e: EscenarioConsulta;
let admin: SesionDePersonal;
const MES_ACTUAL = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
})
  .format(new Date())
  .slice(0, 7);

beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
  admin = await sesionDe(e.base, e.sistema.app, 'ADMINISTRADOR_SISTEMA');
  // Un expediente real, con administrado y nombres de personal, para probar que NADA de eso sale.
  const ingreso = await e.ingreso({ correo: 'datos.privados@correo.pe' });
  await e.derivarYRecibir(ingreso.id, 'INDICACIONES-RESERVADAS-R1');
  await e.responderConDocumento(ingreso.id, 'TEXTO-DE-RESPUESTA-R2');
  await e.ingreso();
});
afterAll(async () => {
  await e?.cerrar();
});

const cumple = (res: Parameters<typeof incumplimientosDelContrato>[0]) =>
  expect(incumplimientosDelContrato(res)).toEqual([]);

const reporte = (s: SesionDePersonal, consulta: Record<string, string>) =>
  conSesion(s, request(s.app).get('/api/v1/reportes/expedientes').query(consulta));

const MES = { periodo: 'MES', valor: MES_ACTUAL };

describe('200: el Reporte cumple el contrato para cada rol', () => {
  test('Operador, global', async () => {
    const res = await reporte(e.operador, MES);
    expect(res.status).toBe(200);
    cumple(res);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.total).toBe(2);
  });

  test('Operador con un área: trae `areaNombre`', async () => {
    const res = await reporte(e.operador, { ...MES, areaId: e.destino });
    expect(res.status).toBe(200);
    cumple(res);
    expect(res.body.alcance).toMatchObject({ tipo: 'AREA', areaId: e.destino });
    expect(typeof res.body.alcance.areaNombre).toBe('string');
    expect(res.body.filtros.areaId).toBe(e.destino);
  });

  test('Usuario de área', async () => {
    const res = await reporte(e.secretaria, MES);
    expect(res.status).toBe(200);
    cumple(res);
    expect(res.body.alcance.tipo).toBe('AREA');
    expect(res.body.total).toBe(1);
  });

  test('Administrador', async () => {
    const res = await reporte(admin, MES);
    expect(res.status).toBe(200);
    cumple(res);
    expect(res.body.alcance).toEqual({ tipo: 'GLOBAL' });
  });

  test('periodo sin datos (ceros) y con estado destacado', async () => {
    const res = await reporte(e.operador, {
      periodo: 'DIA',
      valor: '2099-01-01',
      estado: 'ARCHIVADO',
    });
    expect(res.status).toBe(200);
    cumple(res);
    expect(res.body).toMatchObject({ total: 0, pendientes: 0, filtros: { estado: 'ARCHIVADO' } });
  });

  test('los tres tipos de periodo', async () => {
    for (const consulta of [
      { periodo: 'DIA', valor: '2026-12-12' },
      { periodo: 'MES', valor: '2026-12' },
      { periodo: 'ANIO', valor: '2026' },
    ]) {
      const res = await reporte(e.operador, consulta);
      expect(res.status).toBe(200);
      cumple(res);
    }
  });
});

describe('sin ningún dato del administrado (FR-013)', () => {
  test('ni el código, ni el nombre, ni el documento, ni el correo, ni el personal, ni los textos', async () => {
    for (const s of [e.operador, e.secretaria, admin]) {
      const res = await reporte(s, MES);
      const texto = JSON.stringify(res.body);
      for (const prohibido of [
        'EXP-',
        'Luis',
        'Huamán',
        '45678912',
        'datos.privados@correo.pe',
        'INDICACIONES-RESERVADAS-R1',
        'TEXTO-DE-RESPUESTA-R2',
        e.operador.nombreUsuario,
        e.secretaria.nombreUsuario,
        e.operador.usuarioId,
        e.secretaria.usuarioId,
        'sha256',
        'claveConsulta',
      ]) {
        expect(texto).not.toContain(prohibido);
      }
    }
  });

  test('lista blanca por construcción: solo estas claves en cada nivel', async () => {
    const res = await reporte(e.operador, { ...MES, areaId: e.destino });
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
    expect(Object.keys(res.body.alcance).sort()).toEqual(['areaId', 'areaNombre', 'tipo']);
    expect(Object.keys(res.body.periodo).sort()).toEqual(['desde', 'hasta', 'tipo', 'valor']);
    expect(Object.keys(res.body.porEstado).sort()).toEqual([
      'ARCHIVADO',
      'EN_TRAMITE',
      'RECIBIDO',
      'RESPONDIDO',
    ]);
  });
});

describe('400', () => {
  test.each([
    ['sin parámetros', {}],
    ['valor que no corresponde al periodo', { periodo: 'DIA', valor: '2026-12' }],
    ['fecha inexistente', { periodo: 'DIA', valor: '2026-02-30' }],
    ['año fuera de 2000 a 2100', { periodo: 'ANIO', valor: '2101' }],
    ['estado desconocido', { periodo: 'ANIO', valor: '2026', estado: 'ATENDIDO' }],
    ['areaId que no es un uuid', { periodo: 'ANIO', valor: '2026', areaId: 'x' }],
    ['campo desconocido', { periodo: 'ANIO', valor: '2026', codigo: 'EXP-2026-000001' }],
  ])('ENTRADA_INVALIDA: %s', async (_nombre, consulta) => {
    const res = await reporte(e.operador, consulta);
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ENTRADA_INVALIDA');
    expect(res.headers['content-type']).toMatch(/problem\+json/);
    cumple(res);
  });

  test.each([
    ['Usuario de área', () => e.secretaria],
    ['Administrador', () => admin],
  ])('FILTRO_NO_PERMITIDO: %s con areaId', async (_rol, sesion) => {
    const res = await reporte(sesion(), { ...MES, areaId: e.destino });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('FILTRO_NO_PERMITIDO');
    cumple(res);
  });
});

describe('401, 403 y 404', () => {
  test('401 sin sesión', async () => {
    const res = await request(e.sistema.app).get('/api/v1/reportes/expedientes').query(MES);
    expect(res.status).toBe(401);
    cumple(res);
  });

  test('403 si la persona debe cambiar su contraseña (CAMBIO_CONTRASENA_REQUERIDO)', async () => {
    const nombreUsuario = `debe.cambiar.${randomUUID().slice(0, 8)}`;
    await crearUsuarioDePrueba(e.base, {
      nombreUsuario,
      contrasena: 'una frase larga para el personal',
      debeCambiar: true,
    });
    const cookie = cookieDe(
      await iniciarSesion(e.sistema.app, nombreUsuario, 'una frase larga para el personal'),
    );
    const res = await request(e.sistema.app)
      .get('/api/v1/reportes/expedientes')
      .query(MES)
      .set('Cookie', cookie);
    expect(res.status).toBe(403);
    cumple(res);
  });

  test('404 AREA_NO_ENCONTRADA: el Operador pide un área que no existe', async () => {
    const res = await reporte(e.operador, { ...MES, areaId: randomUUID() });
    expect(res.status).toBe(404);
    expect(res.body.codigo).toBe('AREA_NO_ENCONTRADA');
    cumple(res);
  });
});
