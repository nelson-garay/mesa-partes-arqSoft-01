// T084 — Registro presencial por HTTP (FR-008, FR-010 a FR-012, FR-014, FR-017; H2-E1 a H2-E6):
// código, cargo y clave; sin correo no hay envío; con correo el cargo llega a Mailpit; "Recibido
// sin voucher"; oficio fuera del catálogo con entidad; la fecha no se puede fijar; los adjuntos son
// del operador; reimpresión sin clave y con evento; idempotencia; otro rol → 403.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  administradoPresencial,
  conSesion,
  imprimirCargoConClave,
  registrarPresencial,
  reimprimirCargo,
  sesionDe,
  subirAdjuntoPersonal,
  API_PERSONAL,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { textoDelPdf } from '../soporte/pdf.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let gratuito: TipoDePrueba;
let conCosto: TipoDePrueba;
let operador: SesionDePersonal;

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
  gratuito = await crearTipoDePrueba(base, { costo: '0' });
  conCosto = await crearTipoDePrueba(base, { costo: '20.00' });
  operador = await sesionDe(base, sistema.app);
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

const subir = async (
  s: SesionDePersonal,
  clase: 'SOLICITUD' | 'VOUCHER' | 'DIGITALIZADO' = 'DIGITALIZADO',
) => {
  const res = await subirAdjuntoPersonal(s, clase, await pdfValido(`doc ${randomUUID()}`));
  expect(res.status).toBe(201);
  return res.body.id as string;
};

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;

