// T042 — ContadoresDeIntentos con PostgreSQL real (005, research D2, ADR-017; SC-006): la reserva
// es una sola sentencia atómica y exacta bajo concurrencia, el bloqueo no se extiende, vence solo, y
// reservar o devolver con el `pool` no depende de ninguna transacción del llamador.
import { randomBytes } from 'node:crypto';
import {
  PoliticaIntentos,
  type EstadoContador,
} from '../../../src/modules/consulta/domain/politica-intentos.js';
import { PostgresContadoresIntentos } from '../../../src/modules/consulta/infrastructure/postgres-contadores-intentos.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

const CODIGO = { intentos: 5, ventanaMinutos: 15, bloqueoMinutos: 15 };
const ORIGEN = { intentos: 20, ventanaMinutos: 60, bloqueoMinutos: 60 };

let base: BaseDePruebas;
let contadores: PostgresContadoresIntentos;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  contadores = new PostgresContadoresIntentos(base.app);
});
afterAll(async () => {
  await base?.cerrar();
});

const clave = () => randomBytes(32);
const fila = async (tipo: string, k: Buffer) =>
  (
    await base.superusuario.query(
      'SELECT intentos, bloqueado_hasta, ventana_desde FROM consulta.contador_intento WHERE tipo = $1 AND clave = $2',
      [tipo, k],
    )
  ).rows[0] as { intentos: number; bloqueado_hasta: Date | null; ventana_desde: Date } | undefined;

/** Mueve el reloj de un contador hacia atrás (la base usa su propio `now()`). */
const envejecer = (tipo: string, k: Buffer, minutos: number) =>
  base.superusuario.query(
    `UPDATE consulta.contador_intento
        SET ventana_desde = ventana_desde - make_interval(mins => $3::int),
            bloqueado_hasta = bloqueado_hasta - make_interval(mins => $3::int),
            actualizado_en = actualizado_en - make_interval(mins => $3::int)
      WHERE tipo = $1 AND clave = $2`,
    [tipo, k, minutos],
  );

describe('reservar', () => {
  test('los intentos 1 a 5 pasan y el sexto fija el bloqueo una sola vez', async () => {
    const k = clave();
    const r = [];
    for (let i = 0; i < 8; i++) r.push(await contadores.reservar('CODIGO', k, CODIGO));
    expect(r.slice(0, 5).every((x) => x.permitido)).toBe(true);
    expect(r.slice(5).every((x) => !x.permitido)).toBe(true);
    expect(r.filter((x) => x.fijoElBloqueo)).toHaveLength(1);
    expect(r[5]!.fijoElBloqueo).toBe(true);
    // Los bloqueados no suman ni extienden el bloqueo.
    expect((await fila('CODIGO', k))!.intentos).toBe(6);
    expect(r[7]!.bloqueadoHasta!.getTime()).toBe(r[5]!.bloqueadoHasta!.getTime());
  });

  test('100 reservas en paralelo sobre un código dejan pasar a lo sumo 5 (SC-006)', async () => {
    const k = clave();
    const r = await Promise.all(
      Array.from({ length: 100 }, () => contadores.reservar('CODIGO', k, CODIGO)),
    );
    expect(r.filter((x) => x.permitido)).toHaveLength(5);
    expect(r.filter((x) => x.fijoElBloqueo)).toHaveLength(1);
  });

  test('el bloqueo vence solo y la siguiente reserva reinicia la ventana', async () => {
    const k = clave();
    for (let i = 0; i < 6; i++) await contadores.reservar('CODIGO', k, CODIGO);
    await envejecer('CODIGO', k, 16);
    const r = await contadores.reservar('CODIGO', k, CODIGO);
    expect(r.permitido).toBe(true);
    expect(r.intentos).toBe(1);
    expect((await fila('CODIGO', k))!.bloqueado_hasta).toBeNull();
  });

  test('una ventana vencida sin bloqueo reinicia el conteo', async () => {
    const k = clave();
    for (let i = 0; i < 4; i++) await contadores.reservar('CODIGO', k, CODIGO);
    await envejecer('CODIGO', k, 16);
    expect((await contadores.reservar('CODIGO', k, CODIGO)).intentos).toBe(1);
  });

  test('los contadores de CODIGO y ORIGEN son independientes', async () => {
    const k = clave();
    for (let i = 0; i < 6; i++) await contadores.reservar('CODIGO', k, CODIGO);
    expect((await contadores.reservar('ORIGEN', k, ORIGEN)).permitido).toBe(true);
  });

  test('con los límites configurados rige el valor configurado, no el inicial', async () => {
    const k = clave();
    const r = [];
    for (let i = 0; i < 3; i++) {
      r.push(
        await contadores.reservar('ORIGEN', k, {
          intentos: 2,
          ventanaMinutos: 1,
          bloqueoMinutos: 2,
        }),
      );
    }
    expect(r.map((x) => x.permitido)).toEqual([true, true, false]);
  });

  test('coincide con el modelo en memoria PoliticaIntentos (misma regla, mismo resultado)', async () => {
    const k = clave();
    const politica = new PoliticaIntentos(CODIGO);
    let estado: EstadoContador | null = null;
    for (let i = 0; i < 8; i++) {
      const real = await contadores.reservar('CODIGO', k, CODIGO);
      const modelo = politica.reservar(estado, new Date());
      estado = modelo.estado;
      expect({ p: real.permitido, f: real.fijoElBloqueo, n: real.intentos }).toEqual({
        p: modelo.permitido,
        f: modelo.fijoElBloqueo,
        n: modelo.intentos,
      });
    }
  });
});

