// T060 — Contrato de las 7 rutas /publico/* contra openapi/openapi.yaml (copia de
// contracts/openapi.yaml): aviso, catálogo, verificaciones, confirmación, adjuntos (multipart),
// presentación y cargo en PDF; con sus Problema, ProblemaVerificacion y ProblemaArchivo.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../integration/soporte/correo.js';
import {
  administradoDePrueba,
  API,
  confirmarCodigo,
  conIp,
  descargarCargo,
  obtenerToken,
  pedirCodigo,
  presentar,
  subirAdjunto,
  AVISO_RUTA_PRUEBAS,
  type ClienteDelPortal,
} from '../integration/soporte/portal.js';
import { ejecutableRenombrado, pdfConJavaScript, pdfValido } from '../fixtures/archivos/fabrica.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let cliente: ClienteDelPortal;
let gratuito: TipoDePrueba;
let conCosto: TipoDePrueba;
const CORREO = 'contrato@correo.pe';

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
      ADJUNTO_MAXIMO_MB: '1',
    },
    { tareas: true },
  );
  cliente = { app: sistema.app, mailpit };
  gratuito = await crearTipoDePrueba(base, { costo: '0' });
  conCosto = await crearTipoDePrueba(base, { costo: '15.00' });
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

describe('GET /publico/aviso-datos y /publico/tipos-tramite', () => {
  test('200 con AvisoDatos', async () => {
    const res = await request(sistema.app).get(`${API}/aviso-datos`);
    expect(res.status).toBe(200);
    expect(res.body.pendienteValidacion).toBe(true);
    cumple(res);
  });

  test('200 con TipoTramitePublico[] y sin el área destino', async () => {
    const res = await request(sistema.app).get(`${API}/tipos-tramite`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(res.body)).not.toContain(gratuito.areaId);
    cumple(res);
  });
});

describe('POST /publico/verificaciones-correo y confirmación', () => {
  test('202; 400 con un correo inválido', async () => {
    const ok = await pedirCodigo(cliente, 'primero@correo.pe');
    expect(ok.status).toBe(202);
    cumple(ok);
    const mal = await pedirCodigo(cliente, 'no-es-correo');
    expect(mal.status).toBe(400);
    cumple(mal);
  });

  test('200 con el token; 422 ProblemaVerificacion con intentosRestantes; 404 de una inexistente', async () => {
    await mailpit.borrarMensajes();
    const pedido = await pedirCodigo(cliente, CORREO);
    const incorrecto = await confirmarCodigo(cliente, pedido.body.id, '000000');
    expect(incorrecto.status).toBe(422);
    expect(incorrecto.body).toMatchObject({ codigo: 'CODIGO_INCORRECTO', intentosRestantes: 4 });
    cumple(incorrecto);
    const formato = await confirmarCodigo(cliente, pedido.body.id, '12');
    expect(formato.status).toBe(400);
    cumple(formato);
    const { leerCodigo } = await import('../integration/soporte/portal.js');
    const ok = await confirmarCodigo(cliente, pedido.body.id, await leerCodigo(mailpit, CORREO));
    expect(ok.status).toBe(200);
    expect(ok.body.tokenEnvio).toHaveLength(43);
    cumple(ok);
    const inexistente = await confirmarCodigo(cliente, randomUUID(), '123456');
    expect(inexistente.status).toBe(404);
    cumple(inexistente);
  });
});

describe('POST /publico/adjuntos', () => {
  test('201 AdjuntoTemporal; 401 sin token; 422 con motivo; 413 con motivo y maximoMb; 400 sin clase', async () => {
    const { tokenEnvio } = await obtenerToken(cliente, 'adjuntos@correo.pe');
    const ok = await subirAdjunto(cliente, tokenEnvio, 'SOLICITUD', await pdfValido());
    expect(ok.status).toBe(201);
    cumple(ok);

    const sinToken = await subirAdjunto(cliente, 'x'.repeat(43), 'SOLICITUD', await pdfValido());
    expect(sinToken.status).toBe(401);
    expect(sinToken.body.codigo).toBe('TOKEN_INVALIDO');
    cumple(sinToken);

    const activo = await subirAdjunto(cliente, tokenEnvio, 'SOLICITUD', pdfConJavaScript());
    expect(activo.status).toBe(422);
    expect(activo.body.motivo).toBe('PDF_CONTENIDO_ACTIVO');
    cumple(activo);
    const exe = await subirAdjunto(
      cliente,
      tokenEnvio,
      'SOLICITUD',
      ejecutableRenombrado(),
      'a.pdf',
    );
    expect(exe.status).toBe(422);
    expect(exe.body.motivo).toBe('TIPO_NO_PERMITIDO');
    cumple(exe);

    const grande = await subirAdjunto(cliente, tokenEnvio, 'SOLICITUD', Buffer.alloc(1_100_000, 1));
    expect(grande.status).toBe(413);
    expect(grande.body).toMatchObject({ motivo: 'ARCHIVO_MUY_GRANDE', maximoMb: 1 });
    cumple(grande);

    const sinClase = await conIp(
      request(sistema.app)
        .post(`${API}/adjuntos`)
        .set(CSRF)
        .set('X-Token-Envio', tokenEnvio)
        .attach('archivo', await pdfValido(), 'a.pdf'),
    );
    expect(sinClase.status).toBe(400);
    cumple(sinClase);
  });
});

