// T016 — El aviso de la respuesta (H1-E2, H1-E3; FR-006, SC-004; research D12): con correo se
// encola `AVISO_RESPUESTA` en la misma transacción, el texto no lleva la respuesta, los documentos
// ni la clave, y un fallo del correo no revierte la respuesta (el estado se ve en el detalle).
import { randomUUID } from 'node:crypto';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  administradoPresencial,
  confirmarRecepcion,
  crearArea,
  derivar,
  listarRespuestas,
  registrarPresencial,
  responder,
  sesionDe,
  subirAdjuntoPersonal,
  subirAdjuntoRespuesta,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';

const CORREO_OK = 'ok.administrado@correo.pe';
const CORREO_RECHAZADO = 'rechazado.administrado@correo.pe';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let secretaria: SesionDePersonal;
let destino: string;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  // Mailpit solo acepta los correos que empiezan con "ok.": el otro destinatario falla en RCPT TO.
  mailpit = await iniciarMailpit({ destinatariosPermitidos: '^ok\\.' });
  sistema = await iniciarAplicacionDePruebas(
    base,
    {
      SMTP_SERVIDOR: mailpit.smtp.servidor,
      SMTP_PUERTO: String(mailpit.smtp.puerto),
      CORREO_REMITENTE: 'mesa-partes@pruebas.local',
      AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS,
      RESPUESTA_AVISO_URL: 'https://mesa.pruebas.pe/seguimiento',
    },
    { tareas: true },
  );
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  destino = await crearArea(base);
  secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;

/** Un ingreso (con o sin correo) derivado al área, con la atención ya recibida. */
async function expediente(correo?: string) {
  const adjunto = await subirAdjuntoPersonal(
    operador,
    'DIGITALIZADO',
    await pdfValido(randomUUID()),
  );
  const reg = await registrarPresencial(operador, {
    ingreso: { tipoTramiteId: tipo.tipoId },
    administrado: administradoPresencial(correo ? { correo } : {}),
    adjuntos: [adjunto.body.id],
  });
  expect(reg.status).toBe(201);
  const der = await derivar(operador, reg.body.id, { areaId: destino });
  expect(der.status).toBe(201);
  expect((await confirmarRecepcion(secretaria, der.body.derivaciones[0].id)).status).toBe(200);
  return { id: reg.body.id as string, claveConsulta: reg.body.claveConsulta as string };
}

async function esperar<T>(fn: () => Promise<T | null | undefined>, limiteMs = 30_000): Promise<T> {
  const hasta = Date.now() + limiteMs;
  for (;;) {
    const r = await fn();
    if (r) return r;
    if (Date.now() > hasta) throw new Error('Se agotó la espera');
    await new Promise((r2) => setTimeout(r2, 300));
  }
}

describe('aviso al administrado', () => {
  test('con correo: se encola en la misma transacción y llega sin el contenido ni la clave', async () => {
    await mailpit.borrarMensajes();
    const { id, claveConsulta } = await expediente(CORREO_OK);
    const adjunto = await subirAdjuntoRespuesta(secretaria, await pdfValido('contenido secreto'));
    const res = await responder(secretaria, id, {
      texto: 'Texto reservado de la respuesta.',
      adjuntos: [adjunto.body.id],
    });
    expect(res.status).toBe(201);

    // Misma transacción: la fila del envío existe y la respuesta guarda su id (D12).
    const [respuesta] = await filas('SELECT envio_id FROM respuestas.respuesta WHERE id = $1', [
      res.body.id,
    ]);
    const [envio] = await filas(
      'SELECT plantilla, referencia_id, incluye_clave FROM notificaciones.envio WHERE id = $1',
      [respuesta!.envio_id],
    );
    expect(envio).toMatchObject({
      plantilla: 'AVISO_RESPUESTA',
      referencia_id: id,
      incluye_clave: false,
    });

    const mensaje = await mailpit.esperarMensaje(CORREO_OK, (m) => /respuesta/i.test(m.Subject));
    expect(mensaje.Attachments).toHaveLength(0);
    const contenido = `${mensaje.Subject}\n${mensaje.Text}\n${mensaje.HTML}`;
    expect(contenido).toContain('https://mesa.pruebas.pe/seguimiento');
    expect(contenido).not.toContain('Texto reservado');
    expect(contenido).not.toContain('resolucion.pdf');
    expect(contenido).not.toContain(claveConsulta);
  });

  test('el estado del envío se ve en el detalle de la respuesta', async () => {
    const { id } = await expediente(CORREO_OK);
    const res = await responder(secretaria, id);
    expect(res.body.aviso.estado).toBe('PENDIENTE');
    const enviado = await esperar(async () => {
      const lista = await listarRespuestas(secretaria, id);
      return lista.body[0]?.aviso?.estado === 'ENVIADO' ? lista.body[0] : null;
    });
    expect(enviado.aviso.intentos).toBeGreaterThanOrEqual(1);
  });

  test('sin correo: no hay aviso ni error', async () => {
    const { id } = await expediente();
    const res = await responder(secretaria, id);
    expect(res.status).toBe(201);
    expect(res.body.aviso).toEqual({ estado: 'SIN_CORREO' });
    expect(
      await filas(
        `SELECT 1 FROM notificaciones.envio WHERE referencia_id = $1 AND plantilla = 'AVISO_RESPUESTA'`,
        [id],
      ),
    ).toHaveLength(0);
  });

  test('un fallo del correo no revierte la respuesta y se ve como FALLIDO', async () => {
    const { id } = await expediente(CORREO_RECHAZADO);
    const res = await responder(secretaria, id, { texto: 'Se responde igual.' });
    expect(res.status).toBe(201);
    const fallido = await esperar(async () => {
      const lista = await listarRespuestas(secretaria, id);
      return lista.body[0]?.aviso?.estado === 'FALLIDO' ? lista.body[0] : null;
    });
    expect(fallido.texto).toBe('Se responde igual.');
    expect(
      await filas('SELECT 1 FROM respuestas.respuesta WHERE expediente_id = $1', [id]),
    ).toHaveLength(1);
  });
});
