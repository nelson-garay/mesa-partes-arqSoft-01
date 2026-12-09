// T048 — FR-026 de la 003 para Mesa de Partes (quickstart QS-22): después de derivar, el operador
// sigue viendo los datos y la lista de documentos, pero no puede descargarlos.
import { expect, test } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import { registrarExpediente, SECRETARIA } from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);

test('tras derivar ve datos y lista, y no puede descargar (QS-22)', async ({ page, baseURL }) => {
  await borrarCorreos();
  const tramite = await registrarExpediente(baseURL, `acceso.${sufijo}@correo.pe`);
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto(`/recepcion/expedientes/${tramite.id}`);
  const descargar = page.getByRole('button', { name: `Descargar ${tramite.nombreArchivo}` });
  await expect(descargar).toBeVisible();
  const ruta = await page.request.get(`/api/v1/recepcion/expedientes/${tramite.id}`);
  const { documentos } = (await ruta.json()) as { documentos: Array<{ id: string }> };

  await page.getByRole('button', { name: 'Derivar', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: `Derivar ${tramite.codigo}` });
  await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
  await dialogo.getByLabel('Indicaciones').fill('Para su atención.');
  await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();
  await expect(page.getByRole('status')).toContainText(`se derivó a ${SECRETARIA}`);

  await expect(page.getByText(tramite.correo)).toBeVisible();
  await expect(page.getByText(tramite.nombreArchivo)).toBeVisible();
  await expect(descargar).toHaveCount(0);
  await expect(page.getByText(/no puede descargar/i)).toBeVisible();

  // El servidor tampoco lo entrega.
  const directa = await page.request.get(
    `/api/v1/recepcion/expedientes/${tramite.id}/documentos/${documentos[0]!.id}`,
  );
  expect(directa.status()).toBe(403);
  expect(((await directa.json()) as { codigo: string }).codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
});
