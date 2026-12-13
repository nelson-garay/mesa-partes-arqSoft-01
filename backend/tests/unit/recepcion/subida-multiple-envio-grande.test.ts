// 004 (ADR-025): la rama temprana de crearSubidaMultiple (Content-Length declarado sobre el máximo del
// envío + margen). Hasta el doble de ese umbral el cuerpo se descarta para que el cliente lea el 413
// (sin ECONNRESET); por encima no se lee nada y se responde con `Connection: close`.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { crearSubidaMultiple } from '../../../src/modules/recepcion/presentation/subida.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';

const MB = 1024 * 1024;
let carpeta: string;
beforeEach(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'subida-envio-grande-'));
});
afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

function armar() {
  const estado = { gancho: 0, cuerpoLeidoHastaElFinal: false };
  const app = express();
  app.use((req, _res, next) => {
    req.on('end', () => {
      estado.cuerpoLeidoHastaElFinal = true;
    });
    next();
  });
  app.post(
    '/subir',
    crearSubidaMultiple({
      almacen: { rutaTemporal: (id) => path.join(carpeta, id) },
      adjuntoMaximoMb: 1,
      envioMaximoMb: 1,
      maximoArchivos: 3,
      antesDelPrimerArchivo: async () => {
        estado.gancho += 1;
      },
    }),
    (_req, res) => {
      res.status(201).json({});
    },
  );
  app.use(manejadorErrores());
  return { app, estado };
}

const esperarA = async (condicion: () => boolean) => {
  for (let i = 0; i < 100 && !condicion(); i++) await new Promise((r) => setTimeout(r, 20));
};

describe('Content-Length sobre el máximo del envío (umbral: 1 MB + 1 MB de margen)', () => {
  it('hasta el doble del umbral: descarta el cuerpo y el cliente lee el 413 ENVIO_MUY_GRANDE', async () => {
    const { app, estado } = armar();
    // Un solo archivo de 3 MB: el multipart declara ~3 MB (> 2 MB y <= 4 MB).
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .attach('archivos', Buffer.alloc(3 * MB, 1), 'grande.pdf');
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    await esperarA(() => estado.cuerpoLeidoHastaElFinal);
    expect(estado.cuerpoLeidoHastaElFinal).toBe(true);
    expect(estado.gancho).toBe(0);
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('sobre el doble del umbral: 413 con Connection: close y sin leer el cuerpo', async () => {
    const { app, estado } = armar();
    const res = await request(app)
      .post('/subir')
      .set('Content-Type', 'multipart/form-data; boundary=x')
      .set('Content-Length', String(5 * MB))
      .send('x');
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    expect(res.headers.connection).toBe('close');
    expect(estado.cuerpoLeidoHastaElFinal).toBe(false);
    expect(estado.gancho).toBe(0);
  });
});
