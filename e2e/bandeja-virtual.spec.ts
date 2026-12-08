// T098 — Bandeja de ingresos virtuales de punta a punta, por Caddy contra Docker Compose (US3;
// H3-E1 a H3-E6): tres trámites presentados por la API pública llegan a la bandeja del operador, del
// más antiguo al más reciente; abre uno, descarga su documento (mismos bytes) y lo marca como
// revisado; no existe ninguna acción de rechazo; y otro rol no tiene acceso.
import { readFile } from 'node:fs/promises';
import { expect, request, test } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR, TIPO_GRATUITO, USUARIO_AREA } from './soporte/datos.js';
import {
  presentarTramiteVirtual,
  tipoIdPorNombre,
  type TramitePresentado,
} from './soporte/portal-api.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const ACCION_DE_RECHAZO = /rechaz|devolv|elimin|borrar|observ/i;

test.describe.configure({ mode: 'serial' });

let tramites: TramitePresentado[] = [];

test.beforeAll(async ({ baseURL }) => {
  const api = await request.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    await borrarCorreos();
    const tipoId = await tipoIdPorNombre(api, TIPO_GRATUITO);
    tramites = [];
    // Uno tras otro: la hora de recepción fija el orden de la bandeja.
    for (const n of ['uno', 'dos', 'tres']) {
      tramites.push(
        await presentarTramiteVirtual(api, tipoId, `bandeja.${n}.${sufijo}@correo.pe`, n),
      );
    }
  } finally {
    await api.dispose();
  }
});

test('el operador ve los trámites virtuales del más antiguo al más reciente', async ({ page }) => {
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.getByRole('link', { name: 'Bandeja de ingresos virtuales' }).click();
  await expect(page).toHaveURL(/\/recepcion\/bandeja$/);
  await expect(page.getByRole('heading', { name: 'Bandeja de ingresos' })).toBeVisible();

  const [uno, dos, tres] = tramites;
  await expect(page.getByRole('link', { name: tres!.codigo })).toBeVisible();
  const codigos = await page
    .getByRole('table', { name: 'Ingresos' })
    .getByRole('link')
    .allTextContents();
  const posicion = (t: TramitePresentado) => codigos.indexOf(t.codigo);
  expect(posicion(uno!)).toBeGreaterThanOrEqual(0);
  expect(posicion(uno!)).toBeLessThan(posicion(dos!));
  expect(posicion(dos!)).toBeLessThan(posicion(tres!));
  // Pendientes y virtuales, sin ninguna acción para rechazar.
  await expect(
    page.getByRole('table', { name: 'Ingresos' }).getByText('Pendiente').first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: ACCION_DE_RECHAZO })).toHaveCount(0);
});

test('abre uno, descarga su documento sin cambios y lo marca como revisado', async ({ page }) => {
  const [uno, dos] = tramites;
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto('/recepcion/bandeja');
  await page.getByRole('link', { name: dos!.codigo }).click();
  await expect(page.getByRole('heading', { name: 'Detalle del expediente' })).toBeVisible();
  await expect(page.getByText(dos!.codigo, { exact: true })).toBeVisible();
  await expect(page.getByText(dos!.correo)).toBeVisible();
  await expect(page.getByText('Correo verificado')).toBeVisible();
  await expect(page.getByRole('button', { name: ACCION_DE_RECHAZO })).toHaveCount(0);

  // La descarga entrega exactamente lo que se recibió.
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: `Descargar ${dos!.nombreArchivo}` }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toBe(dos!.nombreArchivo);
  expect((await readFile(await archivo.path())).equals(dos!.contenido)).toBe(true);

  // Marcar como revisado: queda quién lo revisó y sale de los pendientes.
  await page.getByRole('button', { name: 'Marcar como revisado' }).click();
  await expect(page.getByText(new RegExp(`Revisado por ${OPERADOR.usuario}`))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar como revisado' })).toHaveCount(0);

  await page.getByRole('link', { name: '← Volver a la bandeja' }).click();
  await expect(page.getByRole('link', { name: uno!.codigo })).toBeVisible();
  await expect(page.getByRole('link', { name: dos!.codigo })).toHaveCount(0);

  // Con "Todos" el revisado sigue ahí, marcado como revisado.
  await page.getByLabel('Revisión').selectOption('TODOS');
  await expect(page).toHaveURL(/revision=TODOS/);
  const fila = page.getByRole('row').filter({ has: page.getByRole('link', { name: dos!.codigo }) });
  await expect(fila).toContainText('Revisado');
});

test('los filtros viven en la dirección: por código', async ({ page }) => {
  const [, , tres] = tramites;
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto(`/recepcion/bandeja?codigo=${encodeURIComponent(tres!.codigo)}`);
  await expect(page.getByLabel('Código')).toHaveValue(tres!.codigo);
  await expect(page.getByRole('table', { name: 'Ingresos' }).getByRole('link')).toHaveText([
    tres!.codigo,
  ]);
});

test('un usuario de área no tiene la bandeja: ni el enlace ni la página (H3-E6)', async ({
  page,
}) => {
  await ingresarComo(page, USUARIO_AREA.usuario, USUARIO_AREA.clave);
  await expect(page.getByRole('link', { name: 'Bandeja de ingresos virtuales' })).toHaveCount(0);
  await page.goto('/recepcion/bandeja');
  await expect(page.getByRole('alert')).toHaveText('Su rol no permite usar esta función.');
});