describe('devolver', () => {
  test('devolver la reserva de un acierto baja el contador', async () => {
    const k = clave();
    await contadores.reservar('CODIGO', k, CODIGO);
    const r = await contadores.reservar('CODIGO', k, CODIGO);
    await contadores.devolver('CODIGO', k, r);
    expect((await fila('CODIGO', k))!.intentos).toBe(1);
  });

  test('no baja de 0 ni desbloquea un contador bloqueado', async () => {
    const k = clave();
    const primero = await contadores.reservar('CODIGO', k, CODIGO);
    await contadores.devolver('CODIGO', k, primero);
    await contadores.devolver('CODIGO', k, primero);
    expect((await fila('CODIGO', k))!.intentos).toBe(0);

    const b = clave();
    let ultima = await contadores.reservar('CODIGO', b, CODIGO);
    for (let i = 0; i < 5; i++) ultima = await contadores.reservar('CODIGO', b, CODIGO);
    await contadores.devolver('CODIGO', b, ultima);
    const f = (await fila('CODIGO', b))!;
    expect(f.intentos).toBe(6);
    expect(f.bloqueado_hasta).not.toBeNull();
  });
});

describe('autonomía respecto de la unidad de trabajo', () => {
  test('reservar con el pool no se revierte aunque el llamador tenga una transacción que falla', async () => {
    const k = clave();
    const cliente = await base.app.connect();
    try {
      await cliente.query('BEGIN');
      await contadores.reservar('CODIGO', k, CODIGO);
      await cliente.query('ROLLBACK');
    } finally {
      cliente.release();
    }
    expect((await fila('CODIGO', k))!.intentos).toBe(1);
  });

  test('la reserva no retiene el candado de fila: otra reserva del mismo origen no espera', async () => {
    const k = clave();
    await contadores.reservar('ORIGEN', k, ORIGEN);
    const inicio = Date.now();
    // Mientras "verifica" (una espera larga), otra reserva sobre la misma fila no se bloquea.
    const verificando = new Promise((r) => setTimeout(r, 800));
    await contadores.reservar('ORIGEN', k, ORIGEN);
    expect(Date.now() - inicio).toBeLessThan(600);
    await verificando;
  });
});

describe('limpiar', () => {
  test('borra los vencidos y conserva los bloqueos vigentes', async () => {
    const viejo = clave();
    const bloqueado = clave();
    const reciente = clave();
    await contadores.reservar('CODIGO', viejo, CODIGO);
    await contadores.reservar('CODIGO', reciente, CODIGO);
    for (let i = 0; i < 6; i++) await contadores.reservar('CODIGO', bloqueado, CODIGO);
    await base.superusuario.query(
      `UPDATE consulta.contador_intento SET actualizado_en = now() - interval '3 hours'
        WHERE clave = ANY($1::bytea[])`,
      [[viejo, bloqueado]],
    );
    expect(await contadores.limpiar()).toBeGreaterThanOrEqual(1);
    expect(await fila('CODIGO', viejo)).toBeUndefined();
    expect(await fila('CODIGO', bloqueado)).toBeDefined();
    expect(await fila('CODIGO', reciente)).toBeDefined();
  });
});
