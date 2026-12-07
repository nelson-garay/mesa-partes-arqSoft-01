// T062 — Límites del formulario público (FR-022, research D8): 429 con el mensaje en español y la
// hora de reintento al superar los límites por IP de cada ruta, por correo (3 códigos por hora,
// contados en la base), por token (adjuntos) y en la descarga del cargo con clave.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas, ipNueva } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  administradoDePrueba,
  API,
  AVISO_RUTA_PRUEBAS,
  confirmarCodigo,
  descargarCargo,
  obtenerToken,
  pedirCodigo,
  presentar,
  subirAdjunto,
  type ClienteDelPortal,
} from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let c: ClienteDelPortal;
let gratuito: TipoDePrueba;
let n = 0;
const correoNuevo = () => `limite.${++n}.${Date.now()}@correo.pe`;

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
      RATE_LIMIT_PUBLICO_CODIGOS_IP: '2',
      RATE_LIMIT_PUBLICO_CODIGOS_CORREO: '3',
      RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP: '2',
      RATE_LIMIT_PUBLICO_ADJUNTOS_IP: '3',
      RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN: '2',
      RATE_LIMIT_PUBLICO_ENVIOS_IP: '2',
      RATE_LIMIT_PUBLICO_CARGO_IP: '2',
    },
    { tareas: true },
  );
  c = { app: sistema.app, mailpit };
  gratuito = await crearTipoDePrueba(base, { costo: '0' });
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

/** Un 429 correcto: problem+json en español, con la hora de reintento y Retry-After. */
function esLimite(res: request.Response) {
  expect(res.status).toBe(429);
  expect(res.type).toBe('application/problem+json');
  expect(res.body.codigo).toBe('DEMASIADAS_PETICIONES');
  expect(res.body.detail).toMatch(/intente|vuelva/i);
  expect(res.body.detail).toMatch(/\d{1,2}:\d{2}/);
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
}

describe('por IP', () => {
  test('pedir códigos: el tercero desde la misma IP es 429; otra IP no se ve afectada', async () => {
    const ip = ipNueva();
    expect((await pedirCodigo(c, correoNuevo(), ip)).status).toBe(202);
    expect((await pedirCodigo(c, correoNuevo(), ip)).status).toBe(202);
    esLimite(await pedirCodigo(c, correoNuevo(), ip));
    expect((await pedirCodigo(c, correoNuevo(), ipNueva())).status).toBe(202);
  });

  test('un X-Forwarded-For con varias IP no permite falsificar el origen (cuenta la que pone el proxy)', async () => {
    const real = ipNueva();
    const falsa = () =>
      `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.1`;
    for (let i = 0; i < 2; i++) {
      const res = await request(sistema.app)
        .post(`${API}/verificaciones-correo`)
        .set(CSRF)
        .set('X-Forwarded-For', `${falsa()}, ${real}`)
        .send({ correo: correoNuevo() });
      expect(res.status).toBe(202);
    }
    const tercero = await request(sistema.app)
      .post(`${API}/verificaciones-correo`)
      .set(CSRF)
      .set('X-Forwarded-For', `${falsa()}, ${real}`)
      .send({ correo: correoNuevo() });
    esLimite(tercero);
  });

  test('confirmar códigos: el tercero desde la misma IP es 429', async () => {
    const ip = ipNueva();
    for (let i = 0; i < 2; i++) {
      expect((await confirmarCodigo(c, randomUUID(), '123456', ip)).status).toBe(404);
    }
    esLimite(await confirmarCodigo(c, randomUUID(), '123456', ip));
  });

  test('subir adjuntos: el cuarto desde la misma IP es 429 (con tokens distintos)', async () => {
    const ip = ipNueva();
    const tokens = [];
    for (let i = 0; i < 4; i++) tokens.push((await obtenerToken(c, correoNuevo())).tokenEnvio);
    for (let i = 0; i < 3; i++) {
      expect(
        (await subirAdjunto(c, tokens[i]!, 'SOLICITUD', await pdfValido(`a${i}`), 'a.pdf', ip))
          .status,
      ).toBe(201);
    }
    esLimite(await subirAdjunto(c, tokens[3]!, 'SOLICITUD', await pdfValido('a3'), 'a.pdf', ip));
  });

  test('presentar: el tercero desde la misma IP es 429', async () => {
    const ip = ipNueva();
    for (let i = 0; i < 2; i++) {
      const res = await presentar(c, 'x'.repeat(43), {}, randomUUID(), ip);
      expect(res.status).toBe(401);
    }
    esLimite(await presentar(c, 'x'.repeat(43), {}, randomUUID(), ip));
  });
});

describe('por correo', () => {
  test('el cuarto código del mismo correo en una hora es 429, aunque cambie la IP', async () => {
    const correo = correoNuevo();
    for (let i = 0; i < 3; i++) expect((await pedirCodigo(c, correo, ipNueva())).status).toBe(202);
    const cuarto = await pedirCodigo(c, correo, ipNueva());
    esLimite(cuarto);
    // Mayúsculas y espacios no engañan al límite.
    esLimite(await pedirCodigo(c, `  ${correo.toUpperCase()} `, ipNueva()));
    const { rows } = await base.superusuario.query(
      'SELECT count(*)::int AS n FROM recepcion.verificacion_correo WHERE correo = $1',
      [correo],
    );
    expect(rows[0].n).toBe(3);
  });
});

describe('por token de envío', () => {
  test('el tercer adjunto del mismo token es 429, aunque cambie la IP', async () => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    for (let i = 0; i < 2; i++) {
      expect(
        (
          await subirAdjunto(
            c,
            tokenEnvio,
            'SOLICITUD',
            await pdfValido(`t${i}`),
            'a.pdf',
            ipNueva(),
          )
        ).status,
      ).toBe(201);
    }
    esLimite(
      await subirAdjunto(c, tokenEnvio, 'SOLICITUD', await pdfValido('t2'), 'a.pdf', ipNueva()),
    );
  });
});

describe('descarga del cargo con la clave', () => {
  test('el tercer intento desde la misma IP es 429 (frena el adivinar claves)', async () => {
    const { tokenEnvio } = await obtenerToken(c, correoNuevo());
    const adjunto = await subirAdjunto(c, tokenEnvio, 'SOLICITUD', await pdfValido('cargo'));
    const creado = await presentar(c, tokenEnvio, {
      ingreso: { tipoTramiteId: gratuito.tipoId },
      administrado: administradoDePrueba(),
      adjuntos: [adjunto.body.id],
    });
    expect(creado.status).toBe(201);
    const ip = ipNueva();
    expect((await descargarCargo(c, creado.body.id, '0000-0000-0000', ip)).status).toBe(404);
    expect((await descargarCargo(c, creado.body.id, '1111-1111-1111', ip)).status).toBe(404);
    const tercero = await descargarCargo(c, creado.body.id, creado.body.claveConsulta, ip);
    expect(tercero.status).toBe(429);
    expect(
      (await descargarCargo(c, creado.body.id, creado.body.claveConsulta, ipNueva())).status,
    ).toBe(200);
  });
});
