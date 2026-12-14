// T042 — crearSubidaMultiple (004; ADR-025, ADR-026; FR-038): el gancho corre una sola vez y ANTES de
// escribir el primer archivo (o al terminar de leer si no hay ninguno); un archivo antes de los campos
// no deja bytes; y los límites de archivos, de tamaño por archivo y de tamaño del envío.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { crearSubidaMultiple } from '../../../src/modules/recepcion/presentation/subida.middleware.js';
import type { AntesDelPrimerArchivo } from '../../../src/modules/recepcion/presentation/subida.middleware.js';
import { EnvioInvalidoError } from '../../../src/shared/errores.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';

const MB = 1024 * 1024;
let carpeta: string;
beforeEach(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'subida-multiple-'));
});
afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

const escritos = () => readdir(carpeta);

function armar(
  o: {
    maximoArchivos?: number;
    adjuntoMaximoMb?: number;
    envioMaximoMb?: number;
    antes?: AntesDelPrimerArchivo;
  } = {},
) {
  const llamadas: Array<{ conArchivo: boolean; escritosAlLlamar: number; campos: string[] }> = [];
  const antes: AntesDelPrimerArchivo =
    o.antes ??
    (async (req, _res, { conArchivo }) => {
      llamadas.push({
        conArchivo,
        escritosAlLlamar: (await escritos()).length,
        campos: Object.keys(req.body ?? {}),
      });
    });
  const app = express();
  app.post(
    '/subir',
    crearSubidaMultiple({
      almacen: { rutaTemporal: (id) => path.join(carpeta, id) },
      adjuntoMaximoMb: o.adjuntoMaximoMb ?? 10,
      envioMaximoMb: o.envioMaximoMb ?? 30,
      maximoArchivos: o.maximoArchivos ?? 3,
      antesDelPrimerArchivo: antes,
    }),
    (req, res) => {
      res.status(201).json({
        campos: req.body,
        archivos: (
          res.locals.archivosSubidos as Array<{
            originalname: string;
            size: number;
            sha256: string;
          }>
        ).map((a) => ({ nombre: a.originalname, tamano: a.size, sha256: a.sha256.length })),
      });
    },
  );
  app.use(manejadorErrores());
  return { app, llamadas };
}

const pdf = (n: number, bytes = 100) => Buffer.alloc(bytes, n);

describe('el gancho de autenticación', () => {
  it('corre UNA vez y antes de escribir el primer archivo, con los campos ya leídos', async () => {
    const { app, llamadas } = armar();
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'EXP-1')
      .field('clave', 'ABC')
      .field('declaraciones', '[]')
      .attach('archivos', pdf(1), 'a.pdf')
      .attach('archivos', pdf(2), 'b.pdf')
      .attach('archivos', pdf(3), 'c.pdf');
    expect(res.status).toBe(201);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ conArchivo: true, escritosAlLlamar: 0 });
    expect(llamadas[0]!.campos).toEqual(expect.arrayContaining(['codigo', 'clave']));
    expect(res.body.archivos.map((a: { nombre: string }) => a.nombre)).toEqual([
      'a.pdf',
      'b.pdf',
      'c.pdf',
    ]);
    expect((await escritos()).length).toBe(3);
  });

  it('calcula la huella (SHA-256) de cada archivo mientras se escribe', async () => {
    const { app } = armar();
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .field('clave', 'y')
      .attach('archivos', pdf(1), 'a.pdf');
    expect(res.body.archivos[0]).toMatchObject({ tamano: 100, sha256: 64 });
  });

  it('sin archivos corre una vez, al terminar de leer, con conArchivo = false', async () => {
    const { app, llamadas } = armar();
    const res = await request(app).post('/subir').field('codigo', 'x').field('clave', 'y');
    expect(res.status).toBe(201);
    expect(res.body.archivos).toEqual([]);
    expect(llamadas).toEqual([
      { conArchivo: false, escritosAlLlamar: 0, campos: ['codigo', 'clave'] },
    ]);
  });

  it('si el gancho lanza, no se escribe NINGÚN byte y el error sigue su camino', async () => {
    const { app } = armar({
      antes: async () => {
        throw new EnvioInvalidoError('ORDEN_DE_CAMPOS_INVALIDO', 'Primero los campos.');
      },
    });
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .attach('archivos', pdf(1, 5000), 'a.pdf')
      .attach('archivos', pdf(2, 5000), 'b.pdf');
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ORDEN_DE_CAMPOS_INVALIDO');
    expect(await escritos()).toEqual([]);
  });

  it('un archivo antes de los campos llega al gancho sin ellos y no deja bytes si este rechaza', async () => {
    const vistos: string[][] = [];
    const { app } = armar({
      antes: async (req, _res, { conArchivo }) => {
        vistos.push(Object.keys(req.body ?? {}));
        if (conArchivo && !('codigo' in (req.body ?? {}))) {
          throw new EnvioInvalidoError('ORDEN_DE_CAMPOS_INVALIDO', 'Primero los campos.');
        }
      },
    });
    const res = await request(app)
      .post('/subir')
      .attach('archivos', pdf(1, 5000), 'a.pdf')
      .field('codigo', 'x')
      .field('clave', 'y');
    expect(res.status).toBe(400);
    expect(vistos).toEqual([[]]);
    expect(await escritos()).toEqual([]);
  });

  it('un error del gancho en el caso sin archivos también llega al manejador', async () => {
    const { app } = armar({
      antes: async () => {
        throw new EnvioInvalidoError('ORDEN_DE_CAMPOS_INVALIDO', 'x');
      },
    });
    expect((await request(app).post('/subir').field('codigo', 'x')).status).toBe(400);
  });
});

describe('límites (FR-021, FR-038)', () => {
  it('más archivos que el máximo se rechaza entero con 413 ENVIO_MUY_GRANDE y sin bytes', async () => {
    const { app } = armar({ maximoArchivos: 2 });
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .field('clave', 'y')
      .attach('archivos', pdf(1), 'a.pdf')
      .attach('archivos', pdf(2), 'b.pdf')
      .attach('archivos', pdf(3), 'c.pdf');
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    expect(await escritos()).toEqual([]);
  });

  it('un archivo de más del máximo por archivo es ARCHIVO_MUY_GRANDE y no deja nada', async () => {
    const { app } = armar({ adjuntoMaximoMb: 1 });
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .field('clave', 'y')
      .attach('archivos', pdf(1, MB + 1024), 'grande.pdf');
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ARCHIVO_MUY_GRANDE');
    expect(await escritos()).toEqual([]);
  });

  it('varios archivos válidos cuya suma pasa el máximo del envío: 413 ENVIO_MUY_GRANDE y sin bytes', async () => {
    const { app } = armar({ adjuntoMaximoMb: 1, envioMaximoMb: 1 });
    const res = await request(app)
      .post('/subir')
      .field('codigo', 'x')
      .field('clave', 'y')
      .attach('archivos', pdf(1, 700 * 1024), 'a.pdf')
      .attach('archivos', pdf(2, 700 * 1024), 'b.pdf');
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    expect(await escritos()).toEqual([]);
  });

  it('un Content-Length que ya supera el máximo se rechaza antes de leer: el gancho no corre', async () => {
    const { app, llamadas } = armar({ envioMaximoMb: 1 });
    const res = await request(app)
      .post('/subir')
      .set('Content-Type', 'multipart/form-data; boundary=x')
      .set('Content-Length', String(5 * MB))
      .send('x');
    expect(res.status).toBe(413);
    expect(llamadas).toEqual([]);
  });
});
