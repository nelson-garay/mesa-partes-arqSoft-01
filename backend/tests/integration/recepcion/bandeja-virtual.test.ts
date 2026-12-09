// T095 — Bandeja de ingresos virtuales (US3; FR-020, FR-024, FR-025, FR-026; H3-E1 a H3-E6):
// orden, filtros (con el límite de medianoche de Lima), EXPEDIENTE_CONSULTADO al abrir, revisión,
// no hay rechazo ni modificación, reenvío de un correo fallido y el rol.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual, type IngresoVirtual } from '../soporte/ingreso-virtual.js';
import { esperarA } from '../soporte/notificaciones.js';
import { insertarDerivacion } from '../soporte/derivaciones.js';
import {
  administradoPresencial,
  API_PERSONAL,
  areaDe,
  conSesion,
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
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let otroTipo: TipoDePrueba;
let operador: SesionDePersonal;
let primero: IngresoVirtual;
let segundo: IngresoVirtual;
let tercero: IngresoVirtual;

// Solo se aceptan destinatarios @permitido.pe: cualquier otro falla en RCPT TO (causa DESTINATARIO).
const correoDe = (n: string) => `${n}.${randomUUID().slice(0, 8)}@permitido.pe`;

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
  otroTipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  const c = { app: sistema.app, mailpit };
  primero = await presentarVirtual(c, tipo.tipoId, correoDe('uno'));
  segundo = await presentarVirtual(c, otroTipo.tipoId, correoDe('dos'));
  tercero = await presentarVirtual(c, tipo.tipoId, correoDe('tres'));
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

const codigos = (res: request.Response) =>
  (res.body.elementos as Array<{ codigo: string }>).map((e) => e.codigo);

describe('la bandeja', () => {
  test('por defecto muestra los virtuales pendientes, del más antiguo al más reciente', async () => {
    const res = await listarBandeja(operador);
    expect(res.status).toBe(200);
    expect(codigos(res)).toEqual([primero.codigo, segundo.codigo, tercero.codigo]);
    expect(res.body.total).toBe(3);
    expect(res.body.elementos[0]).toMatchObject({
      canal: 'VIRTUAL',
      revisado: false,
      administrado: 'Ana María Quispe Huamán',
    });
    expect(res.body.elementos[0].tipoTramite).toBeTruthy();
  });

  test('filtra por tipo de trámite y por código', async () => {
    expect(codigos(await listarBandeja(operador, { tipoTramiteId: otroTipo.tipoId }))).toEqual([
      segundo.codigo,
    ]);
    expect(codigos(await listarBandeja(operador, { codigo: tercero.codigo }))).toEqual([
      tercero.codigo,
    ]);
    expect(codigos(await listarBandeja(operador, { codigo: 'NO-EXISTE' }))).toEqual([]);
  });

  test('pagina: tamanoPagina y pagina', async () => {
    const p1 = await listarBandeja(operador, { tamanoPagina: 2, pagina: 1 });
    const p2 = await listarBandeja(operador, { tamanoPagina: 2, pagina: 2 });
    expect(codigos(p1)).toEqual([primero.codigo, segundo.codigo]);
    expect(codigos(p2)).toEqual([tercero.codigo]);
    expect(p1.body.total).toBe(3);
  });

  test('el rango desde–hasta usa la fecha de Lima: 23:59:59 y 00:00:00 caen en días distintos', async () => {
    // Se mueve la hora de recepción "por fuera" (el expediente es inmutable para la aplicación).
    const su = base.superusuario;
    await su.query('ALTER TABLE recepcion.expediente DISABLE TRIGGER expediente_protegido');
    try {
      await su.query('UPDATE recepcion.expediente SET recibido_en = $2 WHERE id = $1', [
        primero.id,
        '2031-03-02T04:59:59Z', // 01-mar 23:59:59 en Lima
      ]);
      await su.query('UPDATE recepcion.expediente SET recibido_en = $2 WHERE id = $1', [
        segundo.id,
        '2031-03-02T05:00:00Z', // 02-mar 00:00:00 en Lima
      ]);
      await su.query('UPDATE recepcion.expediente SET recibido_en = $2 WHERE id = $1', [
        tercero.id,
        '2031-03-05T15:00:00Z',
      ]);
    } finally {
      await su.query('ALTER TABLE recepcion.expediente ENABLE TRIGGER expediente_protegido');
    }
    expect(
      codigos(await listarBandeja(operador, { desde: '2031-03-01', hasta: '2031-03-01' })),
    ).toEqual([primero.codigo]);
    expect(
      codigos(await listarBandeja(operador, { desde: '2031-03-02', hasta: '2031-03-02' })),
    ).toEqual([segundo.codigo]);
    expect(codigos(await listarBandeja(operador, { desde: '2031-03-02' }))).toEqual([
      segundo.codigo,
      tercero.codigo,
    ]);
    expect(codigos(await listarBandeja(operador))).toEqual([
      primero.codigo,
      segundo.codigo,
      tercero.codigo,
    ]);
    const invertido = await listarBandeja(operador, { desde: '2031-04-01', hasta: '2031-03-01' });
    expect(invertido.status).toBe(400);
  });

  test('un parámetro mal formado → 400; sin sesión → 401', async () => {
    expect((await listarBandeja(operador, { canal: 'OTRO' })).status).toBe(400);
    expect((await listarBandeja(operador, { desde: 'ayer' })).status).toBe(400);
    expect((await request(sistema.app).get(`${API_PERSONAL}/expedientes`)).status).toBe(401);
  });
});

describe('detalle, revisión y descarga', () => {
  test('abrir el detalle muestra los datos y deja EXPEDIENTE_CONSULTADO', async () => {
    const res = await detalleExpediente(operador, primero.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      codigo: primero.codigo,
      canal: 'VIRTUAL',
      datosAdministrado: {
        numeroDocumento: '12345678',
        correo: primero.correo,
        correoVerificado: true,
      },
      revision: { revisado: false, revisadoEn: null, revisadoPor: null },
    });
    expect(res.body.documentos).toHaveLength(1);
    expect(res.body.condiciones.nombreTipo).toBeTruthy();
    expect(Array.isArray(res.body.envios)).toBe(true);
    const ev = await filas(
      `SELECT actor_id, actor_rol FROM historial.evento WHERE accion = 'EXPEDIENTE_CONSULTADO' AND entidad_id = $1`,
      [primero.id],
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      actor_id: operador.usuarioId,
      actor_rol: 'OPERADOR_MESA_PARTES',
    });
  });

  test('un expediente que no existe → 404', async () => {
    expect((await detalleExpediente(operador, randomUUID())).status).toBe(404);
  });

  test('marcar revisado: sale de los pendientes, guarda quién y cuándo, y es idempotente', async () => {
    const antes = await marcarRevisado(operador, primero.id);
    expect(antes.status).toBe(204);
    expect(codigos(await listarBandeja(operador))).toEqual([segundo.codigo, tercero.codigo]);
    expect(codigos(await listarBandeja(operador, { revision: 'REVISADO' }))).toEqual([
      primero.codigo,
    ]);
    expect(codigos(await listarBandeja(operador, { revision: 'TODOS' }))).toHaveLength(3);

    const d = await detalleExpediente(operador, primero.id);
    expect(d.body.revision).toMatchObject({
      revisado: true,
      revisadoPor: operador.nombreUsuario,
    });
    const revisadoEn = d.body.revision.revisadoEn as string;
    expect(new Date(revisadoEn).getTime()).toBeGreaterThan(0);

    // Repetirlo no cambia nada ni repite el evento.
    expect((await marcarRevisado(operador, primero.id)).status).toBe(204);
    const otraVez = await detalleExpediente(operador, primero.id);
    expect(otraVez.body.revision.revisadoEn).toBe(revisadoEn);
    expect(
      await filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'INGRESO_REVISADO' AND entidad_id = $1`,
        [primero.id],
      ),
    ).toHaveLength(1);
    // Lo presentado no cambió.
    const [e] = await filas(
      'SELECT asunto, clase_documento FROM recepcion.expediente WHERE id = $1',
      [primero.id],
    );
    expect(e).toMatchObject({ asunto: null, clase_documento: null });
  });

  test('un ingreso presencial no se marca como revisado: 409 NO_ES_VIRTUAL', async () => {
    const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('papel'));
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [adj.body.id],
    });
    expect(reg.status).toBe(201);
    const res = await marcarRevisado(operador, reg.body.id);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('NO_ES_VIRTUAL');
    const d = await detalleExpediente(operador, reg.body.id);
    expect(d.body.revision).toBeNull();
    // El presencial aparece al filtrar por canal.
    expect(
      codigos(await listarBandeja(operador, { canal: 'PRESENCIAL', revision: 'TODOS' })),
    ).toContain(reg.body.codigo);
  });

  test('descargar un documento: mismos bytes, Digest y DOCUMENTO_DESCARGADO', async () => {
    const res = await conSesion(
      operador,
      request(sistema.app)
        .get(`${API_PERSONAL}/expedientes/${segundo.id}/documentos/${segundo.documentoId}`)
        .buffer(true)
        .parse((r, cb) => {
          const t: Buffer[] = [];
          r.on('data', (x: Buffer) => t.push(x));
          r.on('end', () => cb(null, Buffer.concat(t)));
        }),
    );
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers.digest).toMatch(/^sha-256=/);
    expect(res.body.equals(segundo.contenido)).toBe(true);
    expect(
      await filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'DOCUMENTO_DESCARGADO' AND entidad_id = $1`,
        [segundo.id],
      ),
    ).toHaveLength(1);
  });

  test('no hay rechazo, devolución, borrado ni modificación: 404 o 405', async () => {
    const url = `${API_PERSONAL}/expedientes/${segundo.id}`;
    for (const [metodo, ruta] of [
      ['delete', url],
      ['put', url],
      ['patch', url],
      ['post', `${url}/rechazo`],
      ['post', `${url}/devolucion`],
      ['delete', `${url}/documentos/${segundo.documentoId}`],
    ] as const) {
      const res = await conSesion(operador, request(sistema.app)[metodo](ruta).set(CSRF).send({}));
      expect([404, 405]).toContain(res.status);
    }
    expect(
      (await filas('SELECT 1 FROM recepcion.expediente WHERE id = $1', [segundo.id])).length,
    ).toBe(1);
  });
});

