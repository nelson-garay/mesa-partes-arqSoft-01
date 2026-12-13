// T065 — Informe PDF de punta a punta (007, historia 3; ADR-022; quickstart): el Operador descarga el PDF
// con el botón; los demás roles no ven el botón y la ruta directa devuelve 403. Archivo propio: no se
// edita `reportes.spec.ts`. La descarga se comprueba por su contenido (%PDF) y su nombre; revisar a mano
// el contenido del PDF (quién, cuándo, filtros, aviso y leyenda) es parte de T070.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { ADMIN, OPERADOR } from './soporte/datos.js';
import { USUARIO_DIRECCION, USUARIO_SECRETARIA } from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';
import { crearAdministrador } from './soporte/sistema.js';

const ADMINISTRADOR = {
  usuario: 'admin.informe',
  nombre: 'Administración del Informe',
  clave: 'clave larga del administrador del informe',
};
const BOTON = { name: 'Descargar informe PDF' };
const RUTA_INFORME = '/api/v1/reportes/expedientes/informe?periodo=ANIO&valor=2026';

test.describe.serial('informe PDF del reporte', () => {
  test.beforeAll(() => {
    crearAdministrador(
      ADMINISTRADOR.usuario,
      ADMINISTRADOR.nombre,
      ADMINISTRADOR.clave,
      ADMIN.usuario,
    );
  });

  test('el Operador descarga el informe PDF con el botón', async ({ page }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page.getByRole('row', { name: /^Total/ })).toBeVisible();

    const descarga = page.waitForEvent('download');
    await page.getByRole('button', BOTON).click();
    const archivo = await descarga;

    expect(archivo.suggestedFilename()).toBe('reporte-expedientes.pdf');
    const ruta = await archivo.path();
    const contenido = await readFile(ruta);
    expect(contenido.subarray(0, 4).toString('latin1')).toBe('%PDF');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('el Operador descarga el informe con un estado elegido y el servidor recibe ese filtro', async ({
    page,
  }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.goto('/reportes');
    await page.getByLabel('Estado').selectOption({ label: 'Archivado' });
    await page.getByRole('button', { name: 'Consultar' }).click();
    await expect(page.getByRole('row', { name: /^Archivado/ })).toHaveAttribute(
      'aria-current',
      'true',
    );

    const peticion = page.waitForRequest((r) => r.url().includes('/reportes/expedientes/informe'));
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', BOTON).click();
    expect(new URL((await peticion).url()).searchParams.get('estado')).toBe('ARCHIVADO');
    expect((await descarga).suggestedFilename()).toBe('reporte-expedientes.pdf');
  });

  for (const [nombre, cuenta] of [
    ['Usuario de área', USUARIO_SECRETARIA],
    ['Dirección General', USUARIO_DIRECCION],
    ['Administrador', { usuario: ADMINISTRADOR.usuario, clave: ADMINISTRADOR.clave }],
  ] as const) {
    test(`${nombre} no ve el botón y la ruta directa devuelve 403`, async ({ page }) => {
      await ingresarComo(page, cuenta.usuario, cuenta.clave);
      await page.getByRole('link', { name: 'Reportes' }).click();
      await expect(page.getByRole('row', { name: /^Total/ })).toBeVisible();
      await expect(page.getByRole('button', BOTON)).toHaveCount(0);

      const directa = await page.request.get(RUTA_INFORME);
      expect(directa.status()).toBe(403);
      expect((await directa.json()).codigo).toBe('ACCESO_DENEGADO');
      expect(directa.headers()['content-type']).toMatch(/problem\+json/);
    });
  }
});
