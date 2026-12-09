// Defecto de la historia 2 de la 003 encontrado por la integración: un área no podía descargar los
// documentos de un expediente ya derivado (403 DOCUMENTOS_NO_DISPONIBLES, la regla de Mesa de
// Partes). Se prueba el módulo de Recepción ya armado (API pública y ruta HTTP), con la base de
// datos y el historial simulados y el volumen en una carpeta temporal.
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type RequestHandler } from 'express';
import pino from 'pino';
import request from 'supertest';
import {
  crearModuloRecepcion,
  type DependenciasRecepcion,
  type ModuloRecepcion,
} from '../../../src/modules/recepcion/index.js';
import { cargarConfig } from '../../../src/shared/config.js';
import { DocumentoAlteradoError } from '../../../src/shared/errores.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';
import {
  contextoPeticion,
  ejecutarConContexto,
  fijarUsuarioActual,
} from '../../../src/shared/http/sesion.js';

const EXPEDIENTE = '0192f0c0-0000-7000-8000-000000000001';
const DOCUMENTO = '0192f0c0-0000-7000-8000-0000000000d1';
const DERIVACION = '0192f0c0-0000-7000-8000-0000000000b1';
const RUTA = `documentos/2026/03/${DOCUMENTO}`;
const CONTENIDO = Buffer.from('%PDF-1.4 contenido');

const usuario = (rol: 'USUARIO_AREA' | 'OPERADOR_MESA_PARTES') => ({
  id: '0192f0c0-0000-7000-8000-0000000000a3',
  nombreUsuario: 'persona.uno',
  rol,
  areaId: '0192f0c0-0000-7000-8000-0000000000c2',
  areaNombre: 'Un área',
  nombreCompleto: 'Persona Uno',
  debeCambiarContrasena: false,
  sesionId: 'sesion-de-prueba',
});

interface Evento {
  accion: string;
  detalle: Record<string, unknown>;
}

let raiz: string;
let modulo: ModuloRecepcion;
const eventos: Evento[] = [];

/** El documento de un expediente que YA fue derivado. */
const fila = {
  id: DOCUMENTO,
  expediente_id: EXPEDIENTE,
  codigo: 'EXP-2026-000001',
  clase: 'SOLICITUD',
  nombre_original: 'solicitud.pdf',
  tipo_mime: 'application/pdf',
  sha256: createHash('sha256').update(CONTENIDO).digest(),
  ruta: RUTA,
  derivado_en: new Date('2026-03-02T15:00:00Z'),
};

const escribir = async (contenido: Buffer) => {
  const archivo = path.join(raiz, ...RUTA.split('/'));
  await mkdir(path.dirname(archivo), { recursive: true });
  await writeFile(archivo, contenido);
};

beforeAll(async () => {
  raiz = await mkdtemp(path.join(os.tmpdir(), 'descarga-area-'));
  const config = cargarConfig({
    DB_APP_PASSWORD: 'x',
    SECRETO_VERIFICACION: randomBytes(32).toString('base64'),
    CLAVE_CIFRADO_NOTIFICACIONES: randomBytes(32).toString('base64'),
    AVISO_DATOS_RUTA: path.resolve('config/aviso-finalidad-datos.txt'),
  });
  modulo = await crearModuloRecepcion({
    pool: { query: async () => ({ rows: [fila] }) },
    uow: { ejecutar: (fn: () => Promise<unknown>) => fn() },
    historial: { registrarEvento: async (e: Evento) => void eventos.push(e) },
    catalogo: {},
    notificaciones: {},
    usuarios: {},
    config: config.recepcion,
    argon2: { memoriaKib: 8, iteraciones: 1 },
    logger: pino({ level: 'silent' }),
    raizArchivos: raiz,
    requerirRol: () => ((_req, _res, next) => next()) as RequestHandler,
    // Nadie tiene una derivación vigente: lo que decide Mesa de Partes.
    accesoDocumentos: { tieneDerivacionVigente: async () => false },
    documentosExternos: { todosLosDocumentos: async () => [] },
  } as unknown as DependenciasRecepcion);
});

beforeEach(async () => {
  eventos.length = 0;
  await escribir(CONTENIDO);
});

afterAll(async () => {
  await rm(raiz, { recursive: true, force: true });
});

const descargarDesdeArea = () =>
  ejecutarConContexto({}, () => {
    fijarUsuarioActual(usuario('USUARIO_AREA'));
    return modulo.documentos.descargarYaAutorizado({
      expedienteId: EXPEDIENTE,
      documentoId: DOCUMENTO,
      origen: 'DERIVACION',
      derivacionIds: [DERIVACION],
    });
  });

test('un área descarga un documento de un expediente derivado, con su evento', async () => {
  const r = await descargarDesdeArea();
  expect(r.contenido.equals(CONTENIDO)).toBe(true);
  expect(eventos).toMatchObject([
    {
      accion: 'DOCUMENTO_DESCARGADO',
      detalle: { documentoId: DOCUMENTO, origen: 'DERIVACION', derivacionIds: [DERIVACION] },
    },
  ]);
});

test('desde un área también se comprueba la huella: DOCUMENTO_ALTERADO y nada se entrega', async () => {
  await escribir(Buffer.concat([CONTENIDO, Buffer.from('X')]));
  await expect(descargarDesdeArea()).rejects.toThrow(DocumentoAlteradoError);
  expect(eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_ALTERADO']);
});

test('la ruta de Mesa de Partes sigue negando la descarga de un expediente derivado', async () => {
  const app = express();
  app.use(contextoPeticion(), (req, _res, next) => {
    const operador = usuario('OPERADOR_MESA_PARTES');
    req.usuario = operador;
    fijarUsuarioActual(operador);
    next();
  });
  app.use(modulo.rutas, manejadorErrores());

  const res = await request(app).get(
    `/recepcion/expedientes/${EXPEDIENTE}/documentos/${DOCUMENTO}`,
  );

  expect(res.status).toBe(403);
  expect(res.body.codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
  expect(eventos).toMatchObject([
    { accion: 'ACCESO_DENEGADO', detalle: { motivo: 'DOCUMENTOS_NO_DISPONIBLES' } },
  ]);
});
