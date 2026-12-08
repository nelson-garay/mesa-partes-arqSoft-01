// T034 — Registro común a los dos canales con la base real (research D2, D3, D4, D5, D13;
// FR-013, FR-018, FR-027; data-model.md › expediente.clave_idempotencia,
// expediente.clave_consulta_hash, expediente.condiciones).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pino } from 'pino';
import {
  RegistrarExpediente,
  type SolicitudRegistro,
} from '../../../src/modules/recepcion/application/registrar-expediente.js';
import type { GeneradorCargo } from '../../../src/modules/recepcion/domain/generador-cargo.port.js';
import { CalculadoraFechaPresentacion } from '../../../src/modules/recepcion/domain/fecha-presentacion.js';
import { Argon2HashClave } from '../../../src/modules/recepcion/infrastructure/argon2-hash-clave.js';
import { CargoPdf } from '../../../src/modules/recepcion/infrastructure/cargo-pdf.js';
import { CatalogoAdapter } from '../../../src/modules/recepcion/infrastructure/catalogo.adapter.js';
import { HistorialAdapter } from '../../../src/modules/recepcion/infrastructure/historial.adapter.js';
import { NotificacionesAdapter } from '../../../src/modules/recepcion/infrastructure/notificaciones.adapter.js';
import { mensajeCargo } from '../../../src/modules/recepcion/infrastructure/plantillas-correo.js';
import { PostgresAdjuntoRepository } from '../../../src/modules/recepcion/infrastructure/postgres-adjunto.repository.js';
import { PostgresExpedienteRepository } from '../../../src/modules/recepcion/infrastructure/postgres-expediente.repository.js';
import { VolumenAlmacenDocumentos } from '../../../src/modules/recepcion/infrastructure/volumen-almacen-documentos.js';
import type { UnidadDeTrabajo } from '../../../src/shared/db/unidad-de-trabajo.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let almacen: VolumenAlmacenDocumentos;
let gratuito: TipoDePrueba;
let conCosto: TipoDePrueba;
const OPERADOR = '0193a5c2-0000-7000-8000-00000000c0de';
const actor = {
  tipo: 'USUARIO' as const,
  id: OPERADOR,
  nombreUsuario: 'operador.mp',
  rol: 'OPERADOR_MESA_PARTES',
  areaId: '0193a5c2-0000-7000-8000-00000000a7ea',
  areaNombre: 'Mesa de Partes',
};

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit();
  sistema = await iniciarAplicacionDePruebas(
    base,
    {
      SMTP_SERVIDOR: mailpit.smtp.servidor,
      SMTP_PUERTO: String(mailpit.smtp.puerto),
      CORREO_REMITENTE: 'mesa-partes@pruebas.local',
    },
    { tareas: true },
  );
  almacen = new VolumenAlmacenDocumentos(sistema.raizArchivos);
  await almacen.prepararDirectorios();
  gratuito = await crearTipoDePrueba(base, { costo: '0' });
  conCosto = await crearTipoDePrueba(base, { costo: '15.00' });
});
afterAll(async () => {
  await sistema.cerrar();
  await mailpit.detener();
  await base.cerrar();
});

/** Espía de la unidad de trabajo y del hash, para comprobar el ORDEN del registro (research D4). */
function crearRegistrador(opciones: { generador?: GeneradorCargo; orden?: string[] } = {}) {
  const orden = opciones.orden ?? [];
  const uow: UnidadDeTrabajo = {
    ejecutar: (fn) => {
      orden.push('BEGIN');
      return sistema.modulos.uow.ejecutar(fn);
    },
    despuesDeConfirmar: (a) => sistema.modulos.uow.despuesDeConfirmar(a),
  };
  const hash = new Argon2HashClave({ memoriaKib: 8192, iteraciones: 1 });
  const hashClave = {
    calcular: async (clave: string) => {
      orden.push('HASH');
      return hash.calcular(clave);
    },
    verificar: (h: string, c: string) => hash.verificar(h, c),
  };
  return new RegistrarExpediente({
    expedientes: new PostgresExpedienteRepository(base.app),
    adjuntos: new PostgresAdjuntoRepository(base.app),
    almacen,
    catalogo: new CatalogoAdapter(sistema.modulos.administracion.catalogo),
    notificador: new NotificacionesAdapter(sistema.modulos.notificaciones),
    historial: new HistorialAdapter(sistema.modulos.historial),
    hashClave,
    generadorCargo: opciones.generador ?? new CargoPdf(),
    calculadora: new CalculadoraFechaPresentacion('MISMA_FECHA', {
      horario: { dias: [1, 2, 3, 4, 5], inicio: '08:00', fin: '16:00' },
      esNoHabil: () => false,
    }),
    mensajeCargo,
    reloj: { ahora: () => new Date() },
    uow,
    logger: pino({ level: 'silent' }),
    config: {
      codigoFormato: 'EXP-{AAAA}-{NNNNNN}',
      envioMaximoBytes: 30 * 1024 * 1024,
      institucion: 'IES Público Manuel Antonio Hierro Pozo',
    },
  });
}

