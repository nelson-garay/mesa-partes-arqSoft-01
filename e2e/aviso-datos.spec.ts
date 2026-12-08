// T118 — Aviso de finalidad del tratamiento de los datos (FR-019): se ve ANTES del paso de datos,
// con la marca de texto pendiente de validación, y su texto es el que sirve la API pública
// (que lee backend/config/aviso-finalidad-datos.txt). El paso del registro presencial
// (/recepcion/registro con sesión de operador) también lo muestra, con el mismo texto (T092).
import { expect, test } from '@playwright/test';
import { OPERADOR, TIPO_GRATUITO as TIPO } from './soporte/datos.js';
import { ingresarComo } from './soporte/sesion.js';

/** El primer párrafo: los párrafos del aviso se separan con una línea en blanco. */
const primerParrafo = (texto: string) => texto.split(String.fromCharCode(10, 10))[0]!.trim();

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
  const primero = primerParrafo(aviso.texto);
  await expect(region).toContainText(primero);
});

test('también se ve en /recepcion/registro con sesión de operador, con el mismo texto', async ({
  page,
}) => {
  const respuesta = await page.request.get('/api/v1/publico/aviso-datos');
  const aviso = (await respuesta.json()) as { texto: string; pendienteValidacion: boolean };

  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto('/recepcion/registro');
  const region = page.getByRole('region', {
    name: 'Aviso de finalidad del tratamiento de los datos personales',
  });
  await expect(region).toBeVisible();
  expect((await region.boundingBox())!.y).toBeLessThan(
    (await page.getByLabel('Número de documento').boundingBox())!.y,
  );
  if (aviso.pendienteValidacion) {
    await expect(region.getByText('Texto pendiente de validación institucional')).toBeVisible();
  }
  await expect(region).toContainText(primerParrafo(aviso.texto));
});
