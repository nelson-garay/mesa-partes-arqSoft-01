// T023 — Envío real con Mailpit y pg-boss (research D7, D13; FR-023): encolado en la misma
// transacción, contenido borrado al terminar, clasificación de errores y reintentos.
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import {
  esperarA,
  iniciarNotificacionesDePruebas,
  interruptorTcp,
} from '../soporte/notificaciones.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit();
});
afterAll(async () => {
  await mailpit.detener();
  await base.cerrar();
});

const mensaje = (destinatario: string) => ({
  plantilla: 'CARGO_RECEPCION' as const,
  destinatario,
  referencia: {
    tipo: 'EXPEDIENTE' as const,
    id: '0193a5c2-0000-7000-8000-000000000002',
    etiqueta: 'EXP-2026-000001',
  },
  asunto: 'Cargo de recepción EXP-2026-000001',
  texto: 'Clave de consulta: 7K3Q-M9TX-2HDV',
  html: '<p>Clave de consulta: 7K3Q-M9TX-2HDV</p>',
  adjuntos: [
    {
      nombre: 'cargo.pdf',
      tipo: 'application/pdf' as const,
      contenido: Buffer.from('%PDF-1.7 cargo'),
    },
  ],
  incluyeClave: true,
});

const envio = async (id: string) =>
  (await base.superusuario.query('SELECT * FROM notificaciones.envio WHERE id = $1', [id])).rows[0];
const eventosDe = async (id: string) =>
  (
    await base.superusuario.query(
      `SELECT accion, actor_tipo, detalle FROM historial.evento
        WHERE entidad_tipo = 'NOTIFICACION' AND entidad_id = $1 ORDER BY secuencia`,
      [id],
    )
  ).rows;

const correoDe = (m: MailpitDePruebas, opciones: { usuario?: string; clave?: string } = {}) => ({
  servidor: m.smtp.servidor,
  puerto: m.smtp.puerto,
  seguro: false,
  remitente: 'mesa-partes@pruebas.local',
  ...opciones,
});

test('si la transacción se revierte, no queda ni el envío ni el trabajo de pg-boss', async () => {
  const s = await iniciarNotificacionesDePruebas(base, {
    correo: correoDe(mailpit),
    nombreCola: 'pruebas.revertir',
  });
  try {
    let id = '';
    await expect(
      s.uow.ejecutar(async () => {
        id = (await s.notificaciones.programar(mensaje('revertido@ejemplo.pe'))).envioId;
        throw new Error('el registro falló');
      }),
    ).rejects.toThrow('el registro falló');
    expect(await envio(id)).toBeUndefined();
    const trabajos = await base.superusuario.query(
      "SELECT count(*)::int AS n FROM pgboss.job WHERE name = 'pruebas.revertir'",
    );
    expect(trabajos.rows[0].n).toBe(0);
  } finally {
    await s.cerrar();
  }
});

test('confirmado: llega a Mailpit con el PDF, queda ENVIADO y sin contenido cifrado', async () => {
  const s = await iniciarNotificacionesDePruebas(base, {
    correo: correoDe(mailpit),
    nombreCola: 'pruebas.enviar',
  });
  try {
    const { envioId } = await s.uow.ejecutar(() =>
      s.notificaciones.programar(mensaje('ana@ejemplo.pe')),
    );
    const recibido = await mailpit.esperarMensaje('ana@ejemplo.pe');
    expect(recibido.Subject).toBe('Cargo de recepción EXP-2026-000001');
    const [pdf] = await mailpit.adjuntosDe(recibido);
    expect(pdf?.contenido.toString()).toBe('%PDF-1.7 cargo');
    const fila = await esperarA(async () => {
      const f = await envio(envioId);
      return f?.estado === 'ENVIADO' ? f : null;
    });
    expect(fila).toMatchObject({ contenido_cifrado: null, intentos: 1 });
    expect((await eventosDe(envioId)).map((e) => e.accion)).toEqual([
      'NOTIFICACION_PROGRAMADA',
      'NOTIFICACION_ENVIADA',
    ]);
  } finally {
    await s.cerrar();
  }
});