/** Sube un adjunto temporal del operador (archivo en temporal/ y fila en adjunto_temporal). */
async function adjunto(clase: 'DIGITALIZADO' | 'VOUCHER' = 'DIGITALIZADO', usuarioId = OPERADOR) {
  const contenido = await pdfValido(`Documento ${randomUUID()}`);
  const repo = new PostgresAdjuntoRepository(base.app);
  const creado = await repo.crear({
    dueno: { tipo: 'USUARIO', id: usuarioId },
    clase,
    nombreOriginal: `${clase.toLowerCase()}.pdf`,
    tipoMime: 'application/pdf',
    tamanoBytes: contenido.length,
    sha256: (await import('node:crypto')).createHash('sha256').update(contenido).digest(),
    expiraEn: new Date(Date.now() + 7_200_000),
  });
  await writeFile(almacen.rutaTemporal(creado.id), contenido);
  return creado.id;
}

const solicitud = async (cambios: Partial<SolicitudRegistro> = {}): Promise<SolicitudRegistro> => ({
  canal: 'PRESENCIAL',
  claveIdempotencia: randomUUID(),
  objeto: { tipoTramiteId: gratuito.tipoId },
  administrado: {
    tipoDocumento: 'DNI',
    numeroDocumento: '12345678',
    nombres: 'Ana',
    apellidos: 'Quispe Huamán',
  },
  correoVerificado: false,
  adjuntoIds: [await adjunto()],
  dueno: { tipo: 'USUARIO', id: OPERADOR },
  actor,
  registradoPor: OPERADOR,
  ...cambios,
});

const ultimoCorrelativo = async () =>
  (await base.superusuario.query('SELECT ultimo FROM recepcion.correlativo')).rows[0]?.ultimo ?? 0;
async function archivosEnDocumentos(): Promise<number> {
  const dir = path.join(sistema.raizArchivos, 'documentos');
  const entradas = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entradas.filter((e) => e.isFile()).length;
}

test('20 registros simultáneos: correlativos consecutivos, sin huecos ni repetidos', async () => {
  const registrar = crearRegistrador();
  const antes = await ultimoCorrelativo();
  const solicitudes = await Promise.all(Array.from({ length: 20 }, () => solicitud()));
  const resultados = await Promise.all(solicitudes.map((s) => registrar.ejecutar(s)));
  const correlativos = resultados.map((r) => r.expediente.correlativo).sort((a, b) => a - b);
  expect(correlativos).toEqual(Array.from({ length: 20 }, (_, i) => antes + i + 1));
  expect(new Set(resultados.map((r) => r.expediente.codigo)).size).toBe(20);
});

test('un registro que falla no consume número ni deja archivos en documentos/', async () => {
  const registrar = crearRegistrador();
  const antes = await ultimoCorrelativo();
  const archivosAntes = await archivosEnDocumentos();
  // Un adjunto de otro operador junto con uno propio: el propio llega a enlazarse antes del fallo.
  const ajeno = await adjunto('DIGITALIZADO', '0193a5c2-0000-7000-8000-0000000000ff');
  const propio = await adjunto();
  await expect(
    registrar.ejecutar(await solicitud({ adjuntoIds: [propio, ajeno] })),
  ).rejects.toMatchObject({
    codigo: 'ADJUNTO_NO_DISPONIBLE',
  });
  expect(await ultimoCorrelativo()).toBe(antes);
  expect(await archivosEnDocumentos()).toBe(archivosAntes);
});

