// T031 (verificación sin Docker) — `GET /reportes/expedientes` con piezas falsas: el módulo real
// (rutas, controlador, esquema, mapper, caso de uso, SQL) detrás de un pool falso y del middleware real
// de errores y de roles. Comprueba lo que la 007 promete del servidor: el área sale de la sesión
// (ADR-021), `areaId` de un no Operador → 400 FILTRO_NO_PERMITIDO sin leer la base, la respuesta solo
// trae conteos y los errores usan problem+json. La integración con la base real es T025/T026.
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { crearModuloReportes } from '../../../src/modules/reportes/index.js';
import { crearRequerirRol } from '../../../src/shared/http/autorizacion.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';
import type { RolEnSesion, UsuarioEnSesion } from '../../../src/shared/http/sesion.js';

const AREA_SESION = '0193a5c2-0000-7000-8000-00000000000a';
const AREA_EXISTENTE = '0193a5c2-0000-7000-8000-00000000000b';
const AREA_INEXISTENTE = '0193a5c2-0000-7000-8000-0000000000ff';
const PROBLEM = /application\/problem\+json/;

interface Llamada {
  sql: string;
  valores?: unknown[];
}

function montar(filas: Array<Record<string, unknown>> = []) {
  const llamadas: Llamada[] = [];
  let conexiones = 0;
  const pool = {
    connect: async () => {
      conexiones += 1;
      return {
        query: async (sql: string, valores?: unknown[]) => {
          llamadas.push({ sql, ...(valores ? { valores } : {}) });
          return { rows: sql.startsWith('SELECT') ? filas : [] };
        },
        release: () => undefined,
      };
    },
  };
  const modulo = crearModuloReportes({
    pool: pool as never,
    reloj: { ahora: () => new Date('2026-12-12T15:30:00.000Z') },
    requerirRol: crearRequerirRol(async () => undefined),
    areas: { nombreDe: async (id) => (id === AREA_EXISTENTE ? 'Secretaría Académica' : null) },
  });
  // El «middleware de autenticación» de la prueba: el rol llega en una cabecera.
  const sesion: RequestHandler = (req, _res, next) => {
    const rol = req.header('x-rol');
    if (rol) {
      req.usuario = {
        id: 'u1',
        nombreUsuario: 'persona',
        nombreCompleto: 'Persona de Prueba',
        rol: rol as RolEnSesion,
        areaId: AREA_SESION,
        areaNombre: 'Área de la sesión',
        debeCambiarContrasena: false,
        sesionId: 's1',
      } satisfies UsuarioEnSesion;
    }
    next();
  };
  const app = express();
  app.use('/api/v1', sesion, modulo.rutas);
  app.use(manejadorErrores());
  return { app, llamadas, conexiones: () => conexiones };
}

const pedir = (app: express.Express, rol: string | null, consulta: Record<string, string>) => {
  const r = request(app).get('/api/v1/reportes/expedientes').query(consulta);
  return rol ? r.set('x-rol', rol) : r;
};

const MES = { periodo: 'MES', valor: '2026-12' };
const FILAS = [
  { archivado: false, con_respuesta: false, con_derivacion: false, cantidad: 2 },
  { archivado: true, con_respuesta: true, con_derivacion: true, cantidad: 3 },
];

describe('GET /reportes/expedientes: respuesta', () => {
  test('el Operador recibe los conteos globales con la forma del contrato', async () => {
    const { app, llamadas } = montar(FILAS);
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', MES);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      periodo: { tipo: 'MES', valor: '2026-12', desde: '2026-12-01', hasta: '2027-01-01' },
      alcance: { tipo: 'GLOBAL' },
      filtros: { estado: null, areaId: null },
      total: 5,
      porEstado: { RECIBIDO: 2, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 3 },
      pendientes: 2,
      generadoEn: '2026-12-12T10:30:00-05:00',
      avisoEstadoActual: expect.stringMatching(/actuales/),
    });
    expect(llamadas[1]!.valores).toEqual(['2026-12-01', '2027-01-01']);
  });

  test('sin expedientes: ceros y 200, no un error (FR-014)', async () => {
    const { app } = montar([]);
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', MES);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(res.body.porEstado).toEqual({ RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 });
  });

  test('solo conteos: ninguna clave de expediente en ningún nivel (FR-010, FR-013)', async () => {
    const { app } = montar(FILAS);
    const res = await pedir(app, 'ADMINISTRADOR_SISTEMA', MES);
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
    const texto = JSON.stringify(res.body).toLowerCase();
    for (const prohibido of [
      'codigo',
      'exp-',
      'nombres',
      'apellidos',
      'correo',
      'documento',
      'atendid',
    ]) {
      expect(texto).not.toContain(prohibido);
    }
  });

  test('el filtro `estado` se repite y no cambia los conteos ni la consulta', async () => {
    const { app, llamadas } = montar(FILAS);
    const con = await pedir(app, 'OPERADOR_MESA_PARTES', { ...MES, estado: 'ARCHIVADO' });
    const sin = await pedir(app, 'OPERADOR_MESA_PARTES', MES);
    expect(con.body.filtros.estado).toBe('ARCHIVADO');
    expect(con.body.porEstado).toEqual(sin.body.porEstado);
    expect(con.body.total).toBe(sin.body.total);
    expect(llamadas[1]!.sql).toBe(llamadas[4]!.sql);
  });
});

