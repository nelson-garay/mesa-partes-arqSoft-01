// T094 — Historia 2 de la 003 (QS-9 a QS-11): Mesa de Partes deriva a Secretaría Académica; su
// personal lo ve en la bandeja con la etiqueta, lo abre, descarga el documento y confirma la
// recepción. Unidad Administrativa no lo ve ni puede abrirlo.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  DIRECCION,
  recibirYDerivar,
  registrarExpediente,
  SECRETARIA,
  USUARIO_DIRECCION,
  USUARIO_SECRETARIA,
  USUARIO_UNIDAD,
} from './soporte/derivacion.js';
import type { TramitePresentado } from './soporte/portal-api.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
let tramite: TramitePresentado;

async function derivarDesdeMesa(page: Page, t: TramitePresentado): Promise<void> {
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto(`/recepcion/expedientes/${t.id}`);
  await page.getByRole('button', { name: 'Derivar', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: `Derivar ${t.codigo}` });
  await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
  await dialogo.getByLabel('Indicaciones').fill('Emitir el certificado.');
  await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();
  await expect(page.getByRole('status')).toContainText(`se derivó a ${SECRETARIA}`);
}

test.beforeAll(async ({ browser, baseURL }) => {
  await borrarCorreos();
  tramite = await registrarExpediente(baseURL, `bandeja.area.${sufijo}@correo.pe`);
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    await derivarDesdeMesa(await contexto.newPage(), tramite);
  } finally {
    await contexto.close();
  }
});

test('Secretaría lo ve en su bandeja, lo abre, descarga y confirma la recepción (QS-9 a QS-11)', async ({
  page,
}) => {
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await page.getByRole('link', { name: 'Bandeja del área' }).click();
  await expect(page).toHaveURL(/\/derivacion\/bandeja/);
  const fila = page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: tramite.codigo }) });
  await expect(fila).toContainText('Para atención');
  await expect(fila).toContainText(OPERADOR.area);
  await expect(fila).toContainText('Pendiente de recepción');

  await fila.getByRole('link', { name: tramite.codigo }).click();
  await expect(page.getByText('Emitir el certificado.').first()).toBeVisible();
  await expect(page.getByText(tramite.correo)).toBeVisible();

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: `Descargar ${tramite.nombreArchivo}` }).click();
  const archivo = await descarga;
  expect((await readFile(await archivo.path())).equals(tramite.contenido)).toBe(true);

  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByText(new RegExp(`Recibida por ${USUARIO_SECRETARIA.usuario}`)),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar recepción' })).toHaveCount(0);

  // Recibida para atención, sigue en la vista por defecto.
  await page.getByRole('link', { name: '← Volver a la bandeja' }).click();
  await expect(
    page.getByRole('row').filter({ has: page.getByRole('link', { name: tramite.codigo }) }),
  ).toContainText('Recibida');
});

test('otra área no lo ve en su bandeja ni puede abrirlo (H2-E5)', async ({ page }) => {
  await ingresarComo(page, USUARIO_UNIDAD.usuario, USUARIO_UNIDAD.clave);
  await page.goto(`/derivacion/bandeja?codigo=${encodeURIComponent(tramite.codigo)}`);
  await expect(page.getByText(/no hay derivaciones/i)).toBeVisible();
  const directa = await page.request.get(`/api/v1/derivacion/expedientes/${tramite.id}`);
  expect(directa.status()).toBe(403);
  expect(((await directa.json()) as { codigo: string }).codigo).toBe('SIN_DERIVACION_VIGENTE');
});

// T115 — Historia 3 (QS-12 y QS-13): Secretaría, que recibió para atención, deriva a Dirección
// General; su derivación queda derivada y "Enviados" sigue el estado actual con quién y cuándo.
test('Secretaría deriva a Dirección y ve "Enviados" con el estado actual (QS-12, QS-13)', async ({
  page,
  browser,
  baseURL,
}) => {
  const propio = await registrarExpediente(baseURL, `enviados.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, propio);

  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await recibirYDerivar(page, propio.codigo, DIRECCION, 'Requiere su aprobación.');
  // Su derivación quedó derivada: ya no tiene el expediente, solo el registro de su actuación.
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText('Derivada', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/su área ya no tiene este expediente/i)).toBeVisible();
  await expect(page.getByText(propio.correo)).toHaveCount(0);

  await page.goto('/');
  await page.getByRole('link', { name: 'Enviados' }).click();
  await expect(page).toHaveURL(/\/derivacion\/enviados/);
  await page.getByLabel('Código').fill(propio.codigo);
  await page.getByRole('button', { name: 'Buscar' }).click();
  const fila = page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: propio.codigo }) });
  await expect(fila).toContainText(DIRECCION);
  await expect(fila).toContainText('Pendiente de recepción');
  await expect(fila).not.toContainText(propio.correo);

  // Dirección confirma; Secretaría ve quién y cuándo.
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const dirige = await contexto.newPage();
    await ingresarComo(dirige, USUARIO_DIRECCION.usuario, USUARIO_DIRECCION.clave);
    await abrirDerivacionDeLaBandeja(dirige, propio.codigo);
    await dirige.getByRole('button', { name: 'Confirmar recepción' }).click();
    await expect(
      dirige.getByText(new RegExp(`Recibida por ${USUARIO_DIRECCION.usuario}`)),
    ).toBeVisible();
  } finally {
    await contexto.close();
  }
  await page.reload();
  await expect(fila).toContainText(`Recibida por ${USUARIO_DIRECCION.usuario}`);
});
