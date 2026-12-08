// Inicio de sesión del personal en las end-to-end (por la pantalla, como lo haría una persona).
import { expect, type Page } from '@playwright/test';

export async function ingresarComo(page: Page, usuario: string, clave: string): Promise<void> {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/$/);
}
