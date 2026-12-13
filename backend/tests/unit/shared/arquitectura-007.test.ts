// T003 — Reglas de dependencia de la 007 (contracts/api-publica-modulos.md, «Reglas de
// dependency-cruiser»; ADR-018; FR-022): `reportes` no importa de ningún otro módulo (ni siquiera su
// `index.ts`) y nadie importa `reportes` salvo `src/aplicacion.ts`. Las reglas se ejercitan con
// dependency-cruiser sobre un árbol de prueba temporal, con la configuración real del backend.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CLI = path.join(RAIZ, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const CONFIG = path.join(RAIZ, '.dependency-cruiser.cjs');

const REGLAS_007 = ['reportes-sin-modulos', 'nadie-importa-reportes'];
const OTROS_MODULOS = [
  'recepcion',
  'derivacion',
  'respuestas',
  'consulta',
  'administracion',
  'historial',
];

interface Dependencia {
  rules?: Array<{ name: string }>;
}

let arbol: string;

beforeEach(() => {
  arbol = mkdtempSync(path.join(tmpdir(), 'arq007-'));
  writeFileSync(
    path.join(arbol, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2024' },
      include: ['src'],
    }),
  );
  for (const modulo of [...OTROS_MODULOS, 'reportes']) {
    escribir(`src/modules/${modulo}/index.ts`, 'export const x = 1;\n');
  }
  escribir('src/shared/reloj.ts', 'export const reloj = 1;\n');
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

describe('reportes-sin-modulos: reportes no importa de ningún otro módulo', () => {
  test.each(OTROS_MODULOS)(
    'reportes → %s/index.ts falla con reportes-sin-modulos (ni siquiera por el index)',
    (destino) => {
      escribir(
        'src/modules/reportes/infrastructure/prueba.adapter.ts',
        `import { x } from '../../${destino}/index.js';\nexport const y = x;\n`,
      );
      expect(reglasQueFallan()).toContain('reportes-sin-modulos');
    },
  );

  test('reportes → un archivo interno de otro módulo también falla', () => {
    escribir('src/modules/consulta/domain/estado-publico.ts', 'export const e = 1;\n');
    escribir(
      'src/modules/reportes/domain/prueba.ts',
      `import { e } from '../../consulta/domain/estado-publico.js';\nexport const y = e;\n`,
    );
    expect(reglasQueFallan()).toContain('reportes-sin-modulos');
  });

  test('reportes → su propio módulo y shared no activa ninguna de las dos reglas', () => {
    escribir('src/modules/reportes/domain/periodo.ts', 'export const p = 1;\n');
    escribir(
      'src/modules/reportes/application/caso.ts',
      `import { p } from '../domain/periodo.js';\nimport { reloj } from '../../../shared/reloj.js';\nexport const y = [p, reloj];\n`,
    );
    const falladas = reglasQueFallan();
    for (const regla of REGLAS_007) expect(falladas).not.toContain(regla);
  });
});

describe('nadie-importa-reportes: solo aplicacion.ts lo importa', () => {
  test.each(OTROS_MODULOS)('%s → reportes/index.ts falla con nadie-importa-reportes', (origen) => {
    escribir(
      `src/modules/${origen}/infrastructure/prueba.adapter.ts`,
      `import { x } from '../../reportes/index.js';\nexport const y = x;\n`,
    );
    expect(reglasQueFallan()).toContain('nadie-importa-reportes');
  });

  test('src/aplicacion.ts → reportes/index.ts no activa ninguna de las dos reglas', () => {
    escribir(
      'src/aplicacion.ts',
      `import { x } from './modules/reportes/index.js';\nexport const y = x;\n`,
    );
    const falladas = reglasQueFallan();
    for (const regla of REGLAS_007) expect(falladas).not.toContain(regla);
  });
});

describe('las reglas anteriores siguen vigentes', () => {
  test('shared → modules sigue fallando con shared-no-conoce-modulos', () => {
    escribir(
      'src/shared/malo.ts',
      `import { x } from '../modules/reportes/index.js';\nexport const y = x;\n`,
    );
    expect(reglasQueFallan()).toContain('shared-no-conoce-modulos');
  });

  test('un ciclo dentro de reportes sigue fallando con sin-ciclos', () => {
    escribir(
      'src/modules/reportes/domain/a.ts',
      `import { b } from './b.js';\nexport const a = b;\n`,
    );
    escribir(
      'src/modules/reportes/domain/b.ts',
      `import { a } from './a.js';\nexport const b = a;\n`,
    );
    expect(reglasQueFallan()).toContain('sin-ciclos');
  });
});
