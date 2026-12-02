// Pool de PostgreSQL ante conexiones inactivas cortadas por el servidor (reinicio de PostgreSQL,
// pg_terminate_backend, un corte de red). PostgreSQL envía 57P01 ("terminating connection due
// to administrator command") a cada conexión; si el pool no tiene manejador de 'error', Node
// lanza una excepción no capturada y el proceso de la API se cae. Con el manejador de crearPool
// el error queda en el log, el pool descarta la conexión y la siguiente consulta abre otra.
import { pino } from 'pino';
import { crearPool } from '../../../src/shared/db/pool.js';
import {
  CLAVE_APP,
  cerrarPool,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from '../soporte/base-de-datos.js';

let base: BaseDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas({ migrar: false });
});

afterAll(async () => {
  await base.cerrar();
});

interface Registro {
  level: number;
  msg: string;
  err?: { code?: string };
}

/** Espera hasta que `condicion` se cumpla (máximo 10 s). */
async function esperarA(condicion: () => boolean, descripcion: string): Promise<void> {
  const limite = Date.now() + 10_000;
  while (!condicion()) {
    if (Date.now() > limite) throw new Error(`No se cumplió a tiempo: ${descripcion}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('si PostgreSQL corta las conexiones inactivas, se registra el error y el pool se recupera', async () => {
  const registros: Registro[] = [];
  const logger = pino(
    { level: 'info' },
    { write: (linea: string) => registros.push(JSON.parse(linea) as Registro) },
  );
  const { contenedor } = base;
  const pool = crearPool(
    {
      servidor: contenedor.getHost(),
      puerto: contenedor.getPort(),
      nombre: 'mesa_partes',
      usuario: 'app_mesa_partes',
      clave: CLAVE_APP,
      maximo: 5,
      aplicacion: 'prueba-corte-de-conexiones',
    },
    logger,
  );

  try {
    // Cinco consultas a la vez dejan cinco conexiones abiertas e inactivas en el pool.
    await Promise.all(Array.from({ length: 5 }, () => pool.query('SELECT pg_sleep(0.05)')));
    expect(pool.idleCount).toBe(5);

    const { rows } = await base.superusuario.query<{ terminada: boolean }>(
      `SELECT pg_terminate_backend(pid) AS terminada FROM pg_stat_activity
        WHERE application_name = 'prueba-corte-de-conexiones'`,
    );
    expect(rows).toHaveLength(5);
    expect(rows.every((f) => f.terminada)).toBe(true);

    // Cada conexión cortada se registra como error (sin excepción no capturada: si la hubiera,
    // Jest marcaría esta prueba como fallida) y el pool la descarta.
    await esperarA(() => pool.totalCount === 0, 'el pool descarta las conexiones cortadas');
    const errores = registros.filter((r) => r.level === 50);
    expect(errores).toHaveLength(5);
    expect(errores.every((r) => r.err?.code === '57P01')).toBe(true);

    // La siguiente consulta abre una conexión nueva y funciona.
    const { rows: despues } = await pool.query<{ uno: number }>('SELECT 1 AS uno');
    expect(despues[0]?.uno).toBe(1);
  } finally {
    await cerrarPool(pool);
  }
});
