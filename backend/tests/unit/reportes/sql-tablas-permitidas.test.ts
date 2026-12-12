// T013 — [PROPUESTA] Mitigación del riesgo de acople por SQL declarado en ADR-018: dependency-cruiser no
// ve el SQL, así que esta prueba fija qué puede nombrar la consulta de `reportes`. Solo las cuatro
// tablas y las ocho columnas de data-model §1, ninguna sentencia de escritura, una sola sentencia y
// ninguna columna con datos personales. La transacción READ ONLY se comprueba con un cliente falso.
import {
  PostgresLecturaDeConteos,
  SQL_CONTEO_GLOBAL,
  SQL_CONTEO_POR_AREA,
} from '../../../src/modules/reportes/infrastructure/postgres-lectura-de-conteos.js';
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';

/** data-model §1: las cuatro tablas y, por tabla, las columnas que la consulta puede leer. */
const COLUMNAS_PERMITIDAS: Record<string, readonly string[]> = {
  'recepcion.expediente': ['id', 'recibido_en'],
  'derivacion.archivo_expediente': ['expediente_id'],
  'respuestas.respuesta': ['expediente_id'],
  'derivacion.derivacion': ['expediente_id', 'area_origen_id', 'area_destino_id', 'archivada_en'],
};
const TABLAS_PERMITIDAS = Object.keys(COLUMNAS_PERMITIDAS);
const TODAS_LAS_COLUMNAS = new Set(Object.values(COLUMNAS_PERMITIDAS).flat());
const TOTAL_DE_COLUMNAS = 8;

/** El SQL sin literales de texto ni comentarios (lo que queda es lo que el motor interpreta). */
const sinLiterales = (sql: string) =>
  sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");

const SENTENCIAS_DE_ESCRITURA = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'CREATE',
  'ALTER',
  'DROP',
  'GRANT',
  'REVOKE',
  'COPY',
  'MERGE',
  'CALL',
  'DO',
  'SET',
  'LOCK',
  'VACUUM',
  'REFRESH',
  'COMMENT',
  'INTO',
  'RETURNING',
  'FOR UPDATE',
  'FOR SHARE',
];

/** Palabras del lenguaje y funciones que puede usar la consulta (no son tablas ni columnas). */
const PALABRAS_DEL_LENGUAJE = new Set(
  [
    'select',
    'from',
    'where',
    'and',
    'as',
    'in',
    'union',
    'is',
    'not',
    'null',
    'exists',
    'group',
    'by',
    'at',
    'time',
    'zone',
    'count',
    'int',
    'date',
    'timestamp',
    'or',
  ].map((p) => p.toLowerCase()),
);

const CONSULTAS: Array<[string, string]> = [
  ['global', SQL_CONTEO_GLOBAL],
  ['por área', SQL_CONTEO_POR_AREA],
];

