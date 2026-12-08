// Pruebas end-to-end contra el sistema completo levantado con `docker compose up` (T015).
// Entran por Caddy en https://localhost, igual que un navegador del instituto.
import { defineConfig, devices } from '@playwright/test';

const ALTERA_HISTORIAL = 'alerta-integridad.spec.ts';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  // Crea el administrador inicial de prueba (requiere el sistema levantado con una base nueva).
  globalSetup: './soporte/preparar.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // Sin reintentos: las pruebas son secuenciales y con estado (intentos, cambio de contraseña).
  retries: 0,
  workers: 1,
  // Informe HTML siempre (con las capturas, y los videos de las pruebas que fallen): es la
  // evidencia de las pruebas.
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.URL_BASE ?? 'https://localhost',
    // Caddy usa su propia CA local para "localhost"; el navegador de prueba no la conoce.
    ignoreHTTPSErrors: true,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    // Evidencia de cada prueba (aprobada o no): captura final en test-results/, que la CI publica
    // como artefactos. El video y la traza solo se conservan si la prueba falla, para no agotar
    // el almacenamiento de artefactos de GitHub.
    trace: 'retain-on-failure',
    screenshot: 'on',
    video: 'retain-on-failure',
  },
  projects: [
    {
      // Todas las pruebas que no alteran el historial.
      name: 'general',
      testIgnore: `**/${ALTERA_HISTORIAL}`,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // T135 altera un evento por fuera del sistema: corre al final, después de `general`,
      // para que la alteración no afecte a las demás pruebas (además restaura el evento).
      name: 'historial-alterado',
      testMatch: `**/${ALTERA_HISTORIAL}`,
      dependencies: ['general'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
