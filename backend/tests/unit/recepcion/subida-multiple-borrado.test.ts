// 004 (FR-038, SC-006): un envío rechazado se responde SOLO cuando ya no queda ningún archivo suyo en
// disco. El borrado del archivo parcial corre por su cuenta (no lo espera multer); sin la espera, el 413
// podía salir antes y dejar un archivo visible. Aquí el borrado es artificialmente lento y controlado.
import { mkdtemp, readdir, rm, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { crearSubidaMultiple } from '../../../src/modules/recepcion/presentation/subida.middleware.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';

let carpeta: string;
beforeEach(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'subida-borrado-'));
});
afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const esperarA = async (condicion: () => boolean) => {
  for (let i = 0; i < 200 && !condicion(); i++) await pausa(10);
};

/** Un borrado que no termina hasta que la prueba lo libera. */
function borradoControlado() {
  const estado = { llamadas: 0, liberar: () => {} };
  const liberado = new Promise<void>((r) => {
    estado.liberar = r;
  });
  const borrarParcial = async (ruta: string) => {
    estado.llamadas += 1;
    await liberado;
    await unlink(ruta);
  };
  return { estado, borrarParcial };
}

function armar(opciones: {
  borrarParcial?: (ruta: string) => Promise<void>;
  logger?: { warn: (...args: unknown[]) => void };
}) {
  const app = express();
  app.post(
    '/subir',
    crearSubidaMultiple({
      almacen: { rutaTemporal: (id) => path.join(carpeta, id) },
      adjuntoMaximoMb: 1,
      envioMaximoMb: 1,
      maximoArchivos: 3,
      antesDelPrimerArchivo: async () => {},
      ...opciones,
    }),
    (_req, res) => {
      res.status(201).json({});
    },
  );
  app.use(manejadorErrores());
  return app;
}

// Dos archivos válidos de 700 KiB: cada uno cabe, la suma pasa el máximo del envío (1 MiB) y el
// Content-Length (~1,4 MiB) queda bajo el umbral de la rama temprana (2 MiB): entra por multer.
const enviarSumaExcedida = (app: express.Express) =>
  request(app)
    .post('/subir')
    .field('codigo', 'x')
    .field('clave', 'y')
    .attach('archivos', Buffer.alloc(700 * 1024, 1), 'a.pdf')
    .attach('archivos', Buffer.alloc(700 * 1024, 2), 'b.pdf');

describe('el rechazo espera el borrado de los archivos parciales', () => {
  it('el 413 no sale mientras el borrado del parcial siga en curso, y sale al terminar sin nada en disco', async () => {
    const { estado, borrarParcial } = borradoControlado();
    const app = armar({ borrarParcial });
    let respondido = false;
    const respuesta = enviarSumaExcedida(app).then((r) => {
      respondido = true;
      return r;
    });

    await esperarA(() => estado.llamadas > 0);
    expect(estado.llamadas).toBe(1); // el parcial del segundo archivo
    // El borrado está detenido: aunque multer ya terminó lo suyo, la respuesta no debe salir. Un
    // fallo de esta prueba es determinista (la respuesta saldría en milisegundos); una espera corta
    // basta para distinguir los dos comportamientos.
    await pausa(300);
    expect(respondido).toBe(false);

    estado.liberar();
    const res = await respuesta;
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('un borrado que falla se avisa sin nombres de archivo y no impide el 413', async () => {
    const avisos: unknown[][] = [];
    const app = armar({
      borrarParcial: () =>
        Promise.reject(Object.assign(new Error('EACCES: ' + carpeta), { code: 'EACCES' })),
      logger: { warn: (...args) => avisos.push(args) },
    });
    const res = await enviarSumaExcedida(app);
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
    expect(avisos).toHaveLength(1);
    const texto = JSON.stringify(avisos[0]);
    expect(avisos[0]?.[0]).toEqual({ codigo: 'EACCES' });
    expect(texto).not.toContain(carpeta);
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); // ni el id del archivo
  });

  it('un archivo que ya no existe (ENOENT) no es un aviso', async () => {
    const avisos: unknown[][] = [];
    const app = armar({
      borrarParcial: () => Promise.reject(Object.assign(new Error('x'), { code: 'ENOENT' })),
      logger: { warn: (...args) => avisos.push(args) },
    });
    const res = await enviarSumaExcedida(app);
    expect(res.status).toBe(413);
    expect(avisos).toEqual([]);
  });
});