describe('alcance por rol (ADR-021)', () => {
  test.each(['USUARIO_AREA', 'DIRECCION_GENERAL'])(
    '%s: el alcance es el área de la sesión, con su nombre si se conoce',
    async (rol) => {
      const { app, llamadas } = montar(FILAS);
      const res = await pedir(app, rol, MES);
      expect(res.status).toBe(200);
      expect(res.body.alcance).toEqual({ tipo: 'AREA', areaId: AREA_SESION });
      expect(res.body.filtros.areaId).toBeNull();
      // El área que llega a la consulta es la de la sesión.
      expect(llamadas[1]!.valores).toEqual(['2026-12-01', '2027-01-01', AREA_SESION]);
    },
  );

  test.each(['USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA'])(
    '%s con `areaId` → 400 FILTRO_NO_PERMITIDO y no se toca la base',
    async (rol) => {
      const { app, conexiones } = montar(FILAS);
      for (const areaId of [AREA_EXISTENTE, AREA_SESION, AREA_INEXISTENTE]) {
        const res = await pedir(app, rol, { ...MES, areaId });
        expect(res.status).toBe(400);
        expect(res.headers['content-type']).toMatch(PROBLEM);
        expect(res.body.codigo).toBe('FILTRO_NO_PERMITIDO');
      }
      expect(conexiones()).toBe(0);
    },
  );

  test('el Administrador recibe el alcance global sin dato alguno de expediente', async () => {
    const { app, llamadas } = montar(FILAS);
    const res = await pedir(app, 'ADMINISTRADOR_SISTEMA', MES);
    expect(res.status).toBe(200);
    expect(res.body.alcance).toEqual({ tipo: 'GLOBAL' });
    expect(llamadas[1]!.valores).toEqual(['2026-12-01', '2027-01-01']);
  });

  test('el Operador con `areaId` existente: alcance de esa área, con su nombre', async () => {
    const { app, llamadas } = montar(FILAS);
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', { ...MES, areaId: AREA_EXISTENTE });
    expect(res.status).toBe(200);
    expect(res.body.alcance).toEqual({
      tipo: 'AREA',
      areaId: AREA_EXISTENTE,
      areaNombre: 'Secretaría Académica',
    });
    expect(res.body.filtros.areaId).toBe(AREA_EXISTENTE);
    expect(llamadas[1]!.valores).toEqual(['2026-12-01', '2027-01-01', AREA_EXISTENTE]);
  });

  test('el Operador con `areaId` inexistente → 404 AREA_NO_ENCONTRADA sin leer la base', async () => {
    const { app, conexiones } = montar(FILAS);
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', { ...MES, areaId: AREA_INEXISTENTE });
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body.codigo).toBe('AREA_NO_ENCONTRADA');
    expect(conexiones()).toBe(0);
  });
});

describe('errores', () => {
  test('sin sesión → 401', async () => {
    const { app } = montar();
    const res = await pedir(app, null, MES);
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(PROBLEM);
  });

  test('un rol desconocido → 403 ACCESO_DENEGADO (lo exige `requerirRol`)', async () => {
    const { app, conexiones } = montar();
    const res = await pedir(app, 'SUPERUSUARIO', MES);
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('ACCESO_DENEGADO');
    expect(conexiones()).toBe(0);
  });

  test.each([
    [{}],
    [{ periodo: 'DIA', valor: '2026-12' }],
    [{ periodo: 'ANIO', valor: '2101' }],
    [{ ...MES, estado: 'ATENDIDO' }],
    [{ ...MES, areaId: 'no-es-uuid' }],
    [{ ...MES, codigo: 'EXP-2026-000001' }],
  ])('entrada inválida %j → 400 ENTRADA_INVALIDA sin leer la base', async (consulta) => {
    const { app, conexiones } = montar();
    const res = await pedir(app, 'OPERADOR_MESA_PARTES', consulta);
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ENTRADA_INVALIDA');
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(conexiones()).toBe(0);
  });

  test('`areaId` de un no Operador con otro filtro inválido: se valida la forma primero (400 en ambos casos)', async () => {
    const { app } = montar();
    const res = await pedir(app, 'USUARIO_AREA', {
      periodo: 'ANIO',
      valor: '1800',
      areaId: AREA_EXISTENTE,
    });
    expect(res.status).toBe(400);
  });

  test('si la base falla: 500 sin revelar el mensaje', async () => {
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          if (sql.startsWith('SELECT')) throw new Error('detalle-interno-secreto');
          return { rows: [] };
        },
        release: () => undefined,
      }),
    };
    const modulo = crearModuloReportes({
      pool: pool as never,
      reloj: { ahora: () => new Date() },
      requerirRol: crearRequerirRol(async () => undefined),
      areas: { nombreDe: async () => null },
    });
    const app = express();
    app.use(
      '/api/v1',
      (req, _res, next) => {
        req.usuario = { rol: 'OPERADOR_MESA_PARTES', areaId: AREA_SESION } as UsuarioEnSesion;
        next();
      },
      modulo.rutas,
    );
    app.use(manejadorErrores());
    const res = await request(app).get('/api/v1/reportes/expedientes').query(MES);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('detalle-interno-secreto');
  });
});
