// T082 — Historias 1 a 3 de la 004 (quickstart «Fase C», C1 a C7): Secretaría observa un expediente
// desde el navegador, el administrado recibe un aviso por correo SIN el motivo ni la clave, ve la
// observación como aviso destacado en su consulta y subsana con un documento nuevo y un reemplazo;
// después ve el cierre. Mesa de Partes no ve «Observar» en ninguna de sus pantallas (FR-003).
// T093 (fase D): al final, Secretaría abre el detalle del expediente subsanado, ve qué se agregó y qué
// se reemplazó y descarga la versión anterior con su contenido intacto (quickstart D2 a D4).
import { readFile } from 'node:fs/promises';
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
import { psql } from './soporte/sistema.js';

const sufijo = Date.now().toString(36);
const MOTIVO = `Falta la copia legible del DNI (${sufijo}).`;

/**
 * 401 legítimo del diseño: al cargar cualquier página, `ProveedorSesion` pregunta `GET /api/v1/sesion`
 * porque la cookie de sesión es HttpOnly y el frontend no puede saber si vale. Sin sesión (la pantalla de
 * inicio de sesión y la consulta pública) el backend responde 401 y el navegador lo escribe en la consola
 * como «Failed to load resource… 401». Es solo ese mensaje, de esa URL: cualquier otro 401 cuenta.
 */
function esComprobacionDeSesion(url: string, texto: string): boolean {
  let ruta = '';
  try {
    ruta = new URL(url).pathname;
  } catch {
    return false;
  }
  return ruta === '/api/v1/sesion' && /Failed to load resource.*\b401\b/.test(texto);
}

/**
 * Errores de consola de una página: el recorrido completo no debe producir ninguno, salvo la
 * comprobación de sesión sin cookie (arriba). Cada entrada lleva la URL del recurso para diagnosticar.
 */
function vigilarConsola(page: Page): string[] {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location().url;
    if (esComprobacionDeSesion(url, m.text())) return;
    errores.push(`${m.text()} [url: ${url || 'sin url'}]`);
  });
  page.on('pageerror', (e) => errores.push(`${e.message} [pageerror]`));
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
  expect(erroresArea, `Errores de consola del área:\n${erroresArea.join('\n')}`).toEqual([]);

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
    // `limites-proxy.spec.ts` (antes en el orden alfabético) agota el límite por origen durante 60 minutos y
    // comparte el origen con esta prueba: sin restablecer, la consulta correcta recibiría el bloqueo.
    // Solo se vacían los contadores aquí; lo que comprueba limites-proxy no se debilita.
    psql('DELETE FROM consulta.contador_intento');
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
    expect(
      erroresAdmin,
      `Errores de consola del administrado:\n${erroresAdmin.join('\n')}`,
    ).toEqual([]);
  } finally {
    await contexto.close();
  }

  // C2: Mesa de Partes no ve ninguna acción para observar (FR-003).
  const mesa = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const operador = await mesa.newPage();
    await ingresarComo(operador, OPERADOR.usuario, OPERADOR.clave);
    await operador.goto('/recepcion/bandeja');
    // Por defecto la bandeja lista solo los pendientes de revisión: este trámite ya fue derivado
    // (y por tanto revisado), así que no figura en ella. Se espera a que cargue el resultado
    // (la tabla o el aviso de vacío) para que la ausencia de «Observar» no sea trivial.
    await expect(operador.getByRole('heading', { name: 'Bandeja de ingresos' })).toBeVisible();
    await expect(
      operador
        .getByRole('table', { name: 'Ingresos' })
        .or(operador.getByText('No hay ingresos con esos filtros.')),
    ).toBeVisible();
    await expect(operador.getByRole('button', { name: /observ/i })).toHaveCount(0);
    await operador.goto(`/recepcion/expedientes/${tramite.id}`);
    await expect(operador.getByText(tramite.codigo).first()).toBeVisible();
    await expect(operador.getByRole('button', { name: /observ/i })).toHaveCount(0);
  } finally {
    await mesa.close();
  }

  // D2: el área ve la observación ya subsanada, la fecha de recepción y, por documento, qué hizo.
  await abrirDerivacionDeLaBandeja(page, tramite.codigo);
  const detalle = page.getByRole('region', { name: 'Observación' });
  await expect(detalle).toContainText(MOTIVO);
  await expect(detalle).toContainText('Subsanada');
  await expect(detalle).toContainText(/Subsanación recibida el/);
  await expect(detalle.getByText('dni.pdf')).toBeVisible();
  const reemplazado = detalle.getByRole('listitem').filter({ hasText: 'solicitud-corregida.pdf' });
  await expect(reemplazado).toContainText(`Reemplaza a ${tramite.nombreArchivo}`);
  await expect(detalle.getByRole('listitem').filter({ hasText: 'dni.pdf' })).toContainText(
    'Agrega',
  );

  // D3: la versión anterior se descarga por la ruta de Derivación, con el contenido que se presentó.
  const anterior = page.waitForEvent('download');
  await page
    .getByRole('button', { name: `Descargar versión anterior ${tramite.nombreArchivo}` })
    .click();
  const versionAnterior = await anterior;
  expect((await readFile(await versionAnterior.path())).equals(tramite.contenido)).toBe(true);

  // D3: una versión de la subsanación se descarga por la ruta de Observaciones.
  const nueva = page.waitForEvent('download');
  await detalle.getByRole('button', { name: 'Descargar dni.pdf' }).click();
  const descargada = await nueva;
  expect((await readFile(await descargada.path())).equals(pdfValido(`dni ${sufijo}`))).toBe(true);
  expect(erroresArea, `Errores de consola del área:\n${erroresArea.join('\n')}`).toEqual([]);
});
