// T091 — Recepción y acceso desde un área (H2-E2 a H2-E5, FR-011, FR-026, FR-028; ADR-015): la
// consulta y la descarga quedan con origen DERIVACION; otra área y el administrador reciben 403 con
// ACCESO_DENEGADO; una huella alterada no entrega nada. El voucher tiene su propia prueba (T172).
import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  bandejaArea,
  confirmarRecepcion,
  crearArea,
  descargarDocumentoArea,
  descargarDocumentoDerivacion,
  expedienteParaArea,
  sesionDe,
  subirAdjuntoDerivacion,
  verDerivacion,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let area: string;
let usuario: SesionDePersonal;
let ajeno: SesionDePersonal;

const eventos = (accion: string, expedienteId: string) =>
  e.filas(
    `SELECT detalle, actor_nombre_usuario FROM historial.evento
      WHERE accion = $1 AND entidad_id = $2 ORDER BY secuencia`,
    [accion, expedienteId],
  );

beforeAll(async () => {
  e = await iniciarEscenario();
  area = await crearArea(e.base);
  usuario = await e.personalDe(area);
  ajeno = await e.personalDe(await crearArea(e.base));
});
afterAll(async () => {
  await e?.cerrar();
});

test('abrir y descargar con una derivación vigente queda auditado con origen DERIVACION (H2-E2)', async () => {
  const ingreso = await e.ingresoRegistrado();
  const { derivacionId } = await e.derivarA(ingreso.id, area);

  const detalle = await expedienteParaArea(usuario, ingreso.id);
  expect(detalle.status).toBe(200);
  expect(detalle.body).toMatchObject({
    expedienteId: ingreso.id,
    codigo: ingreso.codigo,
    administrado: { nombres: 'Luis', apellidos: 'Huamán Torres' },
    derivacionesVigentes: [{ id: derivacionId, estado: 'PENDIENTE_RECEPCION' }],
  });
  expect(detalle.body).not.toHaveProperty('claveConsultaHash');
  const [consulta] = await eventos('EXPEDIENTE_CONSULTADO', ingreso.id);
  expect(consulta).toMatchObject({
    actor_nombre_usuario: usuario.nombreUsuario,
    detalle: { origen: 'DERIVACION', derivacionIds: [derivacionId] },
  });

  const archivo = await descargarDocumentoArea(
    usuario,
    ingreso.id,
    ingreso.documentos.DIGITALIZADO!,
  );
  expect(archivo.status).toBe(200);
  expect(Buffer.isBuffer(archivo.body)).toBe(true);
  const [descarga] = await eventos('DOCUMENTO_DESCARGADO', ingreso.id);
  expect(descarga).toMatchObject({
    actor_nombre_usuario: usuario.nombreUsuario,
    detalle: { origen: 'DERIVACION', documentoId: ingreso.documentos.DIGITALIZADO },
  });
});

test('confirmar la recepción guarda quién y cuándo, con su evento (H2-E3, FR-011)', async () => {
  const id = await e.ingreso();
  const { derivacionId } = await e.derivarA(id, area);
  const res = await confirmarRecepcion(usuario, derivacionId);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ estado: 'RECIBIDA', recibida: { por: usuario.nombreUsuario } });
  const [fila] = await e.filas(
    'SELECT estado, recibida_por, recibida_en FROM derivacion.derivacion WHERE id = $1',
    [derivacionId],
  );
  expect(fila).toMatchObject({ estado: 'RECIBIDA', recibida_por: usuario.usuarioId });
  expect(fila!.recibida_en).toBeInstanceOf(Date);
  const [evento] = await eventos('DERIVACION_RECIBIDA', id);
  expect(evento).toMatchObject({
    actor_nombre_usuario: usuario.nombreUsuario,
    detalle: { derivacionId, areaId: area },
  });

  // H2-E4: una segunda confirmación no crea nada y dice el estado actual.
  const otra = await confirmarRecepcion(usuario, derivacionId);
  expect(otra.status).toBe(409);
  expect(otra.body.estadoActual).toBe('RECIBIDA');
  expect(await eventos('DERIVACION_RECIBIDA', id)).toHaveLength(1);
});

