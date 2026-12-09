// T042 — Atomicidad (research D3, ADR-011): si el historial no se puede escribir, no queda la
// derivación, ni la revisión, ni la marca de derivado.
import { randomUUID } from 'node:crypto';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual } from '../soporte/ingreso-virtual.js';
import { crearTipoDePrueba } from '../soporte/catalogo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearArea, derivar, sesionDe } from '../soporte/personal.js';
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
