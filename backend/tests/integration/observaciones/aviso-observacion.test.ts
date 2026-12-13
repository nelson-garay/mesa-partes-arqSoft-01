// T033 — El aviso de la observación (A7 a A9, A11; FR-009, SC-004; ADR-029): con correo se encola
// `AVISO_OBSERVACION` en la misma transacción y el texto no lleva el motivo ni la clave; sin correo
// no hay aviso; un SMTP rechazado deja la observación vigente con aviso FALLIDO; y si el historial o
// la cola fallan, no queda nada. Escrita, sin correr.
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
  registrarPresencial,
  sesionDe,
  subirAdjuntoPersonal,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { listarObservaciones, observar } from './soporte.js';

const CORREO_OK = 'ok.administrado@correo.pe';
const CORREO_RECHAZADO = 'rechazado.administrado@correo.pe';
const MOTIVO_RESERVADO = 'Motivo reservado: falta la copia del DNI.';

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

/** Un disparador temporal que hace fallar el INSERT en `tabla` (simula historial o cola caídos). */
async function conFallo<T>(tabla: string, condicion: string, fn: () => Promise<T>): Promise<T> {
  const nombre = `falla_${tabla.replace('.', '_')}`;
  await base.superusuario.query(`
    CREATE OR REPLACE FUNCTION public.${nombre}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condicion} THEN RAISE EXCEPTION 'fallo simulado de ${tabla}'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER ${nombre} BEFORE INSERT ON ${tabla}
      FOR EACH ROW EXECUTE FUNCTION public.${nombre}();
  `);
  try {
    return await fn();
  } finally {
    await base.superusuario.query(`
      DROP TRIGGER IF EXISTS ${nombre} ON ${tabla};
      DROP FUNCTION IF EXISTS public.${nombre}();
    `);
  }
}

describe('aviso al administrado', () => {
  test('A7: con correo se encola en la misma transacción y llega sin el motivo ni la clave', async () => {
    await mailpit.borrarMensajes();
    const { id, claveConsulta } = await expediente(CORREO_OK);
    const res = await observar(secretaria, id, { motivo: MOTIVO_RESERVADO });
    expect(res.status).toBe(201);
    expect(res.body.aviso.estado).toBe('PENDIENTE');

    const [obs] = await filas('SELECT envio_id FROM observaciones.observacion WHERE id = $1', [
      res.body.id,
    ]);
    const [envio] = await filas(
      'SELECT plantilla, referencia_id, incluye_clave FROM notificaciones.envio WHERE id = $1',
      [obs!.envio_id],
    );
    expect(envio).toMatchObject({
      plantilla: 'AVISO_OBSERVACION',
      referencia_id: id,
      incluye_clave: false,
    });

    const mensaje = await mailpit.esperarMensaje(CORREO_OK, (m) => /observaci/i.test(m.Subject));
    expect(mensaje.Attachments).toHaveLength(0);
    const contenido = `${mensaje.Subject}\n${mensaje.Text}\n${mensaje.HTML}`;
    expect(contenido).toContain('https://mesa.pruebas.pe/seguimiento');
    expect(contenido).not.toContain('Motivo reservado');
    expect(contenido).not.toContain(claveConsulta);
  });

  test('el estado del envío pasa a ENVIADO y se ve en el listado', async () => {
    const { id } = await expediente(CORREO_OK);
    await observar(secretaria, id);
    const enviado = await esperar(async () => {
      const lista = await listarObservaciones(secretaria, id);
      return lista.body.observaciones[0]?.aviso?.estado === 'ENVIADO'
        ? lista.body.observaciones[0]
        : null;
    });
    expect(enviado.aviso.intentos).toBeGreaterThanOrEqual(1);
  });

  test('A8: sin correo no hay aviso ni error', async () => {
    const { id } = await expediente();
    const res = await observar(secretaria, id);
    expect(res.status).toBe(201);
    expect(res.body.aviso).toEqual({ estado: 'SIN_CORREO' });
    expect(
      await filas(
        `SELECT 1 FROM notificaciones.envio WHERE referencia_id = $1 AND plantilla = 'AVISO_OBSERVACION'`,
        [id],
      ),
    ).toHaveLength(0);
  });

  test('A9: un SMTP rechazado no revierte la observación y se ve como FALLIDO', async () => {
    const { id } = await expediente(CORREO_RECHAZADO);
    const res = await observar(secretaria, id, { motivo: 'Se observa igual.' });
    expect(res.status).toBe(201);
    const fallido = await esperar(async () => {
      const lista = await listarObservaciones(secretaria, id);
      return lista.body.observaciones[0]?.aviso?.estado === 'FALLIDO'
        ? lista.body.observaciones[0]
        : null;
    });
    expect(fallido).toMatchObject({ motivo: 'Se observa igual.', vigente: true });
    expect(
      await filas('SELECT 1 FROM observaciones.observacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(1);
  });
});

describe('todo o nada (A11)', () => {
  test('si el historial falla, no queda observación ni aviso', async () => {
    const { id } = await expediente(CORREO_OK);
    const res = await conFallo('historial.evento', `NEW.accion = 'OBSERVACION_REGISTRADA'`, () =>
      observar(secretaria, id),
    );
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(
      await filas('SELECT 1 FROM observaciones.observacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(0);
    expect(
      await filas(
        `SELECT 1 FROM notificaciones.envio WHERE referencia_id = $1 AND plantilla = 'AVISO_OBSERVACION'`,
        [id],
      ),
    ).toHaveLength(0);
  });

  test('si la cola de envíos falla, no queda observación ni evento', async () => {
    const { id } = await expediente(CORREO_OK);
    const res = await conFallo('notificaciones.envio', `NEW.plantilla = 'AVISO_OBSERVACION'`, () =>
      observar(secretaria, id),
    );
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(
      await filas('SELECT 1 FROM observaciones.observacion WHERE expediente_id = $1', [id]),
    ).toHaveLength(0);
    expect(
      await filas(
        `SELECT 1 FROM historial.evento WHERE accion = 'OBSERVACION_REGISTRADA' AND entidad_id = $1`,
        [id],
      ),
    ).toHaveLength(0);
  });
});
