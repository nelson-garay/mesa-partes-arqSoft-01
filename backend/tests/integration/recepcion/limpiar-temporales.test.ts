// T064 — Limpieza de temporales (research D10): borra archivo y fila de los adjuntos no usados con
// más de 2 h y las verificaciones vencidas hace más de 24 h; no toca los usados, los vigentes ni
// nada de documentos/.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { sesionDe, subirAdjuntoDerivacion } from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { LimpiarTemporalesUseCase } from '../../../src/modules/recepcion/application/limpiar-temporales.use-case.js';
import { PostgresAdjuntoRepository } from '../../../src/modules/recepcion/infrastructure/postgres-adjunto.repository.js';
import { PostgresVerificacionRepository } from '../../../src/modules/recepcion/infrastructure/postgres-verificacion.repository.js';
import { VolumenAlmacenDocumentos } from '../../../src/modules/recepcion/infrastructure/volumen-almacen-documentos.js';
import { tokenHashUnico } from '../soporte/token-hash.js';

let base: BaseDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let almacen: VolumenAlmacenDocumentos;
const HORA = 3_600_000;
const OPERADOR = '0193a5c2-0000-7000-8000-00000000c0de';
const ahora = () => new Date();

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  sistema = await iniciarAplicacionDePruebas(base, { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS });
  almacen = new VolumenAlmacenDocumentos(sistema.raizArchivos);
  await almacen.prepararDirectorios();
});
afterAll(async () => {
  await sistema?.cerrar();
  await base?.cerrar();
});

/** Un adjunto temporal con su archivo; `creadoHaceHoras` desplaza su creación y vencimiento. */
async function adjunto(creadoHaceHoras: number, usado = false) {
  const id = randomUUID();
  const creado = new Date(Date.now() - creadoHaceHoras * HORA);
  await base.superusuario.query(
    `INSERT INTO recepcion.adjunto_temporal
       (id, usuario_id, clase, nombre_original, tipo_mime, tamano_bytes, sha256, creado_en, expira_en, usado_en)
     VALUES ($1, $2, 'DIGITALIZADO', 'a.pdf', 'application/pdf', 5, $3, $4, $5, $6)`,
    [
      id,
      OPERADOR,
      Buffer.alloc(32, 1),
      creado,
      new Date(creado.getTime() + 2 * HORA),
      usado ? creado : null,
    ],
  );
  await writeFile(almacen.rutaTemporal(id), 'datos');
  return id;
}

const fila = async (tabla: string, id: string) =>
  (await base.superusuario.query(`SELECT 1 FROM recepcion.${tabla} WHERE id = $1`, [id])).rowCount;

async function verificacion(codigoExpiraHace: number, tokenExpiraHace: number | null) {
  const id = randomUUID();
  const t = (h: number) => new Date(Date.now() - h * HORA);
  await base.superusuario.query(
    `INSERT INTO recepcion.verificacion_correo
       (id, correo, codigo_hmac, creada_en, codigo_expira_en, confirmada_en, token_hash, token_expira_en, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '198.51.100.1')`,
    [
      id,
      `v.${id}@correo.pe`,
      Buffer.alloc(32, 2),
      t(codigoExpiraHace + 1),
      t(codigoExpiraHace),
      tokenExpiraHace === null ? null : t(tokenExpiraHace + 1),
      tokenExpiraHace === null ? null : tokenHashUnico(),
      tokenExpiraHace === null ? null : t(tokenExpiraHace),
    ],
  );
  return id;
}

test('borra archivo y fila de los adjuntos no usados y vencidos; respeta los usados y los vigentes', async () => {
  const viejo = await adjunto(3);
  const vigente = await adjunto(1);
  const usado = await adjunto(5, true);

  const limpiar = new LimpiarTemporalesUseCase({
    adjuntos: new PostgresAdjuntoRepository(base.app),
    verificaciones: new PostgresVerificacionRepository(base.app),
    almacen,
    reloj: { ahora },
    uow: sistema.modulos.uow,
    logger: { error: () => undefined },
  });
  const resultado = await limpiar.ejecutar();
  expect(resultado.adjuntosBorrados).toBeGreaterThanOrEqual(1);

  expect(existsSync(almacen.rutaTemporal(viejo))).toBe(false);
  expect(await fila('adjunto_temporal', viejo)).toBe(0);
  expect(existsSync(almacen.rutaTemporal(vigente))).toBe(true);
  expect(await fila('adjunto_temporal', vigente)).toBe(1);
  expect(await fila('adjunto_temporal', usado)).toBe(1);
});

