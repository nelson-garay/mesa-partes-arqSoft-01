// T080 — Historia 4 de la 005 (quickstart «Fase 3»): el área archiva con un motivo; Mesa de Partes
// archiva un oficio informativo sin derivar; un archivado no admite acciones y sale de las bandejas;
// el administrado lo sigue consultando y ve «Archivado»; quien no corresponde no puede archivar.
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  registrarExpediente,
  USUARIO_SECRETARIA,
  USUARIO_UNIDAD,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);

async function consultar(page: Page, codigo: string, clave: string) {
  await page.goto('/seguimiento');
  await page.getByLabel('Código del expediente').fill(codigo);
  await page.getByLabel('Clave de consulta').fill(clave);
  await page.getByRole('button', { name: 'Consultar' }).click();
}

test('el área archiva con un motivo: queda de solo lectura, sale de la bandeja y el administrado ve «Archivado» (QS Fase 3)', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const t = await registrarExpediente(baseURL, `archivo.area.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, t);

  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await abrirDerivacionDeLaBandeja(page, t.codigo);
  // Con la recepción pendiente no se puede archivar.
  await expect(page.getByRole('button', { name: 'Archivar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Archivar' }).click();
  const dialogo = page.getByRole('dialog', { name: `Archivar ${t.codigo}` });
  await dialogo.getByLabel('Motivo').fill('Constancia entregada; trámite concluido.');
  await dialogo.getByRole('button', { name: 'Confirmar archivo' }).click();
  await expect(page.getByRole('status')).toContainText('se archivó');

  // Solo lectura: se ve el archivo y no queda ninguna acción.
  const archivo = page.getByRole('region', { name: 'Archivo' });
  await expect(archivo).toContainText('Constancia entregada; trámite concluido.');
  for (const nombre of ['Archivar', 'Derivar', 'Responder', 'Devolver']) {
    await expect(page.getByRole('button', { name: nombre, exact: true })).toHaveCount(0);
  }

  // El servidor lo confirma aunque se fuerce la petición.
  const forzada = await page.request.post(`/api/v1/respuestas/expedientes/${t.id}/respuestas`, {
    headers: {
      'X-Requested-With': 'mesa-partes',
      Origin: new URL(baseURL!).origin,
      'Idempotency-Key': randomUUID(),
    },
    data: { texto: 'Tarde.' },
  });
  expect(forzada.status()).toBe(409);
  expect((await forzada.json()).codigo).toBe('EXPEDIENTE_ARCHIVADO');

  // Ya no está en la bandeja y sí en «Archivados».
  await page.goto(`/derivacion/bandeja?vista=TODAS&codigo=${encodeURIComponent(t.codigo)}`);
  await expect(page.getByRole('link', { name: t.codigo })).toHaveCount(0);
  await page.goto(`/derivacion/archivados?codigo=${encodeURIComponent(t.codigo)}`);
  await expect(page.getByRole('table', { name: /archivados/i })).toContainText(t.codigo);

  // El administrado lo sigue consultando y ve «Archivado».
  await consultar(page, t.codigo, t.claveConsulta);
  const estado = page.getByRole('region', { name: 'Estado del trámite' });
  await expect(estado).toContainText('Archivado');
  await expect(page.getByRole('region', { name: 'Recorrido' })).toContainText('Archivado');
});

test('Mesa de Partes archiva un oficio informativo sin derivar', async ({ page, baseURL }) => {
  const t = await registrarExpediente(baseURL, `archivo.mesa.${sufijo}@correo.pe`, {
    claseDocumento: 'OFICIO',
    asunto: 'Oficio informativo de otra entidad',
  });
  await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
  await page.goto(`/recepcion/expedientes/${t.id}`);
  await page.getByRole('button', { name: 'Archivar' }).click();
  const dialogo = page.getByRole('dialog', { name: `Archivar ${t.codigo}` });
  await dialogo.getByLabel('Motivo').fill('Oficio solo informativo.');
  await dialogo.getByRole('button', { name: 'Confirmar archivo' }).click();
  await expect(page.getByRole('status')).toContainText('se archivó');

  // Ya no se puede derivar ni archivar de nuevo, y no está en «Por derivar».
  await expect(page.getByText(/archivado y es de solo lectura/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Derivar', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archivar' })).toHaveCount(0);
  await page.goto('/recepcion/bandeja');
  await page.getByRole('button', { name: 'Por derivar' }).click();
  await expect(page.getByRole('link', { name: t.codigo })).toHaveCount(0);

  await consultar(page, t.codigo, t.claveConsulta);
  await expect(page.getByRole('region', { name: 'Estado del trámite' })).toContainText('Archivado');
});

test('quien no corresponde no puede archivar: otra área recibe 403 y Mesa no archiva lo derivado', async ({
  page,
  browser,
  baseURL,
}) => {
  const t = await registrarExpediente(baseURL, `archivo.denegado.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, t);
  const cabeceras = {
    'X-Requested-With': 'mesa-partes',
    Origin: new URL(baseURL!).origin,
  };

  await ingresarComo(page, USUARIO_UNIDAD.usuario, USUARIO_UNIDAD.clave);
  const ajena = await page.request.post(`/api/v1/derivacion/expedientes/${t.id}/archivo`, {
    headers: { ...cabeceras, 'Idempotency-Key': randomUUID() },
    data: { motivo: 'Intento sin competencia.' },
  });
  expect(ajena.status()).toBe(403);

  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const mesa = await contexto.newPage();
    await ingresarComo(mesa, OPERADOR.usuario, OPERADOR.clave);
    const derivado = await mesa.request.post(`/api/v1/derivacion/expedientes/${t.id}/archivo`, {
      headers: { ...cabeceras, 'Idempotency-Key': randomUUID() },
      data: { motivo: 'Ya lo atiende otra área.' },
    });
    expect(derivado.status()).toBe(403);
  } finally {
    await contexto.close();
  }

  // Sigue sin archivar: el administrado no ve «Archivado».
  await consultar(page, t.codigo, t.claveConsulta);
  await expect(page.getByRole('region', { name: 'Estado del trámite' })).not.toContainText(
    'Archivado',
  );
});
