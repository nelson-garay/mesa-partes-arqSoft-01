// T082 — Historias 1 a 3 de la 004 (quickstart «Fase C», C1 a C7): Secretaría observa un expediente
// desde el navegador, el administrado recibe un aviso por correo SIN el motivo ni la clave, ve la
// observación como aviso destacado en su consulta y subsana con un documento nuevo y un reemplazo;
// después ve el cierre. Mesa de Partes no ve «Observar» en ninguna de sus pantallas (FR-003).
import { expect, test, type Page } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { borrarCorreos, leerAvisoDeObservacion } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  registrarExpediente,
  USUARIO_SECRETARIA,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const MOTIVO = `Falta la copia legible del DNI (${sufijo}).`;

/** Errores de consola de una página: el recorrido completo no debe producir ninguno. */
function vigilarConsola(page: Page): string[] {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(m.text());
  });
  page.on('pageerror', (e) => errores.push(e.message));
  return errores;
}

test('observar, avisar por correo, consultar y subsanar desde el navegador (QS C1 a C7)', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const correo = `observacion.${sufijo}@correo.pe`;
  const tramite = await registrarExpediente(baseURL, correo);
  await derivarComoMesa(browser, baseURL, tramite);

  // C1: Secretaría recibe y observa desde el detalle, con el aviso de que el motivo lo ve el administrado.
  const erroresArea = vigilarConsola(page);
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await abrirDerivacionDeLaBandeja(page, tramite.codigo);
  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Observar', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: `Observar ${tramite.codigo}` });
  await expect(dialogo.getByText(/lo verá el administrado y no viaja por correo/i)).toBeVisible();
  await dialogo.getByLabel('Motivo de la observación').fill(MOTIVO);
  await dialogo.getByRole('button', { name: 'Registrar observación' }).click();
  await expect(dialogo.getByText(/Aviso al administrado:/)).toBeVisible();
  await dialogo.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('status')).toContainText(
    `Se observó el expediente ${tramite.codigo}`,
  );
  await expect(page.getByRole('button', { name: 'Observar', exact: true })).toHaveCount(0);
  expect(erroresArea).toEqual([]);

  // El aviso por correo no trae el motivo ni la clave de consulta (FR-011, FR-036).
  const aviso = await leerAvisoDeObservacion(correo);
  expect(aviso.texto).toContain(tramite.codigo);
  expect(aviso.texto).not.toContain(MOTIVO);
  expect(aviso.texto).not.toContain(tramite.claveConsulta);

  // C3: el administrado, sin sesión, ve la observación como aviso destacado y el formulario.
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const admin = await contexto.newPage();
    const erroresAdmin = vigilarConsola(admin);
    await admin.goto('/seguimiento');
    await admin.getByLabel('Código del expediente').fill(tramite.codigo);
    await admin.getByLabel('Clave de consulta').fill(tramite.claveConsulta);
    await admin.getByRole('button', { name: 'Consultar' }).click();
    const destacado = admin.getByRole('region', { name: 'Observación de su trámite' });
    await expect(destacado).toContainText('Su trámite tiene una observación');
    await expect(destacado).toContainText(MOTIVO);
    // El estado y el recorrido son los de siempre: no hay estado ni pasos nuevos.
    await expect(admin.getByRole('region', { name: 'Estado del trámite' })).toContainText(
      'En trámite',
    );
    await expect(admin.getByRole('region', { name: 'Recorrido' })).not.toContainText(/observ/i);
    // C6: la clave no queda en la URL ni en el almacenamiento del navegador.
    expect(new URL(admin.url()).search).toBe('');
    const guardado = await admin.evaluate(() =>
      JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie }),
    );
    expect(guardado).not.toContain(tramite.claveConsulta);

    // C4: un documento nuevo y un reemplazo del documento presentado, en un solo envío.
    const formulario = admin.getByRole('region', { name: 'Subsanar la observación' });
    await formulario
      .getByLabel(/archivos a presentar/i)
      .setInputFiles([
        comoArchivo('dni.pdf', pdfValido(`dni ${sufijo}`)),
        comoArchivo('solicitud-corregida.pdf', pdfValido(`solicitud ${sufijo}`)),
      ]);
    await formulario.getByLabel('Acción de solicitud-corregida.pdf').selectOption('REEMPLAZA');
    const reemplazo = formulario.getByLabel('Documento que reemplaza solicitud-corregida.pdf');
    const original = await reemplazo
      .locator('option', { hasText: tramite.nombreArchivo })
      .getAttribute('value');
    expect(original).toBeTruthy();
    await reemplazo.selectOption(original!);
    await formulario.getByRole('button', { name: 'Enviar subsanación' }).click();

    // El cierre: se confirma lo recibido y la observación deja de mostrarse.
    await expect(admin.getByText(/su subsanación fue recibida/i)).toBeVisible();
    await expect(admin.getByRole('region', { name: 'Observación de su trámite' })).toHaveCount(0);
    await expect(admin.getByLabel(/archivos a presentar/i)).toHaveCount(0);
    expect(erroresAdmin).toEqual([]);
  } finally {
    await contexto.close();
  }

  // C2: Mesa de Partes no ve ninguna acción para observar (FR-003).
  const mesa = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const operador = await mesa.newPage();
    await ingresarComo(operador, OPERADOR.usuario, OPERADOR.clave);
    await operador.goto('/recepcion/bandeja');
    await expect(operador.getByRole('link', { name: tramite.codigo })).toBeVisible();
    await expect(operador.getByRole('button', { name: /observ/i })).toHaveCount(0);
    await operador.goto(`/recepcion/expedientes/${tramite.id}`);
    await expect(operador.getByText(tramite.codigo).first()).toBeVisible();
    await expect(operador.getByRole('button', { name: /observ/i })).toHaveCount(0);
  } finally {
    await mesa.close();
  }
});
