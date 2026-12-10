// T042 — Atomicidad (research D3, ADR-011): si el historial no se puede escribir, no queda la
// derivación, ni la revisión, ni la marca de derivado.
// T174 — Lo mismo al confirmar la recepción.
// T135 — Lo mismo al devolver: ni el cierre ni la derivación inversa.
import { randomUUID } from 'node:crypto';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual } from '../soporte/ingreso-virtual.js';
import { crearTipoDePrueba } from '../soporte/catalogo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { confirmarRecepcion, crearArea, derivar, devolver, sesionDe } from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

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
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

test('un fallo al registrar el evento revierte todo', async () => {
  const tipo = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);
  const ingreso = await presentarVirtual(
    { app: sistema.app, mailpit },
    tipo.tipoId,
    `atomico.${randomUUID().slice(0, 8)}@correo.pe`,
  );
  await base.superusuario.query(`
    CREATE FUNCTION historial.fallar_derivado() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fallo forzado'; END; $$;
    CREATE TRIGGER fallar_derivado BEFORE INSERT ON historial.evento
      FOR EACH ROW WHEN (NEW.accion = 'EXPEDIENTE_DERIVADO')
      EXECUTE FUNCTION historial.fallar_derivado();
  `);
  try {
    const res = await derivar(operador, ingreso.id, { areaId: destino });
    expect(res.status).toBe(500);
  } finally {
    await base.superusuario.query(`
      DROP TRIGGER fallar_derivado ON historial.evento;
      DROP FUNCTION historial.fallar_derivado();
    `);
  }
  const contar = async (sql: string) => (await base.superusuario.query(sql, [ingreso.id])).rowCount;
  expect(await contar('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1')).toBe(0);
  expect(
    await contar(
      `SELECT 1 FROM recepcion.expediente
        WHERE id = $1 AND (revisado_en IS NOT NULL OR derivado_en IS NOT NULL)`,
    ),
  ).toBe(0);
  expect(
    await contar(
      `SELECT 1 FROM historial.evento WHERE entidad_id = $1 AND accion = 'INGRESO_REVISADO'`,
    ),
  ).toBe(0);

  // Sin el fallo, la misma derivación se registra.
  expect((await derivar(operador, ingreso.id, { areaId: destino })).status).toBe(201);
});

// T174 — Principio I: si el evento de la recepción no se puede registrar, la derivación sigue
// pendiente y sin datos de recepción.
test('un fallo del historial al confirmar la recepción deja la derivación PENDIENTE_RECEPCION', async () => {
  const tipo = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);
  const receptor = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
  const ingreso = await presentarVirtual(
    { app: sistema.app, mailpit },
    tipo.tipoId,
    `recepcion.${randomUUID().slice(0, 8)}@correo.pe`,
  );
  const derivada = await derivar(operador, ingreso.id, { areaId: destino });
  expect(derivada.status).toBe(201);
  const derivacionId = derivada.body.derivaciones[0].id as string;

  await base.superusuario.query(`
    CREATE FUNCTION historial.fallar_recibida() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fallo forzado'; END; $$;
    CREATE TRIGGER fallar_recibida BEFORE INSERT ON historial.evento
      FOR EACH ROW WHEN (NEW.accion = 'DERIVACION_RECIBIDA')
      EXECUTE FUNCTION historial.fallar_recibida();
  `);
  try {
    expect((await confirmarRecepcion(receptor, derivacionId)).status).toBe(500);
  } finally {
    await base.superusuario.query(`
      DROP TRIGGER fallar_recibida ON historial.evento;
      DROP FUNCTION historial.fallar_recibida();
    `);
  }
  const { rows } = await base.superusuario.query(
    'SELECT estado, recibida_en, recibida_por FROM derivacion.derivacion WHERE id = $1',
    [derivacionId],
  );
  expect(rows[0]).toEqual({
    estado: 'PENDIENTE_RECEPCION',
    recibida_en: null,
    recibida_por: null,
  });

  // Sin el fallo, la recepción se confirma.
  expect((await confirmarRecepcion(receptor, derivacionId)).status).toBe(200);
});

// T135 — Principio I y D3: si el evento de la devolución no se puede registrar, no queda ni la
// derivación original cerrada ni la derivación inversa ni la operación.
test('un fallo del historial al devolver no deja cierre, derivación nueva ni operación', async () => {
  const tipo = await crearTipoDePrueba(base, { costo: '0' });
  const operador = await sesionDe(base, sistema.app);
  const destino = await crearArea(base);
  const receptor = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
  const ingreso = await presentarVirtual(
    { app: sistema.app, mailpit },
    tipo.tipoId,
    `devolver.${randomUUID().slice(0, 8)}@correo.pe`,
  );
  const derivada = await derivar(operador, ingreso.id, { areaId: destino });
  const derivacionId = derivada.body.derivaciones[0].id as string;
  expect((await confirmarRecepcion(receptor, derivacionId)).status).toBe(200);
  const antes = (
    await base.superusuario.query('SELECT * FROM derivacion.derivacion WHERE id = $1', [
      derivacionId,
    ])
  ).rows[0];

  await base.superusuario.query(`
    CREATE FUNCTION historial.fallar_devuelta() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fallo forzado'; END; $$;
    CREATE TRIGGER fallar_devuelta BEFORE INSERT ON historial.evento
      FOR EACH ROW WHEN (NEW.accion = 'DERIVACION_DEVUELTA')
      EXECUTE FUNCTION historial.fallar_devuelta();
  `);
  try {
    expect((await devolver(receptor, derivacionId, 'No corresponde.')).status).toBe(500);
  } finally {
    await base.superusuario.query(`
      DROP TRIGGER fallar_devuelta ON historial.evento;
      DROP FUNCTION historial.fallar_devuelta();
    `);
  }
  const despues = (
    await base.superusuario.query('SELECT * FROM derivacion.derivacion WHERE id = $1', [
      derivacionId,
    ])
  ).rows[0];
  expect(despues).toEqual(antes);
  expect(
    (
      await base.superusuario.query(
        'SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1',
        [ingreso.id],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    (
      await base.superusuario.query(
        `SELECT 1 FROM derivacion.operacion WHERE tipo = 'DEVOLUCION' AND usuario_id = $1`,
        [receptor.usuarioId],
      )
    ).rowCount,
  ).toBe(0);

  // Sin el fallo, la misma devolución se registra.
  expect((await devolver(receptor, derivacionId, 'No corresponde.')).status).toBe(201);
});
