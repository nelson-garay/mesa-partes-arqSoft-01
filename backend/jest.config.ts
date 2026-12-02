// Tres proyectos de Jest (plan, "Estrategia de pruebas"):
// - unit: dominio y casos de uso con repositorios en memoria (sin base de datos).
// - integration: PostgreSQL 18 y Redis 8 reales con Testcontainers.
// - contract: respuestas HTTP contra openapi/openapi.yaml.
// El backend es ESM ("type": "module"); por eso ts-jest usa el modo ESM y los scripts de
// package.json ejecutan Jest con --experimental-vm-modules.
import type { Config } from 'jest';

const comun = {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    // Las importaciones relativas llevan la extensión .js (NodeNext); Jest resuelve el .ts.
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.json' }],
  },
} satisfies Config;

const config: Config = {
  projects: [
    { ...comun, displayName: 'unit', testMatch: ['<rootDir>/tests/unit/**/*.test.ts'] },
    {
      ...comun,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.ts'],
      // Levantar los contenedores de Testcontainers puede tardar: límite de 120 s por prueba y hook.
      setupFilesAfterEnv: ['<rootDir>/tests/integration/soporte/tiempo-limite.ts'],
    },
    {
      ...comun,
      displayName: 'contract',
      testMatch: ['<rootDir>/tests/contract/**/*.test.ts'],
      // Las pruebas de contrato también levantan PostgreSQL con Testcontainers.
      setupFilesAfterEnv: ['<rootDir>/tests/integration/soporte/tiempo-limite.ts'],
    },
  ],
};

export default config;