test('destinatario rechazado en RCPT TO → FALLIDO al primer intento con causa DESTINATARIO', async () => {
  const estricto = await iniciarMailpit({ destinatariosPermitidos: '@permitido\\.pe$' });
  const s = await iniciarNotificacionesDePruebas(base, {
    correo: correoDe(estricto),
    nombreCola: 'pruebas.rechazo',
  });
  try {
    const { envioId } = await s.uow.ejecutar(() =>
      s.notificaciones.programar(mensaje('nadie@otro.pe')),
    );
    const fila = await esperarA(async () => {
      const f = await envio(envioId);
      return f?.estado === 'FALLIDO' ? f : null;
    });
    expect(fila).toMatchObject({
      intentos: 1,
      ultima_causa: 'DESTINATARIO',
      contenido_cifrado: null,
    });
    const fallida = (await eventosDe(envioId)).find((e) => e.accion === 'NOTIFICACION_FALLIDA');
    expect(fallida?.detalle).toMatchObject({ intento: 1, definitivo: true, causa: 'DESTINATARIO' });
  } finally {
    await s.cerrar();
    await estricto.detener();
  }
});

test('clave SMTP errónea → sigue PENDIENTE, reintenta y alerta (causa CONFIGURACION)', async () => {
  const conClave = await iniciarMailpit({ autenticacion: { usuario: 'sistema', clave: 'buena' } });
  const s = await iniciarNotificacionesDePruebas(base, {
    correo: correoDe(conClave, { usuario: 'sistema', clave: 'mala' }),
    reintentos: { limite: 5, esperaSegundos: 30, esperaMaximaSegundos: 30 },
    nombreCola: 'pruebas.autenticacion',
  });
  try {
    const { envioId } = await s.uow.ejecutar(() =>
      s.notificaciones.programar(mensaje('ana@ejemplo.pe')),
    );
    const fila = await esperarA(async () => {
      const f = await envio(envioId);
      return f?.intentos >= 1 ? f : null;
    });
    expect(fila).toMatchObject({ estado: 'PENDIENTE', ultima_causa: 'CONFIGURACION' });
    expect(fila.contenido_cifrado).not.toBeNull();
    expect(s.registros).toContainEqual(
      expect.objectContaining({ alerta: 'SMTP_CONFIGURACION', level: 50 }),
    );
    const fallida = (await eventosDe(envioId)).find((e) => e.accion === 'NOTIFICACION_FALLIDA');
    expect(fallida?.detalle).toMatchObject({ definitivo: false, causa: 'CONFIGURACION' });
  } finally {
    await s.cerrar();
    await conClave.detener();
  }
});

test('con el correo caído reintenta y, al volver, termina ENVIADO; un evento por intento', async () => {
  const interruptor = await interruptorTcp(mailpit.smtp);
  await interruptor.apagar();
  const s = await iniciarNotificacionesDePruebas(base, {
    correo: {
      servidor: '127.0.0.1',
      puerto: interruptor.puerto,
      seguro: false,
      remitente: 'mesa-partes@pruebas.local',
    },
    reintentos: { limite: 6, esperaSegundos: 1, esperaMaximaSegundos: 2 },
    nombreCola: 'pruebas.caido',
  });
  try {
    const { envioId } = await s.uow.ejecutar(() =>
      s.notificaciones.programar(mensaje('vuelve@ejemplo.pe')),
    );
    await esperarA(async () => ((await envio(envioId))?.intentos >= 2 ? true : null));
    await interruptor.encender();
    const fila = await esperarA(async () => {
      const f = await envio(envioId);
      return f?.estado === 'ENVIADO' ? f : null;
    }, 30_000);
    const acciones = (await eventosDe(envioId)).map((e) => e.accion);
    expect(acciones.filter((a) => a === 'NOTIFICACION_FALLIDA').length).toBe(fila.intentos - 1);
    expect(acciones.at(-1)).toBe('NOTIFICACION_ENVIADA');
    await mailpit.esperarMensaje('vuelve@ejemplo.pe');
  } finally {
    await s.cerrar();
    await interruptor.apagar();
  }
});
