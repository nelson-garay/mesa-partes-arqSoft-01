/**
 * PostgresContadoresIntentos (T060; research D2, ADR-017). Cada reserva y cada devolución es UNA
 * sentencia autónoma con el `pool` (autocommit), fuera de la unidad de trabajo: NUNCA
 * `clienteActual(pool)`. Así se confirma antes de verificar la clave, no retiene el candado de fila
 * durante Argon2id y persiste aunque falle el evento. El reloj es el de la base (`now()`); el
 * máximo y las ventanas son parámetros (AC07), no se guardan en la fila.
 */
import type pg from 'pg';
import type { ContadoresDeIntentos } from '../domain/contadores-intentos.port.js';
import type {
  LimiteIntentos,
  ResultadoReserva,
  TipoContador,
} from '../domain/politica-intentos.js';

/**
 * $1 tipo, $2 clave, $3 máximo, $4 ventana (min), $5 bloqueo (min).
 * - Un bloqueo vigente manda: no suma ni se extiende.
 * - Ventana vencida o bloqueo vencido: se reinicia en 1.
 * - Si los intentos superan el máximo y no hay bloqueo, se fija `bloqueado_hasta`.
 * `fijo` es verdadero solo para la sentencia que fijó el bloqueo (su `now()` es único).
 */
const RESERVAR = `
  INSERT INTO consulta.contador_intento AS c
         (tipo, clave, ventana_desde, intentos, bloqueado_hasta, actualizado_en)
  VALUES ($1, $2, now(), 1,
          CASE WHEN 1 > $3::int THEN now() + make_interval(mins => $5::int) END, now())
  ON CONFLICT (tipo, clave) DO UPDATE SET
    ventana_desde = CASE
      WHEN c.bloqueado_hasta > now() THEN c.ventana_desde
      WHEN c.bloqueado_hasta <= now()
        OR now() >= c.ventana_desde + make_interval(mins => $4::int) THEN now()
      ELSE c.ventana_desde END,
    intentos = CASE
      WHEN c.bloqueado_hasta > now() THEN c.intentos
      WHEN c.bloqueado_hasta <= now()
        OR now() >= c.ventana_desde + make_interval(mins => $4::int) THEN 1
      ELSE c.intentos + 1 END,
    bloqueado_hasta = CASE
      WHEN c.bloqueado_hasta > now() THEN c.bloqueado_hasta
      WHEN c.bloqueado_hasta <= now()
        OR now() >= c.ventana_desde + make_interval(mins => $4::int)
        THEN CASE WHEN 1 > $3::int THEN now() + make_interval(mins => $5::int) END
      WHEN c.intentos + 1 > $3::int THEN now() + make_interval(mins => $5::int)
      ELSE NULL END,
    actualizado_en = now()
  RETURNING c.intentos, c.ventana_desde, c.bloqueado_hasta,
            (c.bloqueado_hasta IS NOT NULL
             AND c.bloqueado_hasta = now() + make_interval(mins => $5::int)) AS fijo,
            (c.bloqueado_hasta IS NULL) AS permitido`;

/** Sobre la misma ventana (a milisegundos: JavaScript no guarda microsegundos), sin desbloquear. */
const DEVOLVER = `
  UPDATE consulta.contador_intento
     SET intentos = greatest(intentos - 1, 0), actualizado_en = now()
   WHERE tipo = $1 AND clave = $2
     AND date_trunc('milliseconds', ventana_desde) = $3
     AND bloqueado_hasta IS NULL`;

const LIMPIAR = `
  DELETE FROM consulta.contador_intento
   WHERE actualizado_en < now() - interval '2 hours'
     AND (bloqueado_hasta IS NULL OR bloqueado_hasta <= now())`;

export class PostgresContadoresIntentos implements ContadoresDeIntentos {
  constructor(private readonly pool: pg.Pool) {}

  async reservar(
    tipo: TipoContador,
    clave: Buffer,
    limite: LimiteIntentos,
  ): Promise<ResultadoReserva> {
    const { rows } = await this.pool.query<{
      intentos: number;
      ventana_desde: Date;
      bloqueado_hasta: Date | null;
      fijo: boolean;
      permitido: boolean;
    }>(RESERVAR, [tipo, clave, limite.intentos, limite.ventanaMinutos, limite.bloqueoMinutos]);
    const f = rows[0]!;
    return {
      permitido: f.permitido,
      bloqueadoHasta: f.bloqueado_hasta,
      fijoElBloqueo: f.fijo,
      intentos: f.intentos,
      ventanaDesde: f.ventana_desde,
    };
  }

  async devolver(tipo: TipoContador, clave: Buffer, reserva: ResultadoReserva): Promise<void> {
    await this.pool.query(DEVOLVER, [tipo, clave, reserva.ventanaDesde]);
  }

  async limpiar(): Promise<number> {
    return (await this.pool.query(LIMPIAR)).rowCount ?? 0;
  }
}
