// T070 — Verificación de integridad contra PostgreSQL 18 real, con el worker de pg-boss y el
// ancla en disco (FR-029, SC-002, H2-E4, H2-E7). Cada escenario altera el historial "por fuera"
// como superusuario (disparador desactivado) o el archivo del ancla, verifica y lo restaura.
import { rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  esperarVerificacion,
  eventos,
  insertarEnMedio,
  quitarLineaDelAncla,
  recalcularCadena,
  respaldarHistorial,
  sinDisparadores,
  verificarAhora,
} from '../soporte/historial.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let cookie: string;
let rutaAncla: string;
const CLAVE = 'clave del administrador que verifica';
const CRON = '30 3 * * *';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(
    base,
    { HISTORIAL_VERIFICACION_CRON: CRON },
    { tareas: true },
  );
  rutaAncla = entorno.config.historial.anclaRuta;
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin.verifica',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  cookie = cookieDe(await iniciarSesion(entorno.app, 'admin.verifica', CLAVE));
  // Unos cuantos eventos más para tener una cadena con varios eslabones.
  for (let i = 0; i < 4; i++) await iniciarSesion(entorno.app, 'admin.verifica', 'equivocada');
  cookie = cookieDe(await iniciarSesion(entorno.app, 'admin.verifica', CLAVE));
});

afterAll(async () => {
  // Con `?.`: si beforeAll falló a medias, igual se cierra lo que llegó a abrirse.
  await entorno?.cerrar();
  await base?.cerrar();
});

async function eventoDeLaVerificacion(id: string) {
  const { rows } = await base.superusuario.query<{
    accion: string;
    actor_tipo: string;
    detalle: Record<string, unknown>;
  }>(
    `SELECT accion, actor_tipo, detalle FROM historial.evento
      WHERE entidad_tipo = 'HISTORIAL' AND entidad_id = $1`,
    [id],
  );
  return rows;
}

/**
 * Ejecuta la manipulación, verifica y deja el historial y el ancla como estaban. Devuelve la
 * verificación y su evento INTEGRIDAD_*, leído antes de restaurar (la restauración lo quita).
 */
async function verificarTras(manipular: () => Promise<void>) {
  const restaurar = await respaldarHistorial(base.superusuario, rutaAncla);
  try {
    await manipular();
    const verificacion = await verificarAhora(entorno.app, cookie);
    return Object.assign(verificacion, {
      eventos: await eventoDeLaVerificacion(verificacion.id),
    });
  } finally {
    await restaurar();
  }
}

async function alertasDe(verificacionId: string) {
  const { rows } = await base.superusuario.query(
    'SELECT * FROM historial.alerta_integridad WHERE verificacion_id = $1',
    [verificacionId],
  );
  return rows;
}

test('la verificación a pedido responde 202 y luego CORRECTA, con su evento y sin alerta', async () => {
  const res = await request(entorno.app)
    .post('/api/v1/historial/verificaciones')
    .set(CSRF)
    .set('Cookie', cookie);
  expect(res.status).toBe(202);
  expect(res.headers.location).toBe(`/api/v1/historial/verificaciones/${res.body.id}`);
  expect(res.body).toMatchObject({ origen: 'MANUAL', estado: 'PENDIENTE' });

  const v = await esperarVerificacion(entorno.app, cookie, res.body.id as string);
  expect(v).toMatchObject({ estado: 'CORRECTA', primeraSecuenciaAfectada: null });
  expect(v.eventosVerificados).toBe((await eventos(base.superusuario)).length - 1);
  expect(await eventoDeLaVerificacion(v.id)).toEqual([
    expect.objectContaining({ accion: 'INTEGRIDAD_VERIFICADA', actor_tipo: 'SISTEMA' }),
  ]);
  expect(await alertasDe(v.id)).toHaveLength(0);
});

test('un evento alterado como superusuario se detecta con su secuencia (H2-E4)', async () => {
  const v = await verificarTras(() =>
    sinDisparadores(base.superusuario, async (c) => {
      await c.query(
        `UPDATE historial.evento SET detalle = detalle || '{"alterado": true}' WHERE secuencia = 3`,
      );
    }),
  );
  expect(v).toMatchObject({ estado: 'ALTERADA', primeraSecuenciaAfectada: 3 });
  expect(v.eventos).toEqual([expect.objectContaining({ accion: 'INTEGRIDAD_ALTERADA' })]);
  expect(await alertasDe(v.id)).toHaveLength(1);
});

test('un evento alterado con toda la cadena recalculada lo detecta el ancla (NO_COINCIDE_CON_ANCLA)', async () => {
  const v = await verificarTras(() =>
    sinDisparadores(base.superusuario, async (c) => {
      await c.query(
        `UPDATE historial.evento SET entidad_etiqueta = 'Otro nombre' WHERE secuencia = 4`,
      );
      await recalcularCadena(c, 4n);
    }),
  );
  expect(v).toMatchObject({ estado: 'ALTERADA', primeraSecuenciaAfectada: 4 });
  const { rows } = await base.superusuario.query<{
    detalle: { hallazgos: Array<{ tipo: string }> };
  }>('SELECT detalle FROM historial.verificacion_integridad WHERE id = $1', [v.id]);
  expect(rows[0]!.detalle.hallazgos.map((h) => h.tipo)).toEqual(['NO_COINCIDE_CON_ANCLA']);
});

