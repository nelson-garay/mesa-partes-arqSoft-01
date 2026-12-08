// T066 — Presentación virtual de punta a punta, por Caddy contra Docker Compose con Mailpit
// (H1-E1 a H1-E5, H1-E7): trámite gratuito con un PDF y trámite con costo con voucher, leyendo
// el código en Mailpit; cargo en pantalla (código, fecha, documentos y clave); correo con el
// cargo en PDF; rechazo de un PDF con JavaScript y de un ejecutable renombrado sin perder el
// formulario; "Otro documento" con clase "Denuncia".
import { expect, test, type Page } from '@playwright/test';
import { TIPO_CON_COSTO as CON_COSTO, TIPO_GRATUITO as GRATUITO } from './soporte/datos.js';
import {
  comoArchivo,
  ejecutableRenombrado,
  pdfConJavaScript,
  pdfValido,
} from './soporte/archivos.js';
import { borrarCorreos, leerCargo, leerCodigo } from './soporte/correo.js';

test.beforeAll(async () => {
  await borrarCorreos();
});

let contador = 0;
const nuevoCorreo = () => `administrado${Date.now()}${++contador}@correo.example.pe`;
const nuevoDni = () =>
  String(40_000_000 + ((Date.now() + ++contador) % 9_999_999)).padStart(8, '0');

async function llenarDatos(page: Page) {
  await page.getByLabel('Número de documento').fill(nuevoDni());
  await page.getByLabel('Nombres').fill('Rosa María');
  await page.getByLabel('Apellidos').fill('Quispe Huamán');
}

/** La subida es asíncrona: hay que esperar a que el archivo figure antes de pulsar "Continuar". */
async function esperarAdjunto(page: Page, nombre: string) {
  await expect(page.getByRole('list', { name: 'Archivos adjuntados' })).toContainText(nombre);
}

async function verificarCorreo(page: Page, correo: string) {
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await page.getByLabel('Código de 6 dígitos').fill(await leerCodigo(correo));
  await page.getByRole('button', { name: 'Confirmar código' }).click();
}

async function hastaAdjuntos(page: Page, tipo: string, correo: string) {
  await page.goto('/tramites/presentar');
  await page.getByLabel('Tipo de trámite').selectOption({ label: tipo });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await llenarDatos(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await verificarCorreo(page, correo);
  await expect(page.getByRole('heading', { name: '4. Adjunte sus documentos' })).toBeVisible();
}

test('trámite gratuito: cargo en pantalla con clave y correo con el cargo en PDF (H1-E1)', async ({
  page,
}) => {
  const correo = nuevoCorreo();
  await hastaAdjuntos(page, GRATUITO, correo);
  await page
    .getByLabel(/Solicitud o documento principal/)
    .setInputFiles(comoArchivo('solicitud.pdf', pdfValido()));
  await expect(page.getByRole('list', { name: 'Archivos adjuntados' })).toContainText(
    'solicitud.pdf',
  );
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Enviar trámite' }).click();

  await expect(page.getByRole('heading', { name: 'Su trámite fue presentado' })).toBeVisible();
  const cargo = page.getByRole('region', { name: 'Cargo de recepción' });
  await expect(cargo).toContainText(/\d{4}-\d+|[A-Z]+-/);
  await expect(cargo).toContainText('solicitud.pdf');
  await expect(cargo.getByLabel('Clave de consulta')).not.toBeEmpty();

  const correoCargo = await leerCargo(correo);
  expect(correoCargo.pdf?.subarray(0, 5).toString('latin1')).toBe('%PDF-');
});

test('trámite con costo: el voucher es obligatorio (H1-E2)', async ({ page }) => {
  const correo = nuevoCorreo();
  await hastaAdjuntos(page, CON_COSTO, correo);
  await page
    .getByLabel(/Solicitud o documento principal/)
    .setInputFiles(comoArchivo('solicitud.pdf', pdfValido()));
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('alert')).toContainText(/voucher/i);

  await page
    .getByLabel(/Voucher de pago/)
    .setInputFiles(comoArchivo('voucher.pdf', pdfValido('voucher')));
  await esperarAdjunto(page, 'voucher.pdf');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Enviar trámite' }).click();
  await expect(page.getByRole('heading', { name: 'Su trámite fue presentado' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cargo de recepción' })).toContainText(
    'voucher.pdf',
  );
});

test('rechaza un PDF con JavaScript y un ejecutable renombrado sin perder el formulario (H1-E3, H1-E4)', async ({
  page,
}) => {
  const correo = nuevoCorreo();
  await hastaAdjuntos(page, GRATUITO, correo);
  const principal = page.getByLabel(/Solicitud o documento principal/);

  await principal.setInputFiles(comoArchivo('activo.pdf', pdfConJavaScript()));
  await expect(page.getByRole('alert')).toContainText('Imprimir como PDF');

  await principal.setInputFiles(
    comoArchivo('programa.pdf', ejecutableRenombrado(), 'application/octet-stream'),
  );
  await expect(page.getByRole('alert')).toBeVisible();

  // El formulario sigue: se puede adjuntar un archivo bueno y presentar.
  await principal.setInputFiles(comoArchivo('bueno.pdf', pdfValido()));
  await expect(page.getByRole('list', { name: 'Archivos adjuntados' })).toContainText('bueno.pdf');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText(correo)).toBeVisible();
});

test('"Otro documento" con clase Denuncia (H1-E5, H1-E7)', async ({ page }) => {
  const correo = nuevoCorreo();
  await page.goto('/tramites/presentar');
  await page
    .getByLabel('Tipo de trámite')
    .selectOption({ label: 'Otro documento (fuera del catálogo)' });
  await page.getByLabel('Clase de documento').selectOption({ label: 'Denuncia' });
  await page.getByLabel('Asunto').fill('Denuncia por irregularidad en la matrícula');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await llenarDatos(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await verificarCorreo(page, correo);
  await page
    .getByLabel(/Solicitud o documento principal/)
    .setInputFiles(comoArchivo('denuncia.pdf', pdfValido()));
  await esperarAdjunto(page, 'denuncia.pdf');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Enviar trámite' }).click();

  await expect(page.getByRole('heading', { name: 'Su trámite fue presentado' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cargo de recepción' })).toContainText(
    'Denuncia: Denuncia por irregularidad en la matrícula',
  );
});
