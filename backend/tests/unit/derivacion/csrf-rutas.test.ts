// T195 — CSRF en las rutas de escritura de derivación (003; checklist de seguridad, hallazgo B4).
// La protección es global (`aplicacion.ts`, antes de las rutas): aquí se monta con las rutas reales
// de `/derivacion/*` y un controlador de mentira, para comprobar que una escritura sin
// `X-Requested-With: mesa-partes` y un `Origin` correcto se rechaza con 403 CSRF_RECHAZADO y que
// ningún controlador llega a ejecutarse. No necesita base de datos.
import { jest } from '@jest/globals';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { proteccionCsrf } from '../../../src/shared/http/csrf.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';
import type { DerivacionController } from '../../../src/modules/derivacion/presentation/derivacion.controller.js';
import { crearRutasDerivacion } from '../../../src/modules/derivacion/presentation/derivacion.routes.js';

const ORIGEN = 'https://localhost';
const ID = '0193a5c2-0000-7000-8000-0000000000b1';
const CLAVE = '0193a5c2-0000-7000-8000-0000000000c1';

const RUTAS_DE_ESCRITURA = [
  `/api/v1/derivacion/expedientes/${ID}/derivaciones`,
  '/api/v1/derivacion/adjuntos',
  `/api/v1/derivacion/derivaciones/${ID}/recepcion`,
  `/api/v1/derivacion/derivaciones/${ID}/devolucion`,
];

function montar() {
  const llamadas = jest.fn();
  const manejador: RequestHandler = (_req, res) => {
    llamadas();
    res.status(200).json({ ok: true });
  };
  // Cualquier miembro del controlador es el mismo manejador espía.
  const controlador = new Proxy({}, { get: () => manejador }) as unknown as DerivacionController;
  const pasa: RequestHandler = (_req, _res, next) => next();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', proteccionCsrf(ORIGEN));
  app.use('/api/v1', crearRutasDerivacion({ controlador, requerirRol: () => pasa, subida: pasa }));
  app.use(manejadorErrores());
  return { app, llamadas };
}

const CASOS = [
  ['sin ninguna de las dos cabeceras', {}],
  ['con X-Requested-With pero sin Origin', { 'X-Requested-With': 'mesa-partes' }],
  ['con Origin correcto pero sin X-Requested-With', { Origin: ORIGEN }],
  ['con X-Requested-With con otro valor', { 'X-Requested-With': 'otra-cosa', Origin: ORIGEN }],
  [
    'con un Origin de otro sitio',
    { 'X-Requested-With': 'mesa-partes', Origin: 'https://sitio-ajeno.example' },
  ],
] as const;

describe.each(RUTAS_DE_ESCRITURA)('POST %s', (ruta) => {
  it.each(CASOS)('%s: 403 CSRF_RECHAZADO y no llega al controlador', async (_nombre, cabeceras) => {
    const { app, llamadas } = montar();
    const res = await request(app)
      .post(ruta)
      .set({ 'Idempotency-Key': CLAVE, ...cabeceras })
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('CSRF_RECHAZADO');
    expect(llamadas).not.toHaveBeenCalled();
  });
});

describe('con las cabeceras correctas la petición sí llega', () => {
  it.each([`/api/v1/derivacion/derivaciones/${ID}/recepcion`, '/api/v1/derivacion/adjuntos'])(
    'POST %s',
    async (ruta) => {
      const { app, llamadas } = montar();
      const res = await request(app)
        .post(ruta)
        .set({ 'X-Requested-With': 'mesa-partes', Origin: ORIGEN })
        .send({});
      expect(res.status).toBe(200);
      expect(llamadas).toHaveBeenCalledTimes(1);
    },
  );

  it('las lecturas (GET) no exigen las cabeceras', async () => {
    const { app, llamadas } = montar();
    const res = await request(app).get('/api/v1/derivacion/bandeja');
    expect(res.status).toBe(200);
    expect(llamadas).toHaveBeenCalledTimes(1);
  });
});