test('un evento insertado en medio, renumerando y recalculando la cadena, se detecta', async () => {
  const v = await verificarTras(() =>
    sinDisparadores(base.superusuario, (c) => insertarEnMedio(c, 2n)),
  );
  expect(v).toMatchObject({ estado: 'ALTERADA', primeraSecuenciaAfectada: 2 });
});

test('borrar los últimos eventos lo detecta el ancla', async () => {
  const total = (await eventos(base.superusuario)).length;
  const v = await verificarTras(() =>
    sinDisparadores(base.superusuario, async (c) => {
      await c.query('DELETE FROM historial.evento WHERE secuencia > $1', [total - 2]);
    }),
  );
  expect(v).toMatchObject({ estado: 'ALTERADA', primeraSecuenciaAfectada: total - 1 });
});

test('un evento sin su línea en el ancla da ERROR, INTEGRIDAD_ERROR y alerta (FR-029)', async () => {
  const v = await verificarTras(() => quitarLineaDelAncla(rutaAncla, 2n));
  expect(v).toMatchObject({ estado: 'ERROR', primeraSecuenciaAfectada: null });
  expect(v.eventos).toEqual([expect.objectContaining({ accion: 'INTEGRIDAD_ERROR' })]);
  expect(await alertasDe(v.id)).toHaveLength(1);
});

test('el ancla vaciada o ausente da ERROR, nunca CORRECTA (H2-E7)', async () => {
  const vaciada = await verificarTras(() => writeFile(rutaAncla, '', 'utf8'));
  expect(vaciada.estado).toBe('ERROR');
  expect(await alertasDe(vaciada.id)).toHaveLength(1);

  const ausente = await verificarTras(() => rm(rutaAncla));
  expect(ausente.estado).toBe('ERROR');
  const { rows } = await base.superusuario.query<{ detalle: { motivo?: string } }>(
    'SELECT detalle FROM historial.verificacion_integridad WHERE id = $1',
    [ausente.id],
  );
  expect(rows[0]!.detalle.motivo).toBe('ANCLA_AUSENTE');
});

test('tras restaurar el historial, la verificación vuelve a ser CORRECTA', async () => {
  expect((await verificarAhora(entorno.app, cookie)).estado).toBe('CORRECTA');
});

test('responde 409 si ya hay una verificación pendiente o en curso', async () => {
  const { rows } = await base.superusuario.query<{ id: string }>(
    `INSERT INTO historial.verificacion_integridad (origen, estado) VALUES ('PROGRAMADA', 'EN_CURSO')
     RETURNING id`,
  );
  try {
    const res = await request(entorno.app)
      .post('/api/v1/historial/verificaciones')
      .set(CSRF)
      .set('Cookie', cookie);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('VERIFICACION_EN_CURSO');
  } finally {
    await base.superusuario.query(
      `UPDATE historial.verificacion_integridad SET estado = 'ERROR' WHERE id = $1`,
      [rows[0]!.id],
    );
  }
});

test('la tarea diaria queda programada con HISTORIAL_VERIFICACION_CRON en America/Lima', async () => {
  const programadas = await entorno.tareas!.getSchedules('historial.verificar-integridad');
  expect(programadas).toEqual([expect.objectContaining({ cron: CRON, timezone: 'America/Lima' })]);
});

test('la tarea programada crea una verificación PROGRAMADA con el id del trabajo de pg-boss', async () => {
  const idTrabajo = await entorno.tareas!.send('historial.verificar-integridad', {});
  expect(idTrabajo).not.toBeNull();
  const limite = Date.now() + 20_000;
  let fila: { origen: string; estado: string } | undefined;
  while (Date.now() < limite) {
    const { rows } = await base.superusuario.query<{ origen: string; estado: string }>(
      'SELECT origen, estado FROM historial.verificacion_integridad WHERE id = $1',
      [idTrabajo],
    );
    fila = rows[0];
    if (fila && ['CORRECTA', 'ALTERADA', 'ERROR'].includes(fila.estado)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  expect(fila).toEqual({ origen: 'PROGRAMADA', estado: 'CORRECTA' });
});

test('solo el Administrador del sistema puede pedir o consultar verificaciones', async () => {
  await crearUsuarioDePrueba(base, { nombreUsuario: 'operador.v', contrasena: CLAVE });
  const operador = cookieDe(await iniciarSesion(entorno.app, 'operador.v', CLAVE));
  const res = await request(entorno.app)
    .post('/api/v1/historial/verificaciones')
    .set(CSRF)
    .set('Cookie', operador);
  expect(res.status).toBe(403);
});