describe('POST /publico/expedientes y /publico/expedientes/{id}/cargo', () => {
  test('201 RegistroConClave; 200 Cargo en el reenvío; cargo en PDF con la clave; 404 con otra clave', async () => {
    const { tokenEnvio } = await obtenerToken(cliente, 'presenta@correo.pe');
    const adjunto = await subirAdjunto(cliente, tokenEnvio, 'SOLICITUD', await pdfValido('A'));
    const idem = randomUUID();
    const cuerpo = {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(),
      adjuntos: [adjunto.body.id],
    };
    const creado = await presentar(cliente, tokenEnvio, cuerpo, idem);
    expect(creado.status).toBe(201);
    expect(creado.body.claveConsulta).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    expect(creado.headers.location).toContain(creado.body.id);
    cumple(creado);

    const repetido = await presentar(cliente, tokenEnvio, cuerpo, idem);
    expect(repetido.status).toBe(200);
    expect(repetido.body.id).toBe(creado.body.id);
    expect(repetido.body.claveConsulta).toBeUndefined();
    cumple(repetido);

    const pdf = await descargarCargo(cliente, creado.body.id, creado.body.claveConsulta);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    cumple(pdf);

    const otra = await descargarCargo(cliente, creado.body.id, '0000-0000-0000');
    expect(otra.status).toBe(404);
    cumple(otra);
  });

  test('401 token inválido; 428 sin Idempotency-Key; 400 cuerpo inválido; 422 sin voucher; 409 sin documentos', async () => {
    const { tokenEnvio } = await obtenerToken(cliente, 'errores@correo.pe');
    const adjunto = await subirAdjunto(cliente, tokenEnvio, 'SOLICITUD', await pdfValido('B'));
    const cuerpo = {
      ingreso: { tipoTramiteId: conCosto.tipoId },
      administrado: administradoDePrueba(),
      adjuntos: [adjunto.body.id],
    };

    const sinToken = await presentar(cliente, 'x'.repeat(43), cuerpo);
    expect(sinToken.status).toBe(401);
    cumple(sinToken);

    const sinIdem = await presentar(cliente, tokenEnvio, cuerpo, null);
    expect(sinIdem.status).toBe(428);
    cumple(sinIdem);

    const invalido = await presentar(cliente, tokenEnvio, { ...cuerpo, adjuntos: [] });
    expect(invalido.status).toBe(400);
    cumple(invalido);

    const sinVoucher = await presentar(cliente, tokenEnvio, cuerpo);
    expect(sinVoucher.status).toBe(422);
    expect(sinVoucher.body.codigo).toBe('VOUCHER_OBLIGATORIO');
    cumple(sinVoucher);

    const voucher = await subirAdjunto(cliente, tokenEnvio, 'VOUCHER', await pdfValido('V'));
    const soloVoucher = await presentar(cliente, tokenEnvio, {
      ...cuerpo,
      adjuntos: [voucher.body.id],
    });
    expect(soloVoucher.status).toBe(409);
    expect(soloVoucher.body.codigo).toBe('SIN_DOCUMENTOS');
    cumple(soloVoucher);
  });
});

describe('429 en las rutas públicas', () => {
  test('DemasiadasPeticionesPublico con Retry-After y mensaje en español', async () => {
    const ip = '203.0.113.99';
    let ultimo: request.Response | undefined;
    for (let i = 0; i < 40 && ultimo?.status !== 429; i++) {
      ultimo = await confirmarCodigo(cliente, randomUUID(), '123456', ip);
    }
    expect(ultimo?.status).toBe(429);
    expect(ultimo!.headers['retry-after']).toBeDefined();
    cumple(ultimo!);
  });
});
