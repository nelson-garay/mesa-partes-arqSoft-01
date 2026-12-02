// T052 — Inicio de sesión de punta a punta, por Caddy (HTTPS) contra Docker Compose:
// fallo con mensaje genérico, cambio obligatorio de contraseña, cierre de sesión y bloqueo
// tras 5 intentos (H1-E1 a H1-E8, FR-006, FR-007, FR-032).
import { expect, test, type Page } from '@playwright/test';
import { ADMIN } from './soporte/datos.js';

const MENSAJE_GENERICO = 'Usuario o contraseña incorrectos.';

async function ingresar(page: Page, usuario: string, clave: string) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

// El orden importa: los intentos fallidos cuentan para el bloqueo de la misma cuenta.
test.describe.serial('acceso del personal', () => {
  test('un fallo muestra el mismo mensaje exista o no el usuario', async ({ page }) => {
    await ingresar(page, ADMIN.usuario, 'una contraseña equivocada');
    await expect(page.getByRole('alert')).toHaveText(MENSAJE_GENERICO);

    await ingresar(page, 'usuario.que.no.existe', 'una contraseña equivocada');
    await expect(page.getByRole('alert')).toHaveText(MENSAJE_GENERICO);
    await expect(page).toHaveURL(/\/iniciar-sesion$/);
  });

  test('sin sesión, el sistema exige autenticarse', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/iniciar-sesion$/);
  });

  test('la contraseña asignada obliga a cambiarla; luego se trabaja y se cierra sesión', async ({
    page,
  }) => {
    await ingresar(page, ADMIN.usuario, ADMIN.claveInicial);
    await expect(page).toHaveURL(/\/cambiar-contrasena$/);
    await expect(
      page.getByText(/debe cambiar la contraseña que le asignó el administrador/i),
    ).toBeVisible();

    // Mientras no la cambie, no puede ir a otra página.
    await page.goto('/');
    await expect(page).toHaveURL(/\/cambiar-contrasena$/);

    // Una de 14 caracteres se rechaza indicando el mínimo (H1-E8).
    await page.getByLabel('Contraseña actual').fill(ADMIN.claveInicial);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('catorce letras');
    await page.getByLabel('Repita la contraseña nueva').fill('catorce letras');
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(page.getByRole('alert')).toContainText('al menos 15 caracteres');

    await page.getByLabel('Contraseña nueva', { exact: true }).fill(ADMIN.claveNueva);
    await page.getByLabel('Repita la contraseña nueva').fill(ADMIN.claveNueva);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { name: `Bienvenido(a), ${ADMIN.nombre}` }),
    ).toBeVisible();
    await expect(page.getByText('Administrador del sistema')).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/iniciar-sesion$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/iniciar-sesion$/);
  });

  test('tras 5 intentos fallidos la cuenta se bloquea, aun con la contraseña correcta', async ({
    page,
  }) => {
    for (let i = 0; i < 5; i++) {
      await ingresar(page, ADMIN.usuario, `intento equivocado número ${i}`);
      await expect(page.getByRole('alert')).toHaveText(MENSAJE_GENERICO);
    }
    await ingresar(page, ADMIN.usuario, ADMIN.claveNueva);
    await expect(page.getByRole('alert')).toHaveText(MENSAJE_GENERICO);
    await expect(page).toHaveURL(/\/iniciar-sesion$/);
  });
});
