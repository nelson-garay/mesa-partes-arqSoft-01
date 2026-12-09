// T094 — Contrato de la bandeja del personal contra openapi/openapi.yaml: GET /recepcion/expedientes
// (con sus filtros), GET /recepcion/expedientes/{id}, la descarga (Digest y 500 DOCUMENTO_ALTERADO),
// POST …/revision y POST …/notificaciones/{envioId}/reenvio.
import { randomUUID } from 'node:crypto';
import { chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../integration/soporte/correo.js';
import { presentarVirtual, type IngresoVirtual } from '../integration/soporte/ingreso-virtual.js';
import { esperarA } from '../integration/soporte/notificaciones.js';
import {
  administradoPresencial,
  crearArea,
  derivar,
  descargarDocumento,
  detalleExpediente,
  listarBandeja,
  marcarRevisado,
  registrarPresencial,
  reenviarEnvio,
  sesionDe,
  subirAdjuntoPersonal,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../integration/soporte/portal.js';
import { pdfValido } from '../fixtures/archivos/fabrica.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let virtual: IngresoVirtual;
let otroVirtual: IngresoVirtual;

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);
const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit({ destinatariosPermitidos: '@permitido\\.pe$' });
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
  virtual = await presentarVirtual(c, tipo.tipoId, 'uno@permitido.pe');
  otroVirtual = await presentarVirtual(c, tipo.tipoId, 'dos@permitido.pe');
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

describe('GET /recepcion/expedientes', () => {
  test('200 con la forma de ResumenExpediente, con y sin filtros', async () => {
    const consultas: Array<Record<string, string | number>> = [
      {},
      { canal: 'PRESENCIAL', revision: 'TODOS' },
      { revision: 'REVISADO' },
      { desde: '2020-01-01', hasta: '2099-12-31', tipoTramiteId: tipo.tipoId },
      { codigo: virtual.codigo, pagina: 1, tamanoPagina: 5 },
      { canal: 'TODOS', revision: 'TODOS', derivacion: 'PENDIENTE' },
      { canal: 'TODOS', revision: 'TODOS', derivacion: 'DERIVADO' },
    ];
    for (const consulta of consultas) {
      const res = await listarBandeja(operador, consulta);
      expect(res.status).toBe(200);
      cumple(res);
    }
  });

  test('400 con un filtro mal formado; 401 sin sesión; 403 de otro rol', async () => {
    const mal = await listarBandeja(operador, { canal: 'OTRO' });
    expect(mal.status).toBe(400);
    cumple(mal);
    const sin = await request(sistema.app).get('/api/v1/recepcion/expedientes');
    expect(sin.status).toBe(401);
    cumple(sin);
    const otro = await listarBandeja(await sesionDe(base, sistema.app, 'USUARIO_AREA'));
    expect(otro.status).toBe(403);
    cumple(otro);
  });
});

describe('GET /recepcion/expedientes/{id}', () => {
  test('200 DetalleExpediente y 404 con un id que no existe', async () => {
    const ok = await detalleExpediente(operador, virtual.id);
    expect(ok.status).toBe(200);
    cumple(ok);
    const no = await detalleExpediente(operador, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});

describe('GET /recepcion/expedientes/{id}/documentos/{documentoId}', () => {
  test('200 con Digest y el archivo; 404 de otro expediente', async () => {
    const ok = await descargarDocumento(operador, virtual.id, virtual.documentoId);
    expect(ok.status).toBe(200);
    expect(ok.headers.digest).toMatch(/^sha-256=/);
    cumple(ok);
    const no = await descargarDocumento(operador, virtual.id, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('500 DOCUMENTO_ALTERADO (problem+json) cuando el archivo no coincide', async () => {
    const [{ ruta }] = await filas('SELECT ruta FROM recepcion.documento WHERE id = $1', [
      otroVirtual.documentoId,
    ]);
    const archivo = path.join(sistema.raizArchivos, ruta as string);
    await chmod(archivo, 0o644).catch(() => undefined);
    await writeFile(archivo, 'contenido distinto');
    const res = await descargarDocumento(operador, otroVirtual.id, otroVirtual.documentoId);
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ codigo: 'DOCUMENTO_ALTERADO' });
    cumple(res);
  });
});

describe('expediente derivado (003)', () => {
  test('el detalle lleva los campos nuevos y la descarga responde 403', async () => {
    const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('derivado'));
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [adj.body.id],
    });
    const derivado = await derivar(operador, reg.body.id, { areaId: await crearArea(base) });
    expect(derivado.status).toBe(201);

    const detalle = await detalleExpediente(operador, reg.body.id);
    expect(detalle.body).toMatchObject({ derivado: true, documentosDisponibles: false });
    cumple(detalle);

    const [{ id }] = await filas('SELECT id FROM recepcion.documento WHERE expediente_id = $1', [
      reg.body.id,
    ]);
    const descarga = await descargarDocumento(operador, reg.body.id, id as string);
    expect(descarga.status).toBe(403);
    expect(descarga.body.codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
    cumple(descarga);
  });
});

describe('POST /recepcion/expedientes/{id}/revision', () => {
  test('204; 404; 409 NO_ES_VIRTUAL', async () => {
    const ok = await marcarRevisado(operador, virtual.id);
    expect(ok.status).toBe(204);
    cumple(ok);
    const no = await marcarRevisado(operador, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);

    const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('papel'));
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [adj.body.id],
    });
    const presencial = await marcarRevisado(operador, reg.body.id);
    expect(presencial.status).toBe(409);
    expect(presencial.body.codigo).toBe('NO_ES_VIRTUAL');
    cumple(presencial);
  });
});

describe('POST /recepcion/expedientes/{id}/notificaciones/{envioId}/reenvio', () => {
  test('202 EnvioNotificacion; 409 ENVIO_NO_FALLIDO; 404', async () => {
    const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('con correo'));
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial({ correo: 'nadie@otro.pe' }),
      adjuntos: [adj.body.id],
    });
    expect(reg.status).toBe(201);
    const envio = await esperarA(async () => {
      const [f] = await filas(
        'SELECT id, estado FROM notificaciones.envio WHERE referencia_id = $1',
        [reg.body.id],
      );
      return f?.estado === 'FALLIDO' ? f : null;
    });
    const detalle = await detalleExpediente(operador, reg.body.id);
    expect(detalle.body.envios[0].estado).toBe('FALLIDO');
    cumple(detalle);

    const ok = await reenviarEnvio(operador, reg.body.id, envio.id as string);
    expect(ok.status).toBe(202);
    cumple(ok);

    // El nuevo envío todavía no está FALLIDO (o ya salió): no se puede reenviar por segunda vez.
    const pendiente = await reenviarEnvio(operador, reg.body.id, ok.body.id as string);
    expect([409]).toContain(pendiente.status);
    expect(pendiente.body.codigo).toBe('ENVIO_NO_FALLIDO');
    cumple(pendiente);

    const no = await reenviarEnvio(operador, reg.body.id, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});
