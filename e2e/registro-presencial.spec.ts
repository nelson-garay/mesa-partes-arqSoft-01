// T086 — Registro presencial de punta a punta, por Caddy contra Docker Compose (H2-E1 a H2-E4,
// SC-002): ingreso sin correo con un PDF escaneado; oficio fuera del catálogo con entidad; trámite
// con costo sin voucher; impresión del cargo y reimpresión sin clave; el aviso de finalidad de los
// datos visible; y el tiempo, que desde abrir el formulario hasta ver el cargo (sin contar la
// subida de los archivos) no pasa de 60 s.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { OPERADOR, TIPO_CON_COSTO, TIPO_GRATUITO, USUARIO_AREA } from './soporte/datos.js';
import { ingresarComo } from './soporte/sesion.js';

const LIMITE_MS = 60_000;
let contador = 0;
const nuevoDni = () =>
  String(50_000_000 + ((Date.now() + ++contador) % 9_999_999)).padStart(8, '0');

/** Sube el escaneo y mide solo lo que tarda la subida, para descontarla del cronómetro. */
async function adjuntarEscaneo(page: Page, nombre: string): Promise<number> {
  const antes = Date.now();
  await page
    .getByLabel(/Documentos digitalizados/)
    .setInputFiles(comoArchivo(nombre, pdfValido(nombre)));
  await expect(page.getByRole('list', { name: 'Archivos adjuntados' })).toContainText(nombre);
  return Date.now() - antes;
}

async function llenarDatos(page: Page) {
  await page.getByLabel('Número de documento').fill(nuevoDni());
  await page.getByLabel('Nombres', { exact: true }).fill('Luis');
  await page.getByLabel('Apellidos').fill('Huamán Torres');
}

const comoOperador = test.extend({});

comoOperador.describe('como operador', () => {
  comoOperador.beforeEach(async ({ page }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  });

  comoOperador(
    'sin correo y con un PDF escaneado: cargo con clave en 60 s o menos, sin contar la subida (H2-E1, SC-002)',
    async ({ page }) => {
      const inicio = Date.now();
      await page.getByRole('link', { name: 'Registrar un ingreso presencial' }).click();
      await expect(page).toHaveURL(/\/recepcion\/registro$/);

      // El aviso de finalidad está a la vista, antes de los datos (FR-019).
      const aviso = page.getByRole('region', {
        name: 'Aviso de finalidad del tratamiento de los datos personales',
      });
      await expect(aviso).toBeVisible();
      expect((await aviso.boundingBox())!.y).toBeLessThan(
        (await page.getByLabel('Número de documento').boundingBox())!.y,
      );
      // La fecha y la hora no se piden.
      await expect(page.getByLabel(/fecha|hora/i)).toHaveCount(0);

      await page.getByLabel('Tipo de trámite').selectOption({ label: TIPO_GRATUITO });
      await llenarDatos(page);
      const subida = await adjuntarEscaneo(page, 'escaneo-sin-correo.pdf');
      await page.getByRole('button', { name: 'Registrar ingreso' }).click();

      await expect(page.getByRole('heading', { name: 'Ingreso registrado' })).toBeVisible();
      const total = Date.now() - inicio - subida;
      const cargo = page.getByRole('region', { name: 'Cargo de recepción' });
      await expect(cargo).toContainText(/EXP-\d{4}-\d{6}/);
      await expect(cargo.getByLabel('Clave de consulta')).toHaveText(
        /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/,
      );
      expect(total, `El registro tardó ${total} ms sin la subida`).toBeLessThanOrEqual(LIMITE_MS);
    },
  );

  comoOperador('un oficio fuera del catálogo con razón social y RUC (H2-E2)', async ({ page }) => {
    await page.goto('/recepcion/registro');
    await page
      .getByLabel('Tipo de trámite')
      .selectOption({ label: 'Documento fuera del catálogo' });
    await page.getByLabel('Clase de documento').selectOption({ label: 'Oficio' });
    await page.getByLabel('Asunto').fill('Oficio múltiple 045-2026');
    await llenarDatos(page);
    await page.getByLabel(/en nombre de una entidad/i).check();
    await page.getByLabel('Razón social').fill('Municipalidad Provincial de Huamanga');
    await page.getByLabel('RUC').fill('20123456789');
    await adjuntarEscaneo(page, 'oficio-045.pdf');
    await page.getByRole('button', { name: 'Registrar ingreso' }).click();

    const cargo = page.getByRole('region', { name: 'Cargo de recepción' });
    await expect(cargo).toContainText('Oficio: Oficio múltiple 045-2026');
    await expect(cargo).toContainText('oficio-045.pdf');
  });

  comoOperador(
    'con costo y sin voucher: se recibe y queda "Recibido sin voucher"; impresión y reimpresión sin clave (H2-E3, H2-E4)',
    async ({ page }) => {
      await page.goto('/recepcion/registro');
      await page.getByLabel('Tipo de trámite').selectOption({ label: TIPO_CON_COSTO });
      await expect(page.getByText(/Recibido sin voucher/).first()).toBeVisible();
      await llenarDatos(page);
      await adjuntarEscaneo(page, 'solicitud-con-costo.pdf');
      await page.getByRole('button', { name: 'Registrar ingreso' }).click();

      const cargo = page.getByRole('region', { name: 'Cargo de recepción' });
      await expect(cargo.getByText('Recibido sin voucher')).toBeVisible();

      // Imprimir: abre el cuadro de impresión del navegador.
      await page.evaluate(() => {
        (window as unknown as { __impreso: number }).__impreso = 0;
        window.print = () => {
          (window as unknown as { __impreso: number }).__impreso += 1;
        };
      });
      await page.getByRole('button', { name: 'Imprimir cargo' }).click();
      expect(
        await page.evaluate(() => (window as unknown as { __impreso: number }).__impreso),
      ).toBe(1);

      // PDF con la clave.
      const conClave = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Descargar cargo en PDF' }).click();
      const archivoConClave = await (await conClave).path();
      expect((await readFile(archivoConClave)).subarray(0, 5).toString('latin1')).toBe('%PDF-');

      // Reimpresión: sin la clave.
      const reimpreso = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Reimprimir sin clave (PDF)' }).click();
      const descarga = await reimpreso;
      expect(descarga.suggestedFilename()).toMatch(/reimpresion\.pdf$/);
    },
  );
});

test('un usuario de área no ve el registro presencial: ni el enlace ni la página (H2-E6)', async ({
  page,
}) => {
  await ingresarComo(page, USUARIO_AREA.usuario, USUARIO_AREA.clave);
  await expect(page.getByRole('link', { name: 'Registrar un ingreso presencial' })).toHaveCount(0);
  await page.goto('/recepcion/registro');
  await expect(page.getByRole('alert')).toHaveText('Su rol no permite usar esta función.');
});