test('tipo no ofrecible → TIPO_NO_OFRECIBLE, sin tocar el correlativo', async () => {
  const registrar = crearRegistrador();
  const inactivo = await crearTipoDePrueba(base);
  await base.superusuario.query(
    "UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1",
    [inactivo.tipoId],
  );
  const antes = await ultimoCorrelativo();
  await expect(
    registrar.ejecutar(await solicitud({ objeto: { tipoTramiteId: inactivo.tipoId } })),
  ).rejects.toMatchObject({
    codigo: 'TIPO_NO_OFRECIBLE',
  });
  expect(await ultimoCorrelativo()).toBe(antes);
});

test('idempotencia: la misma clave dos veces → un expediente; la segunda respuesta sin clave', async () => {
  const registrar = crearRegistrador();
  const s = await solicitud();
  const primero = await registrar.ejecutar(s);
  const segundo = await registrar.ejecutar({ ...s, adjuntoIds: [await adjunto()] });
  expect(primero.repetido).toBe(false);
  expect(primero.claveConsulta).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  expect(segundo).toMatchObject({ repetido: true, expediente: { id: primero.expediente.id } });
  expect(segundo.claveConsulta).toBeUndefined();
});

test('idempotencia en paralelo: un solo expediente', async () => {
  const registrar = crearRegistrador();
  const s = await solicitud();
  const otra = { ...s, adjuntoIds: [await adjunto()] };
  const [a, b] = await Promise.all([registrar.ejecutar(s), registrar.ejecutar(otra)]);
  expect(a.expediente.id).toBe(b.expediente.id);
  expect([a.repetido, b.repetido].sort()).toEqual([false, true]);
  const { rows } = await base.superusuario.query(
    'SELECT count(*)::int AS n FROM recepcion.expediente WHERE clave_idempotencia = $1',
    [s.claveIdempotencia],
  );
  expect(rows[0].n).toBe(1);
});

test('orden del registro: el hash de la clave se calcula ANTES de abrir la transacción', async () => {
  const orden: string[] = [];
  await crearRegistrador({ orden }).ejecutar(await solicitud());
  expect(orden.indexOf('HASH')).toBeLessThan(orden.indexOf('BEGIN'));
  expect(orden.indexOf('HASH')).toBeGreaterThanOrEqual(0);
});

test('condiciones congeladas por id y por copia (FR-018) y clave solo como Argon2id', async () => {
  const r = await crearRegistrador().ejecutar(
    await solicitud({
      objeto: { tipoTramiteId: conCosto.tipoId },
      adjuntoIds: [await adjunto(), await adjunto('VOUCHER')],
    }),
  );
  const { rows } = await base.superusuario.query(
    'SELECT * FROM recepcion.expediente WHERE id = $1',
    [r.expediente.id],
  );
  expect(rows[0]).toMatchObject({
    tipo_tramite_id: conCosto.tipoId,
    condicion_tipo_tramite_id: conCosto.condicionId,
    sin_voucher: false,
    condiciones: {
      nombreTipo: conCosto.nombre,
      numeroVersion: 1,
      costo: '15.00',
      areaDestinoId: conCosto.areaId,
    },
  });
  expect(rows[0].clave_consulta_hash).toMatch(/^\$argon2id\$/);
  expect(rows[0].clave_consulta_hash).not.toContain(r.claveConsulta);
  // Un cambio posterior del catálogo no altera el expediente.
  await base.superusuario.query(
    'UPDATE administracion.condicion_tipo_tramite SET costo = 99 WHERE id = $1',
    [conCosto.condicionId],
  );
  const despues = await base.superusuario.query(
    'SELECT condiciones FROM recepcion.expediente WHERE id = $1',
    [r.expediente.id],
  );
  expect(despues.rows[0].condiciones.costo).toBe('15.00');
  await base.superusuario.query(
    'UPDATE administracion.condicion_tipo_tramite SET costo = 15 WHERE id = $1',
    [conCosto.condicionId],
  );
});

test('presencial con costo y sin voucher: se recibe con sin_voucher (FR-012)', async () => {
  const r = await crearRegistrador().ejecutar(
    await solicitud({ objeto: { tipoTramiteId: conCosto.tipoId } }),
  );
  const { rows } = await base.superusuario.query(
    'SELECT sin_voucher FROM recepcion.expediente WHERE id = $1',
    [r.expediente.id],
  );
  expect(rows[0].sin_voucher).toBe(true);
});

