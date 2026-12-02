// T135 — Alerta de integridad de punta a punta (H2-E4, H2-E6, FR-029): un administrador pide una
// verificación (CORRECTA); la prueba altera un evento como superusuario de PostgreSQL; la
// siguiente verificación da ALTERADA; al iniciar sesión, otro administrador ve la alerta con la
// secuencia afectada; uno la marca como revisada y deja de mostrarse a ambos.
// Aislamiento: corre al final (proyecto `historial-alterado`) y su afterAll, que se ejecuta aunque
// la prueba falle, restaura el evento, comprueba que la verificación vuelve a dar CORRECTA y
// marca como revisadas las alertas que quedaran.
import { expect, request, test, type Page } from '@playwright/test';
import { ADMIN } from './soporte/datos.js';
import { crearAdministrador, psql, sinDisparadoresDelHistorial } from './soporte/sistema.js';

const UNO = {
  usuario: 'admin.alerta.uno',
  nombre: 'Administración Uno',
  clave: 'clave larga del primer administrador',
};
const DOS = {
  usuario: 'admin.alerta.dos',
  nombre: 'Administración Dos',
  clave: 'clave larga del segundo administrador',
};
const ALTERADO = 1;
let detalleOriginal: string | null = null;

async function ingresar(page: Page, quien: { usuario: string; clave: string }) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(quien.usuario);
  await page.getByLabel('Contraseña').fill(quien.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function salir(page: Page) {
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/iniciar-sesion$/);
}

async function verificar(page: Page) {
  await page.goto('/historial/verificacion');
  await page.getByRole('button', { name: 'Verificar ahora' }).click();
  const resultado = page.getByRole('status');
  await expect(resultado).toContainText(/Resultado: (CORRECTA|ALTERADA|ERROR)/, {
    timeout: 30_000,
  });
  return resultado;
}

test.describe.serial('alerta de integridad del historial', () => {
  test.beforeAll(() => {
    crearAdministrador(UNO.usuario, UNO.nombre, UNO.clave, ADMIN.usuario);
    crearAdministrador(DOS.usuario, DOS.nombre, DOS.clave, ADMIN.usuario);
  });

  test.afterAll(async ({ baseURL }) => {
    // Deja el historial como estaba, aunque la prueba haya fallado.
    if (detalleOriginal !== null) {
      sinDisparadoresDelHistorial(
        `UPDATE historial.evento SET detalle = $orig$${detalleOriginal}$orig$::jsonb WHERE secuencia = ${ALTERADO};`,
      );
    }
    const origen = new URL(baseURL!).origin;
    const api = await request.newContext({
      baseURL: origen,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: { 'X-Requested-With': 'mesa-partes', Origin: origen },
    });
    try {
      const sesion = await api.post('/api/v1/sesion', {
        data: { nombreUsuario: UNO.usuario, contrasena: UNO.clave },
      });
      expect(sesion.ok()).toBe(true);
      const pedida = await api.post('/api/v1/historial/verificaciones');
      expect(pedida.status()).toBe(202);
      const { id } = (await pedida.json()) as { id: string };
      await expect
        .poll(
          async () =>
            (
              (await (await api.get(`/api/v1/historial/verificaciones/${id}`)).json()) as {
                estado: string;
              }
            ).estado,
          { timeout: 30_000 },
        )
        .toBe('CORRECTA');

      const actual = (await (await api.get('/api/v1/sesion')).json()) as {
        alertasIntegridad?: Array<{ id: string }>;
      };
      for (const alerta of actual.alertasIntegridad ?? []) {
        await api.post(`/api/v1/historial/alertas/${alerta.id}/revision`);
      }
    } finally {
      await api.dispose();
    }
  });

  test('el administrador pide una verificación y el historial está íntegro', async ({ page }) => {
    await ingresar(page, UNO);
    const resultado = await verificar(page);
    await expect(resultado).toContainText('Resultado: CORRECTA');
  });

  test('una alteración hecha en la base de datos se detecta con la secuencia afectada', async ({
    page,
  }) => {
    detalleOriginal = psql(
      `SELECT detalle::text FROM historial.evento WHERE secuencia = ${ALTERADO}`,
    );
    expect(detalleOriginal).not.toBe('');
    sinDisparadoresDelHistorial(
      `UPDATE historial.evento SET detalle = detalle || '{"alterado": true}' WHERE secuencia = ${ALTERADO};`,
    );

    await ingresar(page, UNO);
    const resultado = await verificar(page);
    await expect(resultado).toContainText('Resultado: ALTERADA');
    await expect(resultado).toContainText(`a partir del evento N.º ${ALTERADO}`);
    await salir(page);
  });

  test('otro administrador ve la alerta; al revisarla, deja de mostrarse a ambos', async ({
    page,
  }) => {
    const aviso = page
      .getByRole('alert')
      .filter({ hasText: 'Se detectó una alteración del historial' });

    await ingresar(page, DOS);
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText(`a partir del evento N.º ${ALTERADO}`);
    await salir(page);

    await ingresar(page, UNO);
    await expect(aviso).toBeVisible();
    await aviso.getByRole('button', { name: 'Marcar como revisada' }).click();
    await expect(aviso).toHaveCount(0);
    await salir(page);

    await ingresar(page, DOS);
    await expect(page.getByRole('heading', { name: `Bienvenido(a), ${DOS.nombre}` })).toBeVisible();
    await expect(aviso).toHaveCount(0);
  });
});