test('borra las verificaciones vencidas hace más de 24 h y respeta las vigentes', async () => {
  const vencida = await verificacion(30, null);
  const confirmadaVieja = await verificacion(30, 29);
  const reciente = await verificacion(1, null);
  const conTokenVigente = await verificacion(2, -1);

  const limpiar = new LimpiarTemporalesUseCase({
    adjuntos: new PostgresAdjuntoRepository(base.app),
    verificaciones: new PostgresVerificacionRepository(base.app),
    almacen,
    reloj: { ahora },
    uow: sistema.modulos.uow,
    logger: { error: () => undefined },
  });
  const resultado = await limpiar.ejecutar();
  expect(resultado.verificacionesBorradas).toBeGreaterThanOrEqual(2);
  expect(await fila('verificacion_correo', vencida)).toBe(0);
  expect(await fila('verificacion_correo', confirmadaVieja)).toBe(0);
  expect(await fila('verificacion_correo', reciente)).toBe(1);
  expect(await fila('verificacion_correo', conTokenVigente)).toBe(1);
});

test('no toca nada de documentos/', async () => {
  const carpeta = path.join(sistema.raizArchivos, 'documentos', '2026', '03');
  await mkdir(carpeta, { recursive: true });
  const archivo = path.join(carpeta, randomUUID());
  await writeFile(archivo, 'documento definitivo');
  await adjunto(4);
  await new LimpiarTemporalesUseCase({
    adjuntos: new PostgresAdjuntoRepository(base.app),
    verificaciones: new PostgresVerificacionRepository(base.app),
    almacen,
    reloj: { ahora },
    uow: sistema.modulos.uow,
    logger: { error: () => undefined },
  }).ejecutar();
  expect(existsSync(archivo)).toBe(true);
});

test('un archivo que ya no está no impide borrar la fila', async () => {
  const id = await adjunto(3);
  const { rm } = await import('node:fs/promises');
  await rm(almacen.rutaTemporal(id));
  await new LimpiarTemporalesUseCase({
    adjuntos: new PostgresAdjuntoRepository(base.app),
    verificaciones: new PostgresVerificacionRepository(base.app),
    almacen,
    reloj: { ahora },
    uow: sistema.modulos.uow,
    logger: { error: () => undefined },
  }).ejecutar();
  expect(await fila('adjunto_temporal', id)).toBe(0);
});

test('limpia también los temporales de POST /derivacion/adjuntos y respeta los usados (003)', async () => {
  const usuario = await sesionDe(base, sistema.app, 'USUARIO_AREA');
  const subir = async () => {
    const res = await subirAdjuntoDerivacion(usuario, await pdfValido(randomUUID()));
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const vencido = await subir();
  const usado = await subir();
  await base.superusuario.query(
    `UPDATE recepcion.adjunto_temporal
        SET creado_en = now() - interval '5 hours', expira_en = now() - interval '3 hours',
            usado_en = CASE WHEN id = $2 THEN now() - interval '4 hours' END
      WHERE id IN ($1, $2)`,
    [vencido, usado],
  );

  await new LimpiarTemporalesUseCase({
    adjuntos: new PostgresAdjuntoRepository(base.app),
    verificaciones: new PostgresVerificacionRepository(base.app),
    almacen,
    reloj: { ahora },
    uow: sistema.modulos.uow,
    logger: { error: () => undefined },
  }).ejecutar();

  expect(existsSync(almacen.rutaTemporal(vencido))).toBe(false);
  expect(await fila('adjunto_temporal', vencido)).toBe(0);
  expect(await fila('adjunto_temporal', usado)).toBe(1);
});
