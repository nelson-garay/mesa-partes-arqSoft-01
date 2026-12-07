// T063 — La cookie del personal en las rutas públicas (research D12): llega al servidor, pero las
// rutas públicas la ignoran. Todos los eventos son del ANONIMO o del ADMINISTRADO, nunca del
// operador, y su sesión no cambia.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  administradoDePrueba,
  API,
  AVISO_RUTA_PRUEBAS,
  conIp,
  leerCodigo,
} from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let gratuito: TipoDePrueba;
const CLAVE = 'una frase larga para el operador';
const CORREO = 'persona.del.personal@correo.pe';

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
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

test('con la cookie válida de un operador, el portal sigue siendo anónimo', async () => {
  const operadorId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'operador.sin.mezcla',
    contrasena: CLAVE,
  });
  const cookie = cookieDe(await iniciarSesion(sistema.app, 'operador.sin.mezcla', CLAVE));
  const antes = await base.superusuario.query(
    'SELECT ultima_actividad FROM administracion.sesion WHERE usuario_id = $1',
    [operadorId],
  );
  expect(antes.rows).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 50));

  const api = (r: request.Test) => conIp(r.set('Cookie', cookie));
  await mailpit.borrarMensajes();
  const pedido = await api(
    request(sistema.app).post(`${API}/verificaciones-correo`).set(CSRF).send({ correo: CORREO }),
  );
  expect(pedido.status).toBe(202);
  const codigo = await leerCodigo(mailpit, CORREO);
  const confirmado = await api(
    request(sistema.app)
      .post(`${API}/verificaciones-correo/${pedido.body.id}/confirmacion`)
      .set(CSRF)
      .send({ codigoVerificacion: codigo }),
  );
  expect(confirmado.status).toBe(200);
  const token = confirmado.body.tokenEnvio as string;

  const adjunto = await api(
    request(sistema.app)
      .post(`${API}/adjuntos`)
      .set(CSRF)
      .set('X-Token-Envio', token)
      .field('clase', 'SOLICITUD')
      .attach('archivo', await pdfValido('con cookie'), 'solicitud.pdf'),
  );
  expect(adjunto.status).toBe(201);

  const creado = await api(
    request(sistema.app)
      .post(`${API}/expedientes`)
      .set(CSRF)
      .set('X-Token-Envio', token)
      .set('Idempotency-Key', randomUUID())
      .send({
        ingreso: { tipoTramiteId: gratuito.tipoId },
        administrado: administradoDePrueba(CORREO),
        adjuntos: [adjunto.body.id],
      }),
  );
  expect(creado.status).toBe(201);

  // Ningún evento del portal es del operador.
  const { rows: eventos } = await base.superusuario.query<{
    accion: string;
    actor_tipo: string;
    actor_id: string | null;
    actor_nombre_usuario: string | null;
  }>(
    `SELECT accion, actor_tipo, actor_id, actor_nombre_usuario FROM historial.evento
      WHERE accion IN ('VERIFICACION_CORREO_SOLICITADA','EXPEDIENTE_REGISTRADO','DOCUMENTO_INCORPORADO')`,
  );
  expect(eventos.length).toBeGreaterThanOrEqual(3);
  for (const e of eventos) {
    expect(['ANONIMO', 'ADMINISTRADO']).toContain(e.actor_tipo);
    expect(e.actor_id).toBeNull();
    expect(e.actor_nombre_usuario).not.toBe('operador.sin.mezcla');
  }
  const { rows: delOperador } = await base.superusuario.query(
    `SELECT 1 FROM historial.evento WHERE actor_id = $1 AND accion <> 'INICIO_SESION_EXITOSO'`,
    [operadorId],
  );
  expect(delOperador).toHaveLength(0);

  // El expediente es virtual, sin registrador, y el documento es del administrado.
  const { rows: exp } = await base.superusuario.query(
    'SELECT canal, registrado_por FROM recepcion.expediente WHERE id = $1',
    [creado.body.id],
  );
  expect(exp[0]).toMatchObject({ canal: 'VIRTUAL', registrado_por: null });
  const { rows: doc } = await base.superusuario.query(
    'SELECT incorporado_por_tipo, incorporado_por_id FROM recepcion.documento WHERE expediente_id = $1',
    [creado.body.id],
  );
  expect(doc[0]).toMatchObject({ incorporado_por_tipo: 'ADMINISTRADO', incorporado_por_id: null });

  // La sesión del operador no cambió.
  const despues = await base.superusuario.query(
    'SELECT ultima_actividad FROM administracion.sesion WHERE usuario_id = $1',
    [operadorId],
  );
  expect(despues.rows[0].ultima_actividad).toEqual(antes.rows[0].ultima_actividad);
});
