// T042 — Reporte en pantalla de punta a punta (007, historia 1 y 2; quickstart): los cuatro roles abren
// /reportes; el Operador filtra por área; el Usuario de área y Dirección no ven el selector de área y
// solo ven lo suyo; el Administrador ve conteos globales; un periodo sin datos muestra ceros; siempre
// aparece el aviso de estado actual. El PDF va en `reportes-informe.spec.ts` (T065), no aquí.
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, OPERADOR } from './soporte/datos.js';
import { SECRETARIA, USUARIO_DIRECCION, USUARIO_SECRETARIA } from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';
import { crearAdministrador } from './soporte/sistema.js';

const ADMINISTRADOR = {
  usuario: 'admin.reportes',
  nombre: 'Administración de Reportes',
  clave: 'clave larga del administrador de reportes',
};
// Texto real de `AVISO_ESTADO_ACTUAL` (backend/src/modules/reportes/domain/reporte.ts), que la pantalla muestra tal cual.
const AVISO =
  /Los estados son los actuales, no los que tenía cada expediente en su fecha de ingreso\./;
// La línea de alcance y periodo. «Todo el sistema» solo no sirve: el Operador también tiene esa opción en el selector de área.
const ALCANCE_GLOBAL = /Todo el sistema · (Día|Mes|Año) /;

/** Elige el periodo y consulta; el valor se escribe en el control que corresponde (día, mes o año). */
async function consultar(page: Page, periodo: 'Día' | 'Mes' | 'Año', valor: string) {
  await page.getByLabel('Periodo').selectOption({ label: periodo });
  await page.getByLabel(periodo, { exact: true }).fill(valor);
  await page.getByRole('button', { name: 'Consultar' }).click();
}

async function numero(page: Page, fila: string): Promise<number> {
  const texto = await page
    .getByRole('row', { name: new RegExp(`^${fila}`) })
    .getByRole('cell')
    .innerText();
  return Number(texto.trim());
}

/** Los cuatro estados suman el total, y «Pendientes» es Recibido + En trámite (SC-001). */
async function esCoherente(page: Page) {
  const [total, rec, tra, res, arc, pen] = await Promise.all(
    ['Total', 'Recibido', 'En trámite', 'Respondido', 'Archivado', 'Pendientes'].map((f) =>
      numero(page, f),
    ),
  );
  expect(total).toBe(rec! + tra! + res! + arc!);
  expect(pen).toBe(rec! + tra!);
}

test.describe.serial('reportes en pantalla', () => {
  test.beforeAll(() => {
    crearAdministrador(
      ADMINISTRADOR.usuario,
      ADMINISTRADOR.nombre,
      ADMINISTRADOR.clave,
      ADMIN.usuario,
    );
  });

  test('el Operador abre /reportes, ve el aviso y el reporte coherente, y filtra por área', async ({
    page,
  }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page).toHaveURL(/\/reportes$/);
    await expect(page.getByRole('heading', { name: 'Reportes' })).toBeVisible();
    await expect(page.getByText(AVISO)).toBeVisible();
    await expect(page.getByText(ALCANCE_GLOBAL)).toBeVisible();
    await expect(page.getByRole('row', { name: /^Total/ })).toBeVisible();
    await esCoherente(page);

    // Solo el Operador tiene selector de área.
    const area = page.getByLabel('Área');
    await expect(area).toBeVisible();
    await area.selectOption({ label: SECRETARIA });
    await page.getByRole('button', { name: 'Consultar' }).click();
    await expect(page.getByText(`Expedientes de ${SECRETARIA}`)).toBeVisible();
    await esCoherente(page);

    // El filtro de estado solo destaca: los cuatro estados y el total siguen a la vista.
    await page.getByLabel('Estado').selectOption({ label: 'Archivado' });
    await page.getByRole('button', { name: 'Consultar' }).click();
    await expect(page.getByRole('row', { name: /^Archivado/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    for (const fila of ['Total', 'Recibido', 'En trámite', 'Respondido', 'Pendientes']) {
      await expect(page.getByRole('row', { name: new RegExp(`^${fila}`) })).toBeVisible();
    }
  });

  test('un periodo sin datos muestra ceros y no un error (año 2099)', async ({ page }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.goto('/reportes');
    await consultar(page, 'Año', '2099');
    await expect(page.getByRole('row', { name: /^Total/ })).toContainText('0');
    for (const fila of ['Recibido', 'En trámite', 'Respondido', 'Archivado', 'Pendientes']) {
      await expect(page.getByRole('row', { name: new RegExp(`^${fila}`) })).toContainText('0');
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(AVISO)).toBeVisible();
  });

  test('un año fuera de 2000 a 2100 se rechaza con un mensaje', async ({ page }) => {
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.goto('/reportes');
    await consultar(page, 'Año', '1999');
    await expect(page.getByRole('alert')).toContainText(/2000 y 2100/);
  });

  test('el Usuario de área no ve el selector de área, ve solo lo suyo y el servidor rechaza un areaId', async ({
    page,
  }) => {
    await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page.getByText(`Expedientes de ${SECRETARIA}`)).toBeVisible();
    await expect(page.getByLabel('Área')).toHaveCount(0);
    await expect(page.getByText(AVISO)).toBeVisible();
    await esCoherente(page);

    // El alcance lo decide el servidor: forzar la petición con un áreaId es 400 FILTRO_NO_PERMITIDO.
    const forzada = await page.request.get(
      '/api/v1/reportes/expedientes?periodo=ANIO&valor=2026&areaId=0193a5c2-0000-7000-8000-0000000000a1',
    );
    expect(forzada.status()).toBe(400);
    expect((await forzada.json()).codigo).toBe('FILTRO_NO_PERMITIDO');
  });

  test('Dirección General tampoco ve el selector de área y ve lo suyo', async ({ page }) => {
    await ingresarComo(page, USUARIO_DIRECCION.usuario, USUARIO_DIRECCION.clave);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page.getByRole('heading', { name: 'Reportes' })).toBeVisible();
    await expect(page.getByLabel('Área')).toHaveCount(0);
    await expect(page.getByText('Expedientes de Dirección General')).toBeVisible();
    await esCoherente(page);
  });

  test('el Administrador ve conteos globales, sin selector de área y sin ningún dato de un expediente', async ({
    page,
  }) => {
    await ingresarComo(page, ADMINISTRADOR.usuario, ADMINISTRADOR.clave);
    await page.getByRole('link', { name: 'Reportes' }).click();
    await expect(page.getByText(ALCANCE_GLOBAL)).toBeVisible();
    await expect(page.getByLabel('Área')).toHaveCount(0);
    await expect(page.getByText(AVISO)).toBeVisible();
    await esCoherente(page);
    // Solo conteos: ni un código de expediente en la pantalla.
    await expect(page.getByText(/EXP-\d{4}-\d{6}/)).toHaveCount(0);
  });
});