describe.each(CONSULTAS)('SQL de reportes (%s)', (_nombre, sql) => {
  const limpio = sinLiterales(sql);

  test('solo nombra tablas de la lista permitida (las cuatro, y ninguna otra)', () => {
    const tablas = [...limpio.matchAll(/\b(?:FROM|JOIN)\s+([a-z_]+\.[a-z_]+)/gi)].map((m) =>
      m[1]!.toLowerCase(),
    );
    expect(tablas.length).toBeGreaterThan(0);
    for (const tabla of tablas) expect(TABLAS_PERMITIDAS).toContain(tabla);
    // No hay referencias a esquema.tabla fuera de FROM/JOIN.
    const referencias = [...limpio.matchAll(/\b([a-z_]+)\.([a-z_]+)\b/gi)]
      .map((m) => `${m[1]}.${m[2]}`.toLowerCase())
      .filter((r) =>
        /^(recepcion|derivacion|respuestas|administracion|historial|consulta|notificaciones|public)\./.test(
          r,
        ),
      );
    for (const r of referencias) expect(TABLAS_PERMITIDAS).toContain(r);
  });

  test('no usa JOIN, subconsultas escalares ni SELECT *', () => {
    expect(limpio).not.toMatch(/\bJOIN\b/i);
    expect(limpio).not.toMatch(/SELECT\s+\*/i);
    expect(limpio).not.toMatch(/\.\*/);
  });

  test('cada identificador es una palabra del lenguaje, una columna permitida, una tabla permitida o un alias', () => {
    const esquemas = new Set(TABLAS_PERMITIDAS.map((t) => t.split('.')[0]!));
    const tablas = new Set(TABLAS_PERMITIDAS.map((t) => t.split('.')[1]!));
    // Alias declarados: `FROM esquema.tabla alias` y `AS nombre`.
    const alias = new Set<string>();
    for (const m of limpio.matchAll(/\b(?:FROM|JOIN)\s+[a-z_]+\.[a-z_]+\s+([a-z_]+)\b/gi)) {
      const posible = m[1]!.toLowerCase();
      if (!PALABRAS_DEL_LENGUAJE.has(posible)) alias.add(posible);
    }
    const salida = new Set<string>();
    for (const m of limpio.matchAll(/\bAS\s+([a-z_]+)\b/gi)) salida.add(m[1]!.toLowerCase());

    const palabras = [...limpio.matchAll(/[a-z_][a-z_0-9]*/gi)].map((m) => m[0].toLowerCase());
    const desconocidas = palabras.filter(
      (p) =>
        !PALABRAS_DEL_LENGUAJE.has(p) &&
        !TODAS_LAS_COLUMNAS.has(p) &&
        !esquemas.has(p) &&
        !tablas.has(p) &&
        !alias.has(p) &&
        !salida.has(p),
    );
    expect(desconocidas).toEqual([]);
  });

  test('las columnas que lee son un subconjunto de las ocho de data-model §1 y no lee ninguna personal', () => {
    // Ocho pares tabla-columna (seis nombres distintos: `expediente_id` está en tres tablas).
    expect(Object.values(COLUMNAS_PERMITIDAS).flat()).toHaveLength(TOTAL_DE_COLUMNAS);
    for (const prohibida of [
      'codigo',
      'condiciones',
      'clave_consulta_hash',
      'nombres',
      'apellidos',
      'numero_documento',
      'correo',
      'telefono',
      'asunto',
      'texto',
      'indicaciones',
      'motivo',
      'fecha_presentacion',
    ]) {
      expect(limpio).not.toMatch(new RegExp(`\\b${prohibida}\\b`, 'i'));
    }
    // `recibido_en` y no `fecha_presentacion` (FR-001, FR-002).
    expect(limpio).toMatch(/\brecibido_en\b/);
  });

  test.each(SENTENCIAS_DE_ESCRITURA)('no contiene %s', (palabra) => {
    expect(limpio).not.toMatch(new RegExp(`\\b${palabra.replace(' ', '\\s+')}\\b`, 'i'));
  });

  test('es una sola sentencia: ningún punto y coma intermedio', () => {
    expect(limpio.replace(/;\s*$/, '')).not.toContain(';');
  });

  test('no calcula el estado: devuelve hechos y cantidad (ADR-018)', () => {
    expect(limpio).not.toMatch(/\bCASE\b/i);
    expect(limpio).not.toMatch(/RECIBIDO|EN_TRAMITE|RESPONDIDO|ARCHIVADO/);
    expect(limpio).toMatch(/\bAS\s+archivado\b/i);
    expect(limpio).toMatch(/\bAS\s+con_respuesta\b/i);
    expect(limpio).toMatch(/\bAS\s+con_derivacion\b/i);
    expect(limpio).toMatch(/\bAS\s+cantidad\b/i);
  });

  test('el periodo es un rango sargable sobre la columna, convertido a instantes de Lima', () => {
    expect(sql).toMatch(
      /e\.recibido_en\s*>=\s*\(\$1::date\)::timestamp AT TIME ZONE 'America\/Lima'/,
    );
    expect(sql).toMatch(
      /e\.recibido_en\s*<\s*\(\$2::date\)::timestamp AT TIME ZONE 'America\/Lima'/,
    );
    // Nunca una función aplicada a la columna (impediría usar un índice sobre `recibido_en`).
    expect(limpio).not.toMatch(/\(\s*e\.recibido_en\s+AT\s+TIME\s+ZONE/i);
    expect(limpio).not.toMatch(/::date\s*=/i);
  });
});

describe('alcance por área en el SQL (ADR-020)', () => {
  const limpio = sinLiterales(SQL_CONTEO_POR_AREA);

  test('el SQL global no tiene alcance; el de área sí, como pertenencia a un conjunto (semiunión)', () => {
    expect(SQL_CONTEO_GLOBAL).not.toMatch(/area_destino_id|area_origen_id|\$3/);
    expect(limpio).toMatch(/e\.id\s+IN\s*\(/i);
    expect(limpio).toMatch(/\$3/);
  });

  test('cuenta cualquier derivación del área, archivada o no, enunciando las dos ramas del origen', () => {
    expect(limpio).toMatch(/area_destino_id\s*=\s*\$3/i);
    expect(limpio).toMatch(/area_origen_id\s*=\s*\$3\s+AND\s+archivada_en\s+IS\s+NULL/i);
    expect(limpio).toMatch(/area_origen_id\s*=\s*\$3\s+AND\s+archivada_en\s+IS\s+NOT\s+NULL/i);
  });

  test('no usa JOIN con derivaciones: un expediente con varias se cuenta una vez (FR-012)', () => {
    expect(limpio).not.toMatch(/\bJOIN\b/i);
  });
});

describe('PostgresLecturaDeConteos: transacción de solo lectura (ADR-019)', () => {
  type Llamada = { sql: string; valores?: unknown[] };

  function clienteFalso(respuesta: unknown[] | Error = []) {
    const llamadas: Llamada[] = [];
    let liberado = 0;
    const cliente = {
      query: async (sql: string, valores?: unknown[]) => {
        llamadas.push({ sql, valores });
        if (respuesta instanceof Error && sql.startsWith('SELECT')) throw respuesta;
        return { rows: sql.startsWith('SELECT') ? (respuesta as unknown[]) : [] };
      },
      release: () => {
        liberado += 1;
      },
    };
    const pool = { connect: async () => cliente };
    return { pool, llamadas, liberados: () => liberado };
  }

  test('BEGIN READ ONLY, una sola sentencia con los parámetros del periodo y COMMIT', async () => {
    const { pool, llamadas, liberados } = clienteFalso([
      { archivado: false, con_respuesta: false, con_derivacion: true, cantidad: 3 },
    ]);
    const lectura = new PostgresLecturaDeConteos(pool as never);
    const filas = await lectura.contarPorHechos(crearPeriodo('MES', '2026-12'), { tipo: 'GLOBAL' });

    expect(llamadas.map((l) => l.sql)).toEqual(['BEGIN READ ONLY', SQL_CONTEO_GLOBAL, 'COMMIT']);
    expect(llamadas[1]!.valores).toEqual(['2026-12-01', '2027-01-01']);
    expect(filas).toEqual([
      { archivado: false, conRespuesta: false, conDerivacion: true, cantidad: 3 },
    ]);
    expect(liberados()).toBe(1);
  });

  test('con alcance de área usa el SQL de área y pasa el área como tercer parámetro', async () => {
    const { pool, llamadas } = clienteFalso([]);
    const lectura = new PostgresLecturaDeConteos(pool as never);
    const filas = await lectura.contarPorHechos(crearPeriodo('DIA', '2026-12-12'), {
      tipo: 'AREA',
      areaId: 'a1b2c3d4-0000-4000-8000-000000000001',
    });
    expect(llamadas[1]!.sql).toBe(SQL_CONTEO_POR_AREA);
    expect(llamadas[1]!.valores).toEqual([
      '2026-12-12',
      '2026-12-13',
      'a1b2c3d4-0000-4000-8000-000000000001',
    ]);
    expect(filas).toEqual([]); // vacío = cero expedientes
  });

  test('si la consulta falla: ROLLBACK, se propaga el error y se libera la conexión', async () => {
    const { pool, llamadas, liberados } = clienteFalso(new Error('falló la base'));
    const lectura = new PostgresLecturaDeConteos(pool as never);
    await expect(
      lectura.contarPorHechos(crearPeriodo('ANIO', '2026'), { tipo: 'GLOBAL' }),
    ).rejects.toThrow('falló la base');
    expect(llamadas.map((l) => l.sql)).toEqual(['BEGIN READ ONLY', SQL_CONTEO_GLOBAL, 'ROLLBACK']);
    expect(liberados()).toBe(1);
  });

  test('ninguna llamada escribe: toda sentencia es BEGIN READ ONLY, SELECT, COMMIT o ROLLBACK', async () => {
    const { pool, llamadas } = clienteFalso([]);
    await new PostgresLecturaDeConteos(pool as never).contarPorHechos(
      crearPeriodo('ANIO', '2026'),
      { tipo: 'GLOBAL' },
    );
    for (const { sql } of llamadas) {
      expect(sql).toMatch(/^(BEGIN READ ONLY|SELECT|COMMIT|ROLLBACK)/);
    }
  });
});
