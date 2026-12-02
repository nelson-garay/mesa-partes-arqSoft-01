// Pruebas de componentes con Jest + Testing Library en jsdom (plan: Jest para respetar ADR-008).
// ts-jest compila TSX a CommonJS solo para las pruebas; Vite no interviene aquí.
import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  setupFilesAfterEnv: ['<rootDir>/tests/configuracion.ts'],
  moduleNameMapper: {
    '\\.(css|svg|png)$': '<rootDir>/tests/archivo-estatico.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          module: 'commonjs',
          moduleResolution: 'node',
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
