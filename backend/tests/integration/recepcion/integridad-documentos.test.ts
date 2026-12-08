// T096 — Integridad de los documentos (FR-009, research D2): la descarga comprueba la huella ANTES
// de enviar el primer byte; un archivo alterado o borrado → 500 DOCUMENTO_ALTERADO sin contenido y con
// evento; la verificación reporta alterados, faltantes y huérfanos, y NUNCA borra.
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual, type IngresoVirtual } from '../soporte/ingreso-virtual.js';
import { descargarDocumento, sesionDe, type SesionDePersonal } from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let integro: IngresoVirtual;
let alterado: IngresoVirtual;
let borrado: IngresoVirtual;

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;

const rutaDe = async (documentoId: string) =>
  (await filas('SELECT ruta FROM recepcion.documento WHERE id = $1', [documentoId]))[0]!
    .ruta as string;
const enDisco = (ruta: string) => path.join(sistema.raizArchivos, ruta);

async function conPermiso<T>(archivo: string, fn: () => Promise<T>): Promise<T> {
  // Los documentos quedan de solo lectura (D2): la prueba lo cambia "por fuera", como un intruso.
  await chmod(archivo, 0o644).catch(() => undefined);
  await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
  return fn();
}

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit();
  sistema = await iniciarAplicacionDePruebas(
    base,
    {
      SMTP_SERVIDOR: mailpit.smtp.servidor,
      SMTP_PUERTO: String(mailpit.smtp.puerto),
      CORREO_REMITENTE: 'mesa-partes@pruebas.local',
      AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS,
    },
    { tareas: true },
  );
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  const c = { app: sistema.app, mailpit };
  integro = await presentarVirtual(c, tipo.tipoId, 'integro@correo.pe');
  alterado = await presentarVirtual(c, tipo.tipoId, 'alterado@correo.pe');
  borrado = await presentarVirtual(c, tipo.tipoId, 'borrado@correo.pe');
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

const eventosDe = (accion: string, expedienteId: string) =>
  filas(`SELECT detalle FROM historial.evento WHERE accion = $1 AND entidad_id = $2`, [
    accion,
    expedienteId,
  ]);

describe('la descarga comprueba la huella', () => {
  test('un documento íntegro: mismos bytes, Digest correcto y DOCUMENTO_DESCARGADO', async () => {
    const res = await descargarDocumento(operador, integro.id, integro.documentoId);
    expect(res.status).toBe(200);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect((res.body as Buffer).equals(integro.contenido)).toBe(true);
    const [{ sha256 }] = await filas('SELECT sha256 FROM recepcion.documento WHERE id = $1', [
      integro.documentoId,
    ]);
    expect(res.headers.digest).toBe(`sha-256=${(sha256 as Buffer).toString('base64')}`);
    expect(await eventosDe('DOCUMENTO_DESCARGADO', integro.id)).toHaveLength(1);
  });

  test('una copia alterada: 500 DOCUMENTO_ALTERADO, ningún byte del archivo y el evento queda', async () => {
    const archivo = enDisco(await rutaDe(alterado.documentoId));
    const original = await readFile(archivo);
    await conPermiso(archivo, () =>
      writeFile(archivo, Buffer.concat([original, Buffer.from('X')])),
    );

    const res = await descargarDocumento(operador, alterado.id, alterado.documentoId);
    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ codigo: 'DOCUMENTO_ALTERADO' });
    // El cuerpo es un problema pequeño: no hay nada del PDF.
    const texto = JSON.stringify(res.body);
    expect(texto).not.toContain('%PDF');
    expect(texto.length).toBeLessThan(1000);
    expect(res.headers.digest).toBeUndefined();
    expect(res.headers['content-disposition']).toBeUndefined();

    const eventos = await eventosDe('DOCUMENTO_ALTERADO', alterado.id);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.detalle).toMatchObject({
      documentoId: alterado.documentoId,
      faltante: false,
    });
    expect(await eventosDe('DOCUMENTO_DESCARGADO', alterado.id)).toHaveLength(0);
  });

  test('un archivo borrado: 500 y el evento lo marca como faltante', async () => {
    const archivo = enDisco(await rutaDe(borrado.documentoId));
    await conPermiso(archivo, () => rm(archivo, { force: true }));
    const res = await descargarDocumento(operador, borrado.id, borrado.documentoId);
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ codigo: 'DOCUMENTO_ALTERADO' });
    const eventos = await eventosDe('DOCUMENTO_ALTERADO', borrado.id);
    expect(eventos[0]!.detalle).toMatchObject({ faltante: true });
  });

  test('un documento de otro expediente → 404', async () => {
    const res = await descargarDocumento(operador, integro.id, alterado.documentoId);
    expect(res.status).toBe(404);
  });
});

describe('verificarDocumentos()', () => {
  test('reporta el alterado, el faltante y el huérfano, lo registra y no borra nada', async () => {
    const huerfano = 'documentos/2031/03/huerfano-sin-fila';
    await mkdir(path.dirname(enDisco(huerfano)), { recursive: true });
    await writeFile(enDisco(huerfano), 'sin fila en la base');

    const r = await sistema.modulos.recepcion.verificarDocumentos();
    const rutaAlterado = await rutaDe(alterado.documentoId);
    const rutaBorrado = await rutaDe(borrado.documentoId);
    expect(r.alterados).toEqual([rutaAlterado]);
    expect(r.faltantes).toEqual([rutaBorrado]);
    expect(r.huerfanos).toEqual([huerfano]);
    expect(r.verificados).toBeGreaterThanOrEqual(3);

    const eventos = await filas(
      `SELECT actor_tipo, detalle FROM historial.evento WHERE accion = 'DOCUMENTOS_VERIFICADOS'`,
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.actor_tipo).toBe('SISTEMA');
    expect(eventos[0]!.detalle).toMatchObject({
      alterados: [rutaAlterado],
      faltantes: [rutaBorrado],
      huerfanos: [huerfano],
    });

    // Nunca borra: el huérfano y el alterado siguen en el disco.
    expect((await stat(enDisco(huerfano))).isFile()).toBe(true);
    expect((await stat(enDisco(rutaAlterado))).isFile()).toBe(true);
  });
});