test('con correo: programa el envío con el id generado antes y el correo lleva el PDF con la clave', async () => {
  const correo = `cargo.${Date.now()}@ejemplo.pe`;
  const r = await crearRegistrador().ejecutar(
    await solicitud({
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: '87654321',
        nombres: 'Luis',
        apellidos: 'Pérez',
        correo,
      },
    }),
  );
  const { rows } = await base.superusuario.query(
    "SELECT * FROM notificaciones.envio WHERE referencia_tipo = 'EXPEDIENTE' AND referencia_id = $1",
    [r.expediente.id],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    plantilla: 'CARGO_RECEPCION',
    incluye_clave: true,
    destinatario: correo,
  });
  const mensaje = await mailpit.esperarMensaje(correo);
  expect(mensaje.Subject).toContain(r.expediente.codigo);
  expect(mensaje.Text).toContain(r.claveConsulta!);
  const adjuntos = await mailpit.adjuntosDe(mensaje);
  expect(adjuntos).toHaveLength(1);
  expect(adjuntos[0]!.contenido.subarray(0, 5).toString()).toBe('%PDF-');
});

test('si el PDF del cargo falla, el expediente se registra igual y el correo va sin adjunto', async () => {
  const fallido: GeneradorCargo = { generar: () => Promise.reject(new Error('fuente rota')) };
  const correo = `sinpdf.${Date.now()}@ejemplo.pe`;
  const r = await crearRegistrador({ generador: fallido }).ejecutar(
    await solicitud({
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: '11223344',
        nombres: 'Rosa',
        apellidos: 'Lima',
        correo,
      },
    }),
  );
  expect(r.cargoPdf).toBeNull();
  const mensaje = await mailpit.esperarMensaje(correo);
  expect(mensaje.Attachments).toHaveLength(0);
  expect(mensaje.Text).toContain(r.expediente.codigo);
  const { rows } = await base.superusuario.query(
    "SELECT detalle FROM historial.evento WHERE accion = 'EXPEDIENTE_REGISTRADO' AND entidad_id = $1",
    [r.expediente.id],
  );
  expect(rows[0].detalle.cargoPdf).toBe('NO_GENERADO');
});

test('eventos: EXPEDIENTE_REGISTRADO y un DOCUMENTO_INCORPORADO por documento, sin la clave (FR-027)', async () => {
  const adjuntoIds = [await adjunto(), await adjunto()];
  const r = await crearRegistrador().ejecutar(await solicitud({ adjuntoIds }));
  const { rows } = await base.superusuario.query(
    "SELECT accion, actor_tipo, actor_rol, detalle FROM historial.evento WHERE entidad_tipo = 'EXPEDIENTE' AND entidad_id = $1 ORDER BY secuencia",
    [r.expediente.id],
  );
  expect(rows.map((e) => e.accion)).toEqual([
    'EXPEDIENTE_REGISTRADO',
    'DOCUMENTO_INCORPORADO',
    'DOCUMENTO_INCORPORADO',
  ]);
  expect(rows[0]).toMatchObject({ actor_tipo: 'USUARIO', actor_rol: 'OPERADOR_MESA_PARTES' });
  expect(rows[0].detalle).toMatchObject({ canal: 'PRESENCIAL', cargoPdf: 'GENERADO' });
  expect(JSON.stringify(rows)).not.toContain(r.claveConsulta);
  // Los adjuntos quedan usados y sus archivos temporales se borran después de confirmar.
  const temporales = await base.superusuario.query(
    'SELECT count(*)::int AS n FROM recepcion.adjunto_temporal WHERE usado_en IS NULL AND id = ANY($1)',
    [adjuntoIds],
  );
  expect(temporales.rows[0].n).toBe(0);
  for (const id of adjuntoIds) expect(existsSync(almacen.rutaTemporal(id))).toBe(false);
});

test('fuera del catálogo: clase y asunto, sin condiciones', async () => {
  const r = await crearRegistrador().ejecutar(
    await solicitud({
      objeto: { fueraDelCatalogo: { clase: 'OFICIO', asunto: 'Invitación a ceremonia' } },
    }),
  );
  const { rows } = await base.superusuario.query(
    'SELECT * FROM recepcion.expediente WHERE id = $1',
    [r.expediente.id],
  );
  expect(rows[0]).toMatchObject({
    tipo_tramite_id: null,
    condiciones: null,
    clase_documento: 'OFICIO',
    asunto: 'Invitación a ceremonia',
  });
});
