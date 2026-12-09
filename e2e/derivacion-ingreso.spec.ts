// T047 — Derivar el ingreso de punta a punta (003, historia 1): el área sugerida por el tipo, un
// documento fuera del catálogo y la revisión automática al derivar.
import { expect, test } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import { registrarExpediente, SECRETARIA, UNIDAD } from './soporte/derivacion.js';
import type { TramitePresentado } from './soporte/portal-api.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);

test.describe.configure({ mode: 'serial' });

let delCatalogo: TramitePresentado;
let fuera: TramitePresentado;

test.beforeAll(async ({ baseURL }) => {
  await borrarCorreos();
  delCatalogo = await registrarExpediente(baseURL, `derivar.uno.${sufijo}@correo.pe`);
  fuera = await registrarExpediente(baseURL, `derivar.dos.${sufijo}@correo.pe`, {
    claseDocumento: 'OFICIO',
    asunto: 'Oficio de otra entidad',
  });
});

test('desde "Por derivar", con el área sugerida y un documento (H1-E1, H1-E2)', async ({
  page,
}) => {
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto('/recepcion/bandeja');
  await page.getByRole('button', { name: 'Por derivar' }).click();
  await page.getByRole('button', { name: `Derivar ${delCatalogo.codigo}` }).click();

  const dialogo = page.getByRole('dialog', { name: `Derivar ${delCatalogo.codigo}` });
  await expect(dialogo.getByLabel('Área de destino').locator('option:checked')).toHaveText(
    SECRETARIA,
  );
  await expect(dialogo.getByText(/quedará marcado como revisado/i)).toBeVisible();
  await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
  await dialogo.getByLabel('Indicaciones').fill('Emitir el certificado solicitado.');
  await dialogo
    .getByLabel('Documento de derivación (opcional)')
    .setInputFiles(comoArchivo('proveido.pdf', pdfValido('proveido')));
  await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();

  await expect(page.getByRole('status')).toContainText(
    `${delCatalogo.codigo} se derivó a ${SECRETARIA}`,
  );
  // Ya no está por derivar.
  await expect(page.getByRole('link', { name: delCatalogo.codigo })).toHaveCount(0);

  // Quedó revisado por quien derivó.
  await page.goto(`/recepcion/expedientes/${delCatalogo.id}`);
  await expect(page.getByText(new RegExp(`Revisado por ${OPERADOR.usuario}`))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Derivar', exact: true })).toHaveCount(0);
});

test('fuera del catálogo no hay sugerencia: el operador elige el área (H1-E4)', async ({
  page,
}) => {
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto(`/recepcion/expedientes/${fuera.id}`);
  await page.getByRole('button', { name: 'Derivar', exact: true }).click();

  const dialogo = page.getByRole('dialog', { name: `Derivar ${fuera.codigo}` });
  await expect(dialogo.getByText(/no está en el catálogo/i)).toBeVisible();
  await expect(dialogo.getByLabel('Área de destino')).toHaveValue('');
  await dialogo.getByLabel('Área de destino').selectOption({ label: UNIDAD });
  // Nadie recibe en esa área: se avisa, sin impedirlo.
  await expect(dialogo.getByText(/no tiene personal activo/i)).toBeVisible();
  await dialogo.getByLabel('Finalidad').selectOption('CONOCIMIENTO');
  await dialogo.getByLabel('Indicaciones').fill('Para su conocimiento.');
  await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();

  await expect(page.getByRole('status')).toContainText(`se derivó a ${UNIDAD}`);
});
