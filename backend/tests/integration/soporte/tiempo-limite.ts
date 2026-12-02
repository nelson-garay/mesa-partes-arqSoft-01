// Se carga antes de cada archivo de integración: levantar PostgreSQL con Testcontainers puede
// tardar más que los 5 s por defecto de Jest (`testTimeout` no se aplica dentro de `projects`).
import { jest } from '@jest/globals';

jest.setTimeout(120_000);
