// T102 — Flujo de punta a punta de la 005 (quickstart «Fase 4»): responder → consultar → archivar →
// consultar. Un administrado registra su trámite; Mesa de Partes lo deriva; Secretaría lo recibe y
// responde con un PDF; el administrado ve «Respondido» y descarga el documento; Secretaría archiva
// con un motivo; el administrado ve «Archivado» y sigue descargando la respuesta; el expediente sale
// de la bandeja y no admite más acciones. Reutiliza los apoyos de las pruebas de cada historia.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { borrarCorreos, leerAvisoDeRespuesta } from './soporte/correo.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  registrarExpediente,
  USUARIO_SECRETARIA,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const TEXTO = 'Su constancia está lista; recójala en Secretaría Académica.';
const MOTIVO = 'Constancia entregada; trámite concluido.';

async function consultar(page: Page, codigo: string, clave: string) {
  await page.goto('/seguimiento');
  await page.getByLabel('Código del expediente').fill(codigo);
  await page.getByLabel('Clave de consulta').fill(clave);
  await page.getByRole('button', { name: 'Consultar' }).click();
}

test('responder, consultar, archivar y volver a consultar: el flujo completo de la 005', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const correo = `flujo.completo.${sufijo}@correo.pe`;
  const t = await registrarExpediente(baseURL, correo);
  await derivarComoMesa(browser, baseURL, t);
  const contenido = pdfValido(`flujo completo ${sufijo}`);

  // 1. Secretaría recibe y responde con texto y un PDF.
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await abrirDerivacionDeLaBandeja(page, t.codigo);
  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Responder', exact: true }).click();
  const responder = page.getByRole('dialog', { name: `Responder ${t.codigo}` });
  await responder.getByLabel('Texto de la respuesta').fill(TEXTO);
  await responder.getByLabel(/Adjuntos/).setInputFiles(comoArchivo('constancia.pdf', contenido));
  await responder.getByRole('button', { name: 'Confirmar respuesta' }).click();
  await expect(page.getByRole('status')).toContainText('Se registró la respuesta');

  // El aviso al administrado no lleva el contenido de la respuesta.
  const aviso = await leerAvisoDeRespuesta(correo);
  expect(aviso.texto).toContain(t.codigo);
  expect(aviso.texto).not.toContain(TEXTO);

  // 2. El administrado, sin sesión, ve «Respondido» y descarga el documento.
  const administrado = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const publica = await administrado.newPage();
    await consultar(publica, t.codigo, t.claveConsulta);
    const estado = publica.getByRole('region', { name: 'Estado del trámite' });
    await expect(estado).toContainText('Respondido');
    await expect(estado).toContainText('Secretaría Académica');
    await expect(publica.getByText(TEXTO)).toBeVisible();
    const primera = publica.waitForEvent('download');
    await publica.getByRole('button', { name: 'Descargar constancia.pdf' }).click();
    expect((await readFile(await (await primera).path())).equals(contenido)).toBe(true);
  } finally {
    await administrado.close();
  }

  // 3. Secretaría archiva con un motivo: queda de solo lectura.
  await page.getByRole('button', { name: 'Archivar' }).click();
  const archivar = page.getByRole('dialog', { name: `Archivar ${t.codigo}` });
  await archivar.getByLabel('Motivo').fill(MOTIVO);
  await archivar.getByRole('button', { name: 'Confirmar archivo' }).click();
  await expect(page.getByRole('status')).toContainText('se archivó');
  await expect(page.getByRole('region', { name: 'Archivo' })).toContainText(MOTIVO);
  for (const nombre of ['Archivar', 'Derivar', 'Responder', 'Devolver']) {
    await expect(page.getByRole('button', { name: nombre, exact: true })).toHaveCount(0);
  }
  // La respuesta se conserva en el expediente archivado.
  await expect(page.getByRole('region', { name: 'Respuestas' }).getByText(TEXTO)).toBeVisible();

  // Sale de la bandeja y aparece en «Archivados».
  await page.goto(`/derivacion/bandeja?vista=TODAS&codigo=${encodeURIComponent(t.codigo)}`);
  await expect(page.getByRole('link', { name: t.codigo })).toHaveCount(0);
  await page.goto(`/derivacion/archivados?codigo=${encodeURIComponent(t.codigo)}`);
  await expect(page.getByRole('table', { name: /archivados/i })).toContainText(t.codigo);

  // 4. El administrado vuelve a consultar: ve «Archivado» y la respuesta sigue disponible.
  const otraVez = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const publica = await otraVez.newPage();
    await consultar(publica, t.codigo, t.claveConsulta);
    await expect(publica.getByRole('region', { name: 'Estado del trámite' })).toContainText(
      'Archivado',
    );
    await expect(publica.getByRole('region', { name: 'Recorrido' })).toContainText('Archivado');
    await expect(publica.getByText(TEXTO)).toBeVisible();
    const segunda = publica.waitForEvent('download');
    await publica.getByRole('button', { name: 'Descargar constancia.pdf' }).click();
    expect((await readFile(await (await segunda).path())).equals(contenido)).toBe(true);
  } finally {
    await otraVez.close();
  }
});