describe('reenvío de un cargo cuyo correo falló (FR-024)', () => {
  let rechazado: { id: string; envioId: string };

  beforeAll(async () => {
    // El correo del administrado no es @permitido.pe: Mailpit lo rechaza en RCPT TO.
    const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('con correo'));
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial({ correo: 'nadie@otro.pe' }),
      adjuntos: [adj.body.id],
    });
    expect(reg.status).toBe(201);
    const envio = await esperarA(async () => {
      const [f] = await filas(
        `SELECT id, estado FROM notificaciones.envio WHERE referencia_id = $1`,
        [reg.body.id],
      );
      return f?.estado === 'FALLIDO' ? f : null;
    });
    rechazado = { id: reg.body.id as string, envioId: envio.id as string };
  });

  test('el detalle muestra el envío FALLIDO con su causa', async () => {
    const d = await detalleExpediente(operador, rechazado.id);
    expect(d.body.envios).toHaveLength(1);
    expect(d.body.envios[0]).toMatchObject({
      id: rechazado.envioId,
      estado: 'FALLIDO',
      causa: 'DESTINATARIO',
      incluyeClave: true,
    });
  });

  test('un fallo de CONFIGURACION se informa tal cual para que el personal avise a TI', async () => {
    await base.superusuario.query(
      `UPDATE notificaciones.envio SET ultima_causa = 'CONFIGURACION' WHERE id = $1`,
      [rechazado.envioId],
    );
    const d = await detalleExpediente(operador, rechazado.id);
    expect(d.body.envios[0].causa).toBe('CONFIGURACION');
  });

  test('reenviar crea un envío nuevo SIN la clave y registra NOTIFICACION_REENVIO_SOLICITADO', async () => {
    const res = await reenviarEnvio(operador, rechazado.id, rechazado.envioId);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ estado: 'PENDIENTE', incluyeClave: false });
    const [nuevo] = await filas(
      `SELECT incluye_clave, reenvio_de, referencia_id FROM notificaciones.envio WHERE id = $1`,
      [res.body.id],
    );
    expect(nuevo).toMatchObject({
      incluye_clave: false,
      reenvio_de: rechazado.envioId,
      referencia_id: rechazado.id,
    });
    expect(
      await filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'NOTIFICACION_REENVIO_SOLICITADO' AND entidad_id = $1`,
        [rechazado.envioId],
      ),
    ).toHaveLength(1);
  });

  test('reenviar uno que no está FALLIDO → 409 ENVIO_NO_FALLIDO', async () => {
    const d = await detalleExpediente(operador, primero.id);
    const [{ id: envioId }] = await filas(
      `SELECT id FROM notificaciones.envio WHERE referencia_id = $1`,
      [primero.id],
    );
    expect(d.status).toBe(200);
    // El cargo virtual salió bien a un correo permitido.
    await esperarA(async () => {
      const [f] = await filas('SELECT estado FROM notificaciones.envio WHERE id = $1', [envioId]);
      return f.estado === 'ENVIADO';
    });
    const res = await reenviarEnvio(operador, primero.id, envioId as string);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('ENVIO_NO_FALLIDO');
  });

  test('un envío de otro expediente → 404', async () => {
    const res = await reenviarEnvio(operador, segundo.id, rechazado.envioId);
    expect(res.status).toBe(404);
  });
});

describe('expedientes derivados (003; FR-026, research D6)', () => {
  let destino: string;

  beforeAll(async () => {
    destino = await crearArea(base);
    const res = await derivar(operador, tercero.id, { areaId: destino });
    expect(res.status).toBe(201);
  });

  test('"por derivar" con canal TODOS reúne virtuales y presenciales sin derivar', async () => {
    const res = await listarBandeja(operador, {
      canal: 'TODOS',
      revision: 'TODOS',
      derivacion: 'PENDIENTE',
    });
    expect(res.status).toBe(200);
    const canales = new Set((res.body.elementos as Array<{ canal: string }>).map((e) => e.canal));
    expect(canales).toEqual(new Set(['VIRTUAL', 'PRESENCIAL']));
    expect(codigos(res)).not.toContain(tercero.codigo);
    expect(codigos(res)).toContain(segundo.codigo);
    expect(
      (res.body.elementos as Array<{ derivado: boolean }>).every((e) => e.derivado === false),
    ).toBe(true);
    const derivados = await listarBandeja(operador, {
      canal: 'TODOS',
      revision: 'TODOS',
      derivacion: 'DERIVADO',
    });
    expect(codigos(derivados)).toEqual([tercero.codigo]);
  });

  test('el detalle conserva datos y lista de documentos, sin poder descargarlos', async () => {
    const res = await detalleExpediente(operador, tercero.id);
    expect(res.body).toMatchObject({ derivado: true, documentosDisponibles: false });
    expect(res.body.derivadoEn).toBeTruthy();
    expect(res.body.datosAdministrado.numeroDocumento).toBe('12345678');
    expect(res.body.documentos).toHaveLength(1);
  });

  test('descargar → 403 DOCUMENTOS_NO_DISPONIBLES, con ACCESO_DENEGADO y sin descarga', async () => {
    const res = await descargarDocumento(operador, tercero.id, tercero.documentoId);
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
    const eventos = await filas(
      `SELECT accion, detalle FROM historial.evento
        WHERE entidad_id = $1 AND accion IN ('ACCESO_DENEGADO', 'DOCUMENTO_DESCARGADO')`,
      [tercero.id],
    );
    expect(eventos).toEqual([
      expect.objectContaining({
        accion: 'ACCESO_DENEGADO',
        detalle: expect.objectContaining({ motivo: 'DOCUMENTOS_NO_DISPONIBLES' }),
      }),
    ]);
  });

  test('con una devolución vigente hacia su área vuelve a descargar', async () => {
    // La devolución es de la historia 3: aquí se inserta por SQL.
    await insertarDerivacion(base.superusuario, {
      expediente_id: tercero.id,
      expediente_codigo: tercero.codigo,
      area_origen_id: destino,
      area_destino_id: await areaDe(base, operador.usuarioId),
    });
    const res = await descargarDocumento(operador, tercero.id, tercero.documentoId);
    expect(res.status).toBe(200);
    expect((await detalleExpediente(operador, tercero.id)).body.documentosDisponibles).toBe(true);
  });
});

describe('quién puede usarla', () => {
  test.each(['USUARIO_AREA', 'ADMINISTRADOR_SISTEMA'])(
    'el rol %s → 403 y ACCESO_DENEGADO',
    async (rol) => {
      const otro = await sesionDe(base, sistema.app, rol);
      for (const res of [
        await listarBandeja(otro),
        await detalleExpediente(otro, primero.id),
        await marcarRevisado(otro, primero.id),
        await reenviarEnvio(otro, primero.id, randomUUID()),
      ]) {
        expect(res.status).toBe(403);
      }
      expect(
        (
          await filas(
            `SELECT 1 FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND actor_id = $1`,
            [otro.usuarioId],
          )
        ).length,
      ).toBeGreaterThanOrEqual(4);
    },
  );
});
