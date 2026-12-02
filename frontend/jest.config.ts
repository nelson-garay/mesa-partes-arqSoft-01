// Pruebas de componentes con Jest + Testing Library en jsdom (plan: Jest para respetar ADR-008).
// Corren como módulos ES (react-router 8 solo se publica como ESM): ts-jest compila TS/TSX en
// modo ESM y el script `test` usa --experimental-vm-modules, igual que el backend.
import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  setupFiles: ['<rootDir>/tests/entorno.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/configuracion.ts'],
  extensionsToTreatAsEsm: ['.ts', '.tsx'],
  moduleNameMapper: {
    '\\.(css|svg|png)$': '<rootDir>/tests/archivo-estatico.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: {
          jsx: 'react-jsx',
          module: 'ESNext',
          moduleResolution: 'bundler',
          esModuleInterop: true,
          verbatimModuleSyntax: false,
          isolatedModules: true,
          types: ['jest', '@testing-library/jest-dom', 'node'],
        },
      },
    ],
  },
};

export default config;