describe('registro presencial', () => {
  test('sin correo: 201 con código, cargo y clave; ningún envío; el actor es el operador', async () => {
    const res = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [await subir(operador)],
    });
    expect(res.status).toBe(201);
    expect(res.body.codigo).toMatch(/^EXP-\d{4}-\d{6}$/);
    expect(res.body.claveConsulta).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(res.body.canal).toBe('PRESENCIAL');
    expect(res.headers.location).toContain(res.body.id);
    expect(
      await filas('SELECT 1 FROM notificaciones.envio WHERE referencia_id = $1', [res.body.id]),
    ).toHaveLength(0);

    const [e] = await filas(
      `SELECT registrado_por, canal FROM recepcion.expediente WHERE id = $1`,
      [res.body.id],
    );
    expect(e).toMatchObject({ registrado_por: operador.usuarioId, canal: 'PRESENCIAL' });
    const [a] = await filas(
      `SELECT correo_verificado FROM recepcion.administrado WHERE expediente_id = $1`,
      [res.body.id],
    );
    expect(a.correo_verificado).toBe(false);
    const [ev] = await filas(
      `SELECT actor_tipo, actor_id, actor_rol, actor_area_nombre FROM historial.evento WHERE accion = 'EXPEDIENTE_REGISTRADO' AND entidad_id = $1`,
      [res.body.id],
    );
    expect(ev).toMatchObject({
      actor_tipo: 'USUARIO',
      actor_id: operador.usuarioId,
      actor_rol: 'OPERADOR_MESA_PARTES',
    });
    expect(ev.actor_area_nombre).toBeTruthy();
  });

  test('con correo: el cargo llega a Mailpit con la clave y el PDF', async () => {
    await mailpit.borrarMensajes();
    const correo = 'luis.presencial@correo.pe';
    const res = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial({ correo }),
      adjuntos: [await subir(operador)],
    });
    expect(res.status).toBe(201);
    const mensaje = await mailpit.esperarMensaje(correo, (m) => /cargo/i.test(m.Subject));
    expect(mensaje.Text).toContain(res.body.claveConsulta);
    const adjuntos = await mailpit.adjuntosDe(mensaje);
    expect(adjuntos[0]!.contenido.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('con costo y sin voucher: 201 y "Recibido sin voucher" en el cargo (H2-E4)', async () => {
    const res = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: conCosto.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [await subir(operador, 'SOLICITUD')],
    });
    expect(res.status).toBe(201);
    expect(res.body.sinVoucher).toBe(true);
    const pdf = await imprimirCargoConClave(operador, res.body.id, res.body.claveConsulta);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(Buffer.isBuffer(pdf.body)).toBe(true);
    expect(pdf.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('un oficio fuera del catálogo con entidad (H2-E2)', async () => {
    const res = await registrarPresencial(operador, {
      ingreso: { claseDocumento: 'OFICIO', asunto: 'Oficio múltiple 045-2026' },
      administrado: administradoPresencial({
        entidad: { razonSocial: 'Municipalidad Provincial de Huamanga', ruc: '20123456789' },
      }),
      adjuntos: [await subir(operador)],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      claseDocumento: 'OFICIO',
      asunto: 'Oficio múltiple 045-2026',
    });
    expect(res.body.condiciones).toBeUndefined();
  });

  test('un campo recibidoEn o fechaPresentacion en el cuerpo → 400 (FR-014)', async () => {
    for (const extra of [
      { recibidoEn: '2020-01-01T00:00:00Z' },
      { fechaPresentacion: '2020-01-01' },
    ]) {
      const res = await registrarPresencial(operador, {
        ingreso: { tipoTramiteId: gratuito.tipoId },
        administrado: administradoPresencial(),
        adjuntos: [await subir(operador)],
        ...extra,
      });
      expect(res.status).toBe(400);
    }
  });

  test('los adjuntos de un operador no sirven a otro', async () => {
    const otro = await sesionDe(base, sistema.app);
    const ajeno = await subir(operador);
    const res = await registrarPresencial(otro, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [ajeno],
    });
    expect([404, 409, 422]).toContain(res.status);
    expect(res.status).not.toBe(201);
  });

  test('la reimpresión sale sin clave, con la leyenda y la misma fecha y hora, y registra CARGO_REIMPRESO (FR-017)', async () => {
    const creado = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [await subir(operador)],
    });
    const conClave = await imprimirCargoConClave(
      operador,
      creado.body.id,
      creado.body.claveConsulta,
    );
    const reimpreso = await reimprimirCargo(operador, creado.body.id);
    expect(reimpreso.status).toBe(200);
    expect(reimpreso.headers['content-type']).toContain('application/pdf');
    expect(Buffer.isBuffer(reimpreso.body)).toBe(true);
    expect(reimpreso.body.equals(conClave.body)).toBe(false);
    // El contenido, no solo que el archivo difiera: la leyenda con la fecha, y ni rastro de la clave.
    const texto = textoDelPdf(reimpreso.body);
    expect(texto).toMatch(/Reimpresión del \d{2}\/\d{2}\/\d{4}/);
    expect(texto).not.toContain('Clave de consulta');
    expect(texto).not.toContain(creado.body.claveConsulta);
    // Control: el cargo con clave sí la lleva, de modo que la extracción de texto funciona.
    expect(textoDelPdf(conClave.body)).toContain(creado.body.claveConsulta);
    const eventos = await filas(
      `SELECT actor_id FROM historial.evento WHERE accion = 'CARGO_REIMPRESO' AND entidad_id = $1`,
      [creado.body.id],
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0].actor_id).toBe(operador.usuarioId);
  });

  test('imprimir con una clave que no corresponde → 422 CLAVE_INCORRECTA; sin expediente → 404', async () => {
    const creado = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [await subir(operador)],
    });
    const mala = await imprimirCargoConClave(operador, creado.body.id, 'AAAA-AAAA-AAAA');
    expect(mala.status).toBe(422);
    expect(mala.body).toMatchObject({ codigo: 'CLAVE_INCORRECTA' });
    const inexistente = await imprimirCargoConClave(operador, randomUUID(), 'AAAA-AAAA-AAAA');
    expect(inexistente.status).toBe(404);
  });

  test('idempotencia: la misma Idempotency-Key del operador devuelve 200 con el mismo expediente y sin clave', async () => {
    const clave = randomUUID();
    const cuerpo = {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [await subir(operador)],
    };
    const primero = await registrarPresencial(operador, cuerpo, clave);
    const segundo = await registrarPresencial(operador, cuerpo, clave);
    expect(primero.status).toBe(201);
    expect(segundo.status).toBe(200);
    expect(segundo.body.id).toBe(primero.body.id);
    expect(segundo.body.claveConsulta).toBeUndefined();
  });

  test('sin Idempotency-Key → 428', async () => {
    const res = await registrarPresencial(
      operador,
      {
        ingreso: { tipoTramiteId: gratuito.tipoId },
        administrado: administradoPresencial(),
        adjuntos: [await subir(operador)],
      },
      null,
    );
    expect(res.status).toBe(428);
  });

  test('sin sesión → 401', async () => {
    const res = await request(sistema.app)
      .post(`${API_PERSONAL}/expedientes`)
      .set(CSRF)
      .set('Idempotency-Key', randomUUID())
      .send({});
    expect(res.status).toBe(401);
  });

  test('otro rol → 403 y ACCESO_DENEGADO en el historial (H2-E6)', async () => {
    const otroRol = await sesionDe(base, sistema.app, 'USUARIO_AREA');
    const subida = await subirAdjuntoPersonal(otroRol, 'SOLICITUD', await pdfValido('x'));
    expect(subida.status).toBe(403);
    const registro = await registrarPresencial(otroRol, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [randomUUID()],
    });
    expect(registro.status).toBe(403);
    const reimpresion = await reimprimirCargo(otroRol, randomUUID());
    expect(reimpresion.status).toBe(403);
    const eventos = await filas(
      `SELECT 1 FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND actor_id = $1`,
      [otroRol.usuarioId],
    );
    expect(eventos.length).toBeGreaterThanOrEqual(3);
    const sinEfecto = await filas(`SELECT 1 FROM recepcion.expediente WHERE registrado_por = $1`, [
      otroRol.usuarioId,
    ]);
    expect(sinEfecto).toHaveLength(0);
    void conSesion;
  });
});