test('otra área no ve, no confirma ni descarga, y cada intento queda registrado (H2-E5)', async () => {
  const ingreso = await e.ingresoRegistrado();
  const documento = await subirAdjuntoDerivacion(e.operador, await pdfValido('proveído'));
  const { derivacionId, operacionId } = await e.derivarA(ingreso.id, area, 'ATENCION', {
    documentoTemporalId: documento.body.id,
  });

  expect((await bandejaArea(ajeno)).body.elementos).toEqual([]);
  const intentos = [
    await verDerivacion(ajeno, derivacionId),
    await confirmarRecepcion(ajeno, derivacionId),
    await expedienteParaArea(ajeno, ingreso.id),
    await descargarDocumentoArea(ajeno, ingreso.id, ingreso.documentos.DIGITALIZADO!),
    await descargarDocumentoDerivacion(ajeno, operacionId),
  ];
  expect(intentos.map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
  const denegados = await eventos('ACCESO_DENEGADO', ingreso.id);
  expect(denegados).toHaveLength(5);
  expect(denegados.every((d) => d.actor_nombre_usuario === ajeno.nombreUsuario)).toBe(true);
  expect(await eventos('DOCUMENTO_DESCARGADO', ingreso.id)).toEqual([]);
  expect(await eventos('EXPEDIENTE_CONSULTADO', ingreso.id)).toEqual([]);
  const [fila] = await e.filas('SELECT estado FROM derivacion.derivacion WHERE id = $1', [
    derivacionId,
  ]);
  expect(fila!.estado).toBe('PENDIENTE_RECEPCION');

  // El área de destino sí descarga el documento de derivación, con su evento.
  const propio = await descargarDocumentoDerivacion(usuario, operacionId);
  expect(propio.status).toBe(200);
  const [descarga] = await eventos('DOCUMENTO_DESCARGADO', ingreso.id);
  expect(descarga!.detalle).toMatchObject({ origen: 'DERIVACION', operacionId });
});

test('el administrador del sistema recibe 403 en las rutas del área (FR-001, QS-24)', async () => {
  const admin = await sesionDe(e.base, e.sistema.app, 'ADMINISTRADOR_SISTEMA');
  const res = await bandejaArea(admin);
  expect(res.status).toBe(403);
  const [fila] = await e.filas(
    `SELECT 1 FROM historial.evento
      WHERE accion = 'ACCESO_DENEGADO' AND actor_nombre_usuario = $1`,
    [admin.nombreUsuario],
  );
  expect(fila).toBeDefined();
});

test('un documento alterado responde 500 DOCUMENTO_ALTERADO sin entregar nada', async () => {
  const ingreso = await e.ingresoRegistrado();
  await e.derivarA(ingreso.id, area);
  const [fila] = await e.filas('SELECT ruta FROM recepcion.documento WHERE id = $1', [
    ingreso.documentos.DIGITALIZADO,
  ]);
  const archivo = path.join(e.sistema.raizArchivos, fila!.ruta as string);
  const original = await readFile(archivo);
  await chmod(archivo, 0o644).catch(() => undefined);
  await chmod(path.dirname(archivo), 0o755).catch(() => undefined);
  await writeFile(archivo, Buffer.concat([original, Buffer.from('X')]));

  const res = await descargarDocumentoArea(usuario, ingreso.id, ingreso.documentos.DIGITALIZADO!);
  expect(res.status).toBe(500);
  expect(res.body).toMatchObject({ codigo: 'DOCUMENTO_ALTERADO' });
  expect(res.headers['content-disposition']).toBeUndefined();
  expect(await eventos('DOCUMENTO_ALTERADO', ingreso.id)).toHaveLength(1);
  expect(await eventos('DOCUMENTO_DESCARGADO', ingreso.id)).toEqual([]);
});
