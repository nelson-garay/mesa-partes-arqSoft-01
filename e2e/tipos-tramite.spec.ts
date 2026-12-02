// T137 — Catálogo de tipos de trámite de punta a punta (H5-E1 a H5-E4; quickstart, escenarios 10
// y 11): registrar un tipo gratuito y sin requisitos; rechazar otro con costo negativo o plazo 0
// indicando qué falta; cambiar su costo y ver las dos versiones con su vigencia; desactivarlo y
// comprobar con GET /api/v1/tipos-tramite/ofrecibles que ya no aparece; reactivarlo y que vuelve.
import { expect, test, type Page } from '@playwright/test';
import { ADMIN } from './soporte/datos.js';
import { crearAdministrador, literal, psql } from './soporte/sistema.js';

const ADMINISTRADOR = {
  usuario: 'admin.catalogo',
  nombre: 'Administración del Catálogo',
  clave: 'clave larga del administrador del catalogo',
};
const TIPO = 'Constancia de Estudios E2E';

async function ingresar(page: Page) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(ADMINISTRADOR.usuario);
  await page.getByLabel('Contraseña').fill(ADMINISTRADOR.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function abrirTipo(page: Page) {
  await page.goto('/administracion/tipos-tramite');
  await page.getByRole('link', { name: TIPO }).click();
  await expect(page.getByRole('heading', { name: `Tipo de trámite ${TIPO}` })).toBeVisible();
}

/** Nombres de los tipos ofrecibles, con la sesión del navegador (contexto `request`). */
async function ofrecibles(page: Page): Promise<string[]> {
  const res = await page.request.get('/api/v1/tipos-tramite/ofrecibles');
  expect(res.status()).toBe(200);
  return ((await res.json()) as Array<{ nombre: string }>).map((t) => t.nombre);
}

async function cambiarEstado(page: Page, boton: string) {
  await page.getByRole('button', { name: boton }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar' }).click();
}

test.describe.serial('catálogo de tipos de trámite', () => {
  test.beforeAll(() => {
    crearAdministrador(
      ADMINISTRADOR.usuario,
      ADMINISTRADOR.nombre,
      ADMINISTRADOR.clave,
      ADMIN.usuario,
    );
  });

  test('registra un tipo gratuito y sin requisitos (H5-E1)', async ({ page }) => {
    await ingresar(page);
    await page.getByRole('link', { name: 'Gestionar tipos de trámite' }).click();
    await page.getByRole('link', { name: 'Nuevo tipo de trámite' }).click();
    await page.getByLabel('Nombre del tipo de trámite').fill(TIPO);
    await page.getByLabel('Gratuito').check();
    await page.getByLabel('Plazo en días hábiles').fill('3');
    await page.getByLabel('Área destino').selectOption({ label: ADMIN.area });
    await page.getByRole('button', { name: 'Registrar tipo de trámite' }).click();

    await expect(page.getByRole('heading', { name: `Tipo de trámite ${TIPO}` })).toBeVisible();
    await expect(page.getByText('Gratuito', { exact: true }).first()).toBeVisible();
    expect(await ofrecibles(page)).toContain(TIPO);
  });

  test('rechaza un costo negativo y un plazo 0 indicando qué falta (H5-E2)', async ({ page }) => {
    await ingresar(page);
    await page.goto('/administracion/tipos-tramite/nuevo');
    await page.getByLabel('Nombre del tipo de trámite').fill('Trámite Incompleto E2E');
    await page.getByLabel('Costo en soles').fill('-5');
    await page.getByLabel('Plazo en días hábiles').fill('0');
    await page.getByLabel('Área destino').selectOption({ label: ADMIN.area });
    await page.getByRole('button', { name: 'Registrar tipo de trámite' }).click();
    const alerta = page.getByRole('alert');
    await expect(alerta).toContainText('El costo debe ser un monto en soles mayor o igual a cero');
    await expect(alerta).toContainText('El plazo debe ser un número entero de días hábiles');
    expect(
      Number(
        psql(`SELECT count(*) FROM administracion.tipo_tramite
               WHERE nombre = ${literal('Trámite Incompleto E2E')}`),
      ),
    ).toBe(0);
  });

  test('cambiar el costo crea la versión 2 y conserva la 1 con su vigencia (H5-E3)', async ({
    page,
  }) => {
    await ingresar(page);
    await abrirTipo(page);
    await page.getByLabel('Gratuito').uncheck();
    await page.getByLabel('Costo en soles').fill('15.50');
    await page.getByRole('button', { name: 'Registrar nuevas condiciones' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Las nuevas condiciones rigen desde ahora (versión 2).',
    );

    await page.getByRole('link', { name: 'Ver versiones de las condiciones' }).click();
    const filas = page
      .getByRole('table', { name: 'Versiones de las condiciones' })
      .getByRole('row');
    await expect(filas).toHaveCount(3);
    await expect(filas.nth(1)).toContainText('S/ 15.50');
    await expect(filas.nth(1)).toContainText('Vigente');
    await expect(filas.nth(2)).toContainText('Gratuito');
    await expect(filas.nth(2)).not.toContainText('Vigente');
  });

  test('desactivado no se ofrece; reactivado vuelve (H5-E4, FR-025)', async ({ page }) => {
    await ingresar(page);
    await abrirTipo(page);
    await cambiarEstado(page, 'Desactivar tipo de trámite');
    await expect(page.getByRole('button', { name: 'Activar tipo de trámite' })).toBeVisible();
    expect(await ofrecibles(page)).not.toContain(TIPO);

    await cambiarEstado(page, 'Activar tipo de trámite');
    await expect(page.getByRole('button', { name: 'Desactivar tipo de trámite' })).toBeVisible();
    expect(await ofrecibles(page)).toContain(TIPO);

    expect(
      psql(`SELECT string_agg(accion, ',' ORDER BY secuencia) FROM historial.evento
             WHERE entidad_tipo = 'TIPO_TRAMITE' AND entidad_etiqueta = ${literal(TIPO)}`),
    ).toBe(
      'TIPO_TRAMITE_CREADO,CONDICIONES_TIPO_TRAMITE_CAMBIADAS,TIPO_TRAMITE_DESACTIVADO,TIPO_TRAMITE_ACTIVADO',
    );
  });
});
