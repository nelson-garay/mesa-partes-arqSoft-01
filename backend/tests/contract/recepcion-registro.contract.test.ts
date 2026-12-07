// T083 — Contrato de las rutas del personal para el registro presencial contra
// openapi/openapi.yaml: POST /recepcion/adjuntos, POST /recepcion/expedientes y
// GET|POST /recepcion/expedientes/{id}/cargo.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  API_PERSONAL,
  imprimirCargoConClave,
  registrarPresencial,
  reimprimirCargo,
  sesionDe,
  subirAdjuntoPersonal,
  conSesion,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../integration/soporte/portal.js';
import { ejecutableRenombrado, pdfValido } from '../fixtures/archivos/fabrica.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  sistema = await iniciarAplicacionDePruebas(
    base,
    { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS, ADJUNTO_MAXIMO_MB: '1' },
    { tareas: true },
  );
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
});
afterAll(async () => {
  await sistema?.cerrar();
  await base?.cerrar();
});

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

describe('POST /recepcion/adjuntos', () => {
  test('201 AdjuntoTemporal; 422 con motivo; 413; 400 sin clase; 401 sin sesión; 403 de otro rol', async () => {
    const ok = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('a'));
    expect(ok.status).toBe(201);
    cumple(ok);

    const malo = await subirAdjuntoPersonal(
      operador,
      'DIGITALIZADO',
      ejecutableRenombrado(),
      'x.pdf',
    );
    expect(malo.status).toBe(422);
    cumple(malo);

    const grande = await subirAdjuntoPersonal(
      operador,
      'DIGITALIZADO',
      Buffer.concat([await pdfValido('grande'), Buffer.alloc(1_200_000)]),
    );
    expect(grande.status).toBe(413);
    cumple(grande);

    const sinClase = await conSesion(
      operador,
      request(sistema.app)
        .post(`${API_PERSONAL}/adjuntos`)
        .set(CSRF)
        .attach('archivo', await pdfValido('b'), 'b.pdf'),
    );
    expect(sinClase.status).toBe(400);
    cumple(sinClase);

    const anonimo = await request(sistema.app)
      .post(`${API_PERSONAL}/adjuntos`)
      .set(CSRF)
      .field('clase', 'SOLICITUD')
      .attach('archivo', await pdfValido('c'), 'c.pdf');
    expect(anonimo.status).toBe(401);
    cumple(anonimo);

    const otro = await sesionDe(base, sistema.app, 'USUARIO_AREA');
    const prohibido = await subirAdjuntoPersonal(otro, 'SOLICITUD', await pdfValido('d'));
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });
});

describe('POST /recepcion/expedientes', () => {
  const cuerpo = async () => ({
    ingreso: { tipoTramiteId: tipo.tipoId },
    administrado: administradoPresencial(),
    adjuntos: [
      (await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido(randomUUID()))).body
        .id as string,
    ],
  });

  test('201 RegistroConClave; 200 Cargo repetido; 400; 409; 428; 401; 403', async () => {
    const clave = randomUUID();
    const c = await cuerpo();
    const creado = await registrarPresencial(operador, c, clave);
    expect(creado.status).toBe(201);
    cumple(creado);
    const repetido = await registrarPresencial(operador, c, clave);
    expect(repetido.status).toBe(200);
    cumple(repetido);

    const mal = await registrarPresencial(operador, { ...(await cuerpo()), recibidoEn: 'ayer' });
    expect(mal.status).toBe(400);
    cumple(mal);

    const tipoInexistente = await registrarPresencial(operador, {
      ...(await cuerpo()),
      ingreso: { tipoTramiteId: randomUUID() },
    });
    expect(tipoInexistente.status).toBe(409);
    cumple(tipoInexistente);

    const sinClave = await registrarPresencial(operador, await cuerpo(), null);
    expect(sinClave.status).toBe(428);
    cumple(sinClave);

    const anonimo = await request(sistema.app)
      .post(`${API_PERSONAL}/expedientes`)
      .set(CSRF)
      .set('Idempotency-Key', randomUUID())
      .send(await cuerpo());
    expect(anonimo.status).toBe(401);
    cumple(anonimo);

    const otro = await sesionDe(base, sistema.app, 'USUARIO_AREA');
    const prohibido = await registrarPresencial(otro, await cuerpo());
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });
});

describe('GET y POST /recepcion/expedientes/{id}/cargo', () => {
  test('200 PDF en ambos; 404; 422 CLAVE_INCORRECTA; 401; 403', async () => {
    const adjunto = (await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido('e')))
      .body.id as string;
    const creado = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipo.tipoId },
      administrado: administradoPresencial(),
      adjuntos: [adjunto],
    });
    const id = creado.body.id as string;

    const reimpresion = await reimprimirCargo(operador, id);
    expect(reimpresion.status).toBe(200);
    cumple(reimpresion);

    const conClave = await imprimirCargoConClave(operador, id, creado.body.claveConsulta);
    expect(conClave.status).toBe(200);
    cumple(conClave);

    const mala = await imprimirCargoConClave(operador, id, 'AAAA-AAAA-AAAA');
    expect(mala.status).toBe(422);
    cumple(mala);

    const inexistente = await reimprimirCargo(operador, randomUUID());
    expect(inexistente.status).toBe(404);
    cumple(inexistente);

    const anonimo = await request(sistema.app).get(`${API_PERSONAL}/expedientes/${id}/cargo`);
    expect(anonimo.status).toBe(401);
    cumple(anonimo);

    const otro = await sesionDe(base, sistema.app, 'USUARIO_AREA');
    const prohibido = await reimprimirCargo(otro, id);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });
});
