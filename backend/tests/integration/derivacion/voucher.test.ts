// T172 — Voucher (FR-013, research D5): solo el área de atención lo ve y lo descarga, junto con la
// constancia "recibido sin voucher". Un área de conocimiento no los ve; la descarga del voucher
// responde 403 VOUCHER_SOLO_ATENCION con ACCESO_DENEGADO y sin DOCUMENTO_DESCARGADO, y sus demás
// documentos sí se descargan.
import {
  crearArea,
  descargarDocumentoArea,
  expedienteParaArea,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let atencion: SesionDePersonal;
let conocimiento: SesionDePersonal;
let areaAtencion: string;
let areaConocimiento: string;

const clases = (body: { documentos: Array<{ clase: string }> }) =>
  body.documentos.map((d) => d.clase).sort();

const eventos = (accion: string, expedienteId: string, actor: string) =>
  e.filas(
    `SELECT detalle FROM historial.evento
      WHERE accion = $1 AND entidad_id = $2 AND actor_nombre_usuario = $3`,
    [accion, expedienteId, actor],
  );

beforeAll(async () => {
  e = await iniciarEscenario();
  areaAtencion = await crearArea(e.base);
  areaConocimiento = await crearArea(e.base);
  atencion = await e.personalDe(areaAtencion);
  conocimiento = await e.personalDe(areaConocimiento);
});
afterAll(async () => {
  await e?.cerrar();
});

test('atención ve y descarga el voucher', async () => {
  const ingreso = await e.ingresoConVoucher();
  await e.derivarA(ingreso.id, areaAtencion, 'ATENCION');
  const detalle = await expedienteParaArea(atencion, ingreso.id);
  expect(detalle.status).toBe(200);
  expect(clases(detalle.body)).toEqual(['DIGITALIZADO', 'VOUCHER']);
  expect(detalle.body.sinVoucher).toBe(false);
  const res = await descargarDocumentoArea(atencion, ingreso.id, ingreso.documentos.VOUCHER!);
  expect(res.status).toBe(200);
  expect(await eventos('DOCUMENTO_DESCARGADO', ingreso.id, atencion.nombreUsuario)).toHaveLength(1);
});

test('atención ve la constancia "recibido sin voucher"; conocimiento no', async () => {
  // Con la historia 1 un ingreso se deriva una sola vez: un expediente para cada finalidad.
  const paraAtender = await e.ingresoSinVoucher();
  const paraConocer = await e.ingresoSinVoucher();
  await e.derivarA(paraAtender.id, areaAtencion, 'ATENCION');
  await e.derivarA(paraConocer.id, areaConocimiento, 'CONOCIMIENTO');
  expect((await expedienteParaArea(atencion, paraAtender.id)).body.sinVoucher).toBe(true);
  expect((await expedienteParaArea(conocimiento, paraConocer.id)).body).not.toHaveProperty(
    'sinVoucher',
  );
});

test('conocimiento no ve el voucher, su descarga es 403 VOUCHER_SOLO_ATENCION y lo demás sí se descarga', async () => {
  const ingreso = await e.ingresoConVoucher();
  await e.derivarA(ingreso.id, areaConocimiento, 'CONOCIMIENTO');

  const detalle = await expedienteParaArea(conocimiento, ingreso.id);
  expect(detalle.status).toBe(200);
  expect(clases(detalle.body)).toEqual(['DIGITALIZADO']);
  expect(detalle.body).not.toHaveProperty('sinVoucher');

  const voucher = await descargarDocumentoArea(
    conocimiento,
    ingreso.id,
    ingreso.documentos.VOUCHER!,
  );
  expect(voucher.status).toBe(403);
  expect(voucher.body.codigo).toBe('VOUCHER_SOLO_ATENCION');
  const denegados = await eventos('ACCESO_DENEGADO', ingreso.id, conocimiento.nombreUsuario);
  expect(denegados.map((d) => (d.detalle as { motivo: string }).motivo)).toEqual([
    'VOUCHER_SOLO_ATENCION',
  ]);
  expect(await eventos('DOCUMENTO_DESCARGADO', ingreso.id, conocimiento.nombreUsuario)).toEqual([]);

  const otro = await descargarDocumentoArea(
    conocimiento,
    ingreso.id,
    ingreso.documentos.DIGITALIZADO!,
  );
  expect(otro.status).toBe(200);
});
