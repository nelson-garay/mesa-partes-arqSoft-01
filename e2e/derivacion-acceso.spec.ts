// T116 — FR-026 de la 003 para un área que ya derivó (QS-13): 403 y solo su actuación.
// T048 — FR-026 de la 003 para Mesa de Partes (quickstart QS-22): después de derivar, el operador
// sigue viendo los datos y la lista de documentos, pero no puede descargarlos.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  DIRECCION,
  recibirYDerivar,
  registrarExpediente,
  SECRETARIA,
  USUARIO_SECRETARIA,
} from './soporte/derivacion.js';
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

test('un área que ya derivó recibe 403 y ve solo el registro de su actuación (QS-13, FR-026)', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const tramite = await registrarExpediente(baseURL, `ya.derivo.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, tramite);
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await recibirYDerivar(page, tramite.codigo, DIRECCION, 'Para su aprobación.');

  // La API ya no le entrega los datos ni los documentos.
  const datos = await page.request.get(`/api/v1/derivacion/expedientes/${tramite.id}`);
  expect(datos.status()).toBe(403);
  expect(((await datos.json()) as { codigo: string }).codigo).toBe('SIN_DERIVACION_VIGENTE');

  // Su derivación sigue en el registro: sin datos del administrado ni documentos.
  await abrirDerivacionDeLaBandeja(page, tramite.codigo);
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText('Derivada', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Emitir el certificado.').first()).toBeVisible();
  await expect(page.getByText(/su área ya no tiene este expediente/i)).toBeVisible();
  await expect(page.getByText(tramite.correo)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: `Descargar ${tramite.nombreArchivo}` }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Derivar', exact: true })).toHaveCount(0);

  // El acceso se comprueba antes de buscar el documento: cualquier id recibe 403.
  const documento = await page.request.get(
    `/api/v1/derivacion/expedientes/${tramite.id}/documentos/${randomUUID()}`,
  );
  expect(documento.status()).toBe(403);
});
