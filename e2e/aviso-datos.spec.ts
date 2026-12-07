// T118 — Aviso de finalidad del tratamiento de los datos (FR-019): se ve ANTES del paso de datos,
// con la marca de texto pendiente de validación, y su texto es el que sirve la API pública
// (que lee backend/config/aviso-finalidad-datos.txt). El paso del registro presencial
// (/recepcion/registro con sesión de operador) se ejecuta cuando US2 esté lista (T092).
import { expect, test } from '@playwright/test';
import { TIPO_GRATUITO as TIPO } from './soporte/datos.js';

test('el aviso se ve antes de los datos, con su marca y el texto del archivo de configuración', async ({
  page,
}) => {
  const respuesta = await page.request.get('/api/v1/publico/aviso-datos');
  expect(respuesta.status()).toBe(200);
  const aviso = (await respuesta.json()) as { texto: string; pendienteValidacion: boolean };

  await page.goto('/tramites/presentar');
  await page.getByLabel('Tipo de trámite').selectOption({ label: TIPO });
  await page.getByRole('button', { name: 'Continuar' }).click();

  const region = page.getByLabel('Aviso de finalidad del tratamiento de los datos personales');
  await expect(region).toBeVisible();
  const posicionAviso = (await region.boundingBox())!.y;
  const posicionDatos = (await page.getByLabel('Número de documento').boundingBox())!.y;
  expect(posicionAviso).toBeLessThan(posicionDatos);

  if (aviso.pendienteValidacion) {
    await expect(region.getByText('Texto pendiente de validación institucional')).toBeVisible();
  }
  const primerParrafo = aviso.texto.split(/\n{2,}/)[0]!.trim();
  await expect(region).toContainText(primerParrafo);
});

test.skip('también se ve en /recepcion/registro con sesión de operador (requiere US2, T092)', () => {});
