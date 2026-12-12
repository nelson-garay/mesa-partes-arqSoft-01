// T007 — Reglas de dependencia de la 005 (contracts/api-publica-modulos.md, «Reglas de
// dependency-cruiser»): entre `derivacion`, `respuestas` y `consulta` no hay imports directos; solo
// puertos inyectados en `backend/src/aplicacion.ts`. Las reglas se ejercitan con dependency-cruiser
// sobre un árbol de prueba temporal, con la configuración real del backend.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CLI = path.join(RAIZ, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const CONFIG = path.join(RAIZ, '.dependency-cruiser.cjs');

const REGLAS_005 = [
  'consulta-sin-respuestas',
  'consulta-sin-derivacion',
  'respuestas-sin-derivacion',
  'derivacion-sin-respuestas-ni-consulta',
];

interface Dependencia {
  rules?: Array<{ name: string }>;
}

let arbol: string;

beforeEach(() => {
  arbol = mkdtempSync(path.join(tmpdir(), 'arq005-'));
  writeFileSync(
    path.join(arbol, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2024' },
      include: ['src'],
    }),
  );
  for (const modulo of ['recepcion', 'derivacion', 'respuestas', 'consulta']) {
    escribir(`src/modules/${modulo}/index.ts`, 'export const x = 1;\n');
  }
});

afterEach(() => rmSync(arbol, { recursive: true, force: true }));

function escribir(ruta: string, texto: string): void {
  const destino = path.join(arbol, ruta);
  mkdirSync(path.dirname(destino), { recursive: true });
  writeFileSync(destino, texto);
}

/** Corre dependency-cruiser con la configuración real y devuelve los nombres de las reglas violadas. */
function reglasQueFallan(): string[] {
  let salida: string;
  try {
    salida = execFileSync(
      process.execPath,
      [CLI, 'src', '--config', CONFIG, '--output-type', 'json'],
      { cwd: arbol, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (error) {
    // Con violaciones de severidad `error` el proceso termina con código 1 y el JSON va en stdout.
    salida = (error as { stdout?: string }).stdout ?? '';
    if (!salida) throw error;
  }
  const resumen = JSON.parse(salida) as { modules: Array<{ dependencies: Dependencia[] }> };
  return resumen.modules.flatMap((m) =>
    m.dependencies.flatMap((d) => (d.rules ?? []).map((r) => r.name)),
  );
}

describe('direcciones prohibidas entre módulos pares', () => {
  test.each([
    ['consulta', 'respuestas', 'consulta-sin-respuestas'],
    ['consulta', 'derivacion', 'consulta-sin-derivacion'],
    ['respuestas', 'derivacion', 'respuestas-sin-derivacion'],
    ['derivacion', 'respuestas', 'derivacion-sin-respuestas-ni-consulta'],
    ['derivacion', 'consulta', 'derivacion-sin-respuestas-ni-consulta'],
  ])('%s → %s falla con la regla %s', (origen, destino, regla) => {
    escribir(
      `src/modules/${origen}/infrastructure/prueba.adapter.ts`,
      `import { x } from '../../${destino}/index.js';\nexport const y = x;\n`,
    );
    expect(reglasQueFallan()).toContain(regla);
  });

  test.each([
    ['respuestas', 'consulta'],
    ['derivacion', 'recepcion'],
    ['respuestas', 'recepcion'],
    ['consulta', 'recepcion'],
  ])('%s → %s no activa ninguna de las cuatro reglas (imports legítimos)', (origen, destino) => {
    escribir(
      `src/modules/${origen}/infrastructure/prueba.adapter.ts`,
      `import { x } from '../../${destino}/index.js';\nexport const y = x;\n`,
    );
    const falladas = reglasQueFallan();
    for (const regla of REGLAS_005) expect(falladas).not.toContain(regla);
  });
});

/** Módulos pares cuya comunicación solo se compone en `aplicacion.ts`. */
const PARES = ['derivacion', 'respuestas', 'consulta'];

/** Pares distintos cuyo `index` importa el texto (`.../<par>/index.js`). */
export function paresImportados(texto: string): string[] {
  return PARES.filter((par) => new RegExp(`from\\s+['"][^'"]*/${par}/index\\.js['"]`).test(texto));
}

function archivosTs(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? archivosTs(path.join(carpeta, e.name))
      : e.name.endsWith('.ts')
        ? [path.join(carpeta, e.name)]
        : [],
  );
}

describe('inyección en aplicacion.ts, no importación', () => {
  test('el detector distingue uno de dos módulos pares', () => {
    expect(paresImportados(`import { a } from '../../derivacion/index.js';`)).toEqual([
      'derivacion',
    ]);
    expect(
      paresImportados(
        `import { a } from '../derivacion/index.js';\nimport { b } from '../respuestas/index.js';`,
      ),
    ).toEqual(['derivacion', 'respuestas']);
  });

  test('ningún archivo de src, salvo aplicacion.ts, importa a la vez dos index.ts de pares', () => {
    const infractores = archivosTs(path.join(RAIZ, 'src'))
      .filter((archivo) => path.basename(archivo) !== 'aplicacion.ts')
      .filter((archivo) => paresImportados(readFileSync(archivo, 'utf8')).length >= 2)
      .map((archivo) => path.relative(RAIZ, archivo));
    expect(infractores).toEqual([]);
  });
});
