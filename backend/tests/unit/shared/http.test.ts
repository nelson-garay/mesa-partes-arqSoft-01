// T021 — Middlewares comunes de src/shared/http: validación (400), traducción de errores a
// problem+json (RFC 9457), protección CSRF (403) y autorización por rol (403 + ACCESO_DENEGADO).
import { jest } from '@jest/globals';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { z } from 'zod';
import { crearRequerirRol } from '../../../src/shared/http/autorizacion.middleware.js';
import { proteccionCsrf } from '../../../src/shared/http/csrf.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';
import type { UsuarioEnSesion } from '../../../src/shared/http/sesion.js';
import { validar } from '../../../src/shared/http/validacion.middleware.js';
import {
  ConflictoVersionError,
  ContrasenaRechazadaError,
  DatosInvalidosError,
  FaltaIfMatchError,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../src/shared/errores.js';

const PROBLEM = /application\/problem\+json/;

describe('validar', () => {
  const app = express();
  app.use(express.json());
  app.post('/areas', validar({ body: z.object({ nombre: z.string().min(3) }) }), (_req, res) =>
    res.status(201).json({ ok: true }),
  );
  app.use(manejadorErrores());

  test('responde 400 problem+json con errores[] por campo, en español', async () => {
    const res = await request(app).post('/areas').send({ nombre: 'X' });
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toMatchObject({ status: 400, codigo: 'ENTRADA_INVALIDA' });
    expect(res.body.errores).toEqual([{ campo: 'nombre', mensaje: expect.any(String) }]);
    expect(res.body.errores[0].mensaje).not.toMatch(/expected|too small/i);
  });

  test('deja pasar una entrada válida', async () => {
    const res = await request(app).post('/areas').send({ nombre: 'Mesa de Partes' });
    expect(res.status).toBe(201);
  });
});

describe('manejadorErrores', () => {
  const app = express();
  const lanzar =
    (error: unknown): RequestHandler =>
    () => {
      throw error;
    };
  app.get('/regla', lanzar(new ReglaNegocioError('El área está en uso', 'AREA_EN_USO')));
  app.get('/no-encontrado', lanzar(new NoEncontradoError('El usuario no existe')));
  app.get('/version', lanzar(new ConflictoVersionError()));
  app.get('/if-match', lanzar(new FaltaIfMatchError()));
  app.get('/contrasena', lanzar(new ContrasenaRechazadaError(['MUY_CORTA'], 15)));
  app.get('/datos', lanzar(new DatosInvalidosError('nombre', 'Debe tener de 3 a 120 caracteres')));
  app.get('/inesperado', lanzar(new Error('detalle interno que no debe filtrarse')));
  app.use(manejadorErrores());

  test.each([
    ['/regla', 409, 'AREA_EN_USO'],
    ['/no-encontrado', 404, 'NO_ENCONTRADO'],
    ['/version', 412, 'REGISTRO_MODIFICADO'],
    ['/if-match', 428, 'FALTA_IF_MATCH'],
    ['/contrasena', 422, 'CONTRASENA_RECHAZADA'],
    ['/datos', 400, 'ENTRADA_INVALIDA'],
  ])('%s → %i con codigo %s', async (ruta, status, codigo) => {
    const res = await request(app).get(ruta);
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toMatchObject({
      status,
      codigo,
      type: expect.any(String),
      title: expect.any(String),
    });
  });

  test('ContrasenaRechazadaError incluye los motivos y el mínimo', async () => {
    const res = await request(app).get('/contrasena');
    expect(res.body).toMatchObject({ motivos: ['MUY_CORTA'], minimo: 15 });
  });

  test('un error inesperado responde 500 sin revelar su mensaje', async () => {
    const res = await request(app).get('/inesperado');
    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(JSON.stringify(res.body)).not.toContain('detalle interno');
  });
});

describe('proteccionCsrf', () => {
  const ORIGEN = 'https://mesadepartes.iestp.edu.pe';
  const app = express();
  app.use(proteccionCsrf(ORIGEN));
  app.get('/datos', (_req, res) => res.json({ ok: true }));
  app.post('/datos', (_req, res) => res.json({ ok: true }));
  app.use(manejadorErrores());

  test('las lecturas no necesitan cabeceras', async () => {
    expect((await request(app).get('/datos')).status).toBe(200);
  });

  test('403 sin X-Requested-With', async () => {
    const res = await request(app).post('/datos').set('Origin', ORIGEN);
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('CSRF_RECHAZADO');
  });

  test('403 con un Origin ajeno', async () => {
    const res = await request(app)
      .post('/datos')
      .set('X-Requested-With', 'mesa-partes')
      .set('Origin', 'https://sitio-malicioso.example');
    expect(res.status).toBe(403);
  });

  test('403 sin Origin', async () => {
    const res = await request(app).post('/datos').set('X-Requested-With', 'mesa-partes');
    expect(res.status).toBe(403);
  });

  test('deja pasar con X-Requested-With y el Origin del sistema', async () => {
    const res = await request(app)
      .post('/datos')
      .set('X-Requested-With', 'mesa-partes')
      .set('Origin', ORIGEN);
    expect(res.status).toBe(200);
  });
});

describe('requerirRol', () => {
  const operador: UsuarioEnSesion = {
    id: '0193a5c2-0000-7000-8000-000000000001',
    nombreUsuario: 'operador1',
    nombreCompleto: 'Operador Uno',
    rol: 'OPERADOR_MESA_PARTES',
    areaId: '0193a5c2-0000-7000-8000-0000000000a1',
    areaNombre: 'Mesa de Partes',
    debeCambiarContrasena: false,
    sesionId: '0193a5c2-0000-7000-9000-000000000001',
  };
  const admin: UsuarioEnSesion = {
    ...operador,
    nombreUsuario: 'admin',
    rol: 'ADMINISTRADOR_SISTEMA',
  };

  function crearApp(
    usuario: UsuarioEnSesion | undefined,
    registrar = jest.fn(async () => undefined),
  ) {
    const app = express();
    app.use((req, _res, next) => {
      req.usuario = usuario;
      next();
    });
    const requerirRol = crearRequerirRol(registrar);
    app.get('/usuarios', requerirRol('ADMINISTRADOR_SISTEMA'), (_req, res) =>
      res.json({ ok: true }),
    );
    app.use(manejadorErrores());
    return { app, registrar };
  }

  test('403 y registra ACCESO_DENEGADO cuando el rol no está permitido (FR-015)', async () => {
    const { app, registrar } = crearApp(operador);
    const res = await request(app).get('/usuarios');
    expect(res.status).toBe(403);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body.codigo).toBe('ACCESO_DENEGADO');
    expect(registrar).toHaveBeenCalledWith({
      usuario: operador,
      metodo: 'GET',
      ruta: '/usuarios',
      rolesPermitidos: ['ADMINISTRADOR_SISTEMA'],
    });
  });

  test('deja pasar al rol permitido sin registrar nada', async () => {
    const { app, registrar } = crearApp(admin);
    expect((await request(app).get('/usuarios')).status).toBe(200);
    expect(registrar).not.toHaveBeenCalled();
  });

  test('401 si no hay usuario en sesión', async () => {
    const { app } = crearApp(undefined);
    expect((await request(app).get('/usuarios')).status).toBe(401);
  });

  test('aunque falle el registro, el acceso se niega', async () => {
    const { app } = crearApp(
      operador,
      jest.fn(async () => {
        throw new Error('historial no disponible');
      }),
    );
    expect((await request(app).get('/usuarios')).status).toBe(403);
  });
});
