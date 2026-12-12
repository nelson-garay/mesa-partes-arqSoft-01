// T051 — Historia 3 de la 005 (quickstart «Fase 2»): el administrado consulta con código y clave sin
// iniciar sesión; ve estado, área y recorrido; descarga el documento de la respuesta; el error de
// clave es el mismo para un código inexistente; y el bloqueo dice «más tarde», sin hora y distinto.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { borrarCorreos } from './soporte/correo.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  registrarExpediente,
  USUARIO_SECRETARIA,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const NO_CORRECTOS = /el código o la clave no son correctos/i;
const MAS_TARDE = /vuelva a intentarlo más tarde/i;

async function consultar(page: Page, codigo: string, clave: string) {
  await page.goto('/seguimiento');
  await page.getByLabel('Código del expediente').fill(codigo);
  await page.getByLabel('Clave de consulta').fill(clave);
  await page.getByRole('button', { name: 'Consultar' }).click();
}

test('un expediente sin derivar está «Recibido» en Mesa de Partes y la clave no queda en la URL', async ({
  page,
  baseURL,
}) => {
  await borrarCorreos();
  const t = await registrarExpediente(baseURL, `consulta.sin.derivar.${sufijo}@correo.pe`);
  await consultar(page, t.codigo, t.claveConsulta);
  const estado = page.getByRole('region', { name: 'Estado del trámite' });
  await expect(estado).toContainText('Recibido');
  await expect(estado).toContainText('Mesa de Partes');
  await expect(page.getByRole('region', { name: 'Recorrido' })).toContainText(
    'Recibido en Mesa de Partes',
  );
  // Ni la clave ni el código viajan en la URL (FR-018), y no se guardan en el navegador.
  expect(page.url()).not.toContain(t.claveConsulta);
  expect(new URL(page.url()).search).toBe('');
  const guardado = await page.evaluate(() =>
    JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie }),
  );
  expect(guardado).not.toContain(t.claveConsulta);
});

test('clave incorrecta y código inexistente muestran el mismo mensaje', async ({
  page,
  baseURL,
}) => {
  const t = await registrarExpediente(baseURL, `consulta.error.${sufijo}@correo.pe`);
  await consultar(page, t.codigo, 'ZZZZ-9999-ZZZZ');
  await expect(page.getByRole('alert')).toContainText(NO_CORRECTOS);
  await consultar(page, 'EXP-2026-999999', t.claveConsulta);
  await expect(page.getByRole('alert')).toContainText(NO_CORRECTOS);
});

test('tras 5 fallos, el sexto intento dice «más tarde», sin hora y distinto del de clave incorrecta', async ({
  page,
  baseURL,
}) => {
  const t = await registrarExpediente(baseURL, `consulta.bloqueo.${sufijo}@correo.pe`);
  for (let i = 0; i < 5; i++) {
    await consultar(page, t.codigo, 'ZZZZ-9999-ZZZZ');
    await expect(page.getByRole('alert')).toContainText(NO_CORRECTOS);
  }
  await consultar(page, t.codigo, 'ZZZZ-9999-ZZZZ');
  const alerta = page.getByRole('alert');
  await expect(alerta).toContainText(MAS_TARDE);
  expect(await alerta.innerText()).not.toMatch(/\d/);
  await expect(alerta).not.toContainText(NO_CORRECTOS);
  // Aunque la clave sea la correcta, mientras dura el bloqueo no se consulta.
  await consultar(page, t.codigo, t.claveConsulta);
  await expect(page.getByRole('alert')).toContainText(MAS_TARDE);
});

test('el administrado ve la respuesta del área y descarga su documento', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const t = await registrarExpediente(baseURL, `consulta.respuesta.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, t);

  // Secretaría recibe y responde con un PDF.
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  const contenido = pdfValido(`respuesta ${sufijo}`);
  try {
    const secretaria = await contexto.newPage();
    await ingresarComo(secretaria, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
    await abrirDerivacionDeLaBandeja(secretaria, t.codigo);
    await secretaria.getByRole('button', { name: 'Confirmar recepción' }).click();
    await expect(
      secretaria.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
    ).toBeVisible();
    await secretaria.getByRole('button', { name: 'Responder', exact: true }).click();
    const dialogo = secretaria.getByRole('dialog', { name: `Responder ${t.codigo}` });
    await dialogo.getByLabel('Texto de la respuesta').fill('Su certificado está listo.');
    await dialogo.getByLabel(/Adjuntos/).setInputFiles(comoArchivo('certificado.pdf', contenido));
    await dialogo.getByRole('button', { name: 'Confirmar respuesta' }).click();
    await expect(secretaria.getByRole('status')).toContainText('Se registró la respuesta');
  } finally {
    await contexto.close();
  }

  // El administrado, sin sesión, ve el estado y descarga el documento de la respuesta.
  await consultar(page, t.codigo, t.claveConsulta);
  const estado = page.getByRole('region', { name: 'Estado del trámite' });
  await expect(estado).toContainText('Respondido');
  await expect(estado).toContainText('Secretaría Académica');
  const recorrido = page.getByRole('region', { name: 'Recorrido' });
  await expect(recorrido).toContainText('Enviado a Secretaría Académica');
  await expect(recorrido).toContainText('Respondido');
  await expect(page.getByText('Su certificado está listo.')).toBeVisible();
  // Lo que no es del administrado no aparece.
  await expect(page.getByText(USUARIO_SECRETARIA.usuario)).toHaveCount(0);

  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar certificado.pdf' }).click();
  expect((await readFile(await (await descarga).path())).equals(contenido)).toBe(true);
});
