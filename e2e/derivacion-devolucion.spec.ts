// T137 — Historia 4 de la 003 (QS-15 a QS-19, QS-22): Secretaría devuelve sin confirmar y con
// motivo; Mesa de Partes ve la devolución en su bandeja, la confirma, descarga los documentos y
// vuelve a derivar con el área del tipo otra vez sugerida; no puede devolver, y tras derivar los
// documentos dejan de estar disponibles para ella.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { borrarCorreos } from './soporte/correo.js';
import { OPERADOR } from './soporte/datos.js';
import {
  abrirDerivacionDeLaBandeja,
  AREA_PARA_DEVOLUCIONES,
  derivarComoMesa,
  registrarExpediente,
  SECRETARIA,
  USUARIO_SECRETARIA,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const MOTIVO = 'Este trámite no corresponde a Secretaría.';

test('Secretaría devuelve con motivo y Mesa de Partes recibe, descarga y vuelve a derivar (QS-15 a QS-19, QS-22)', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const tramite = await registrarExpediente(baseURL, `devolucion.${sufijo}@correo.pe`);
  await derivarComoMesa(browser, baseURL, tramite);

  // Secretaría la devuelve sin confirmar la recepción; el motivo es obligatorio (QS-16).
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await abrirDerivacionDeLaBandeja(page, tramite.codigo);
  await page.getByRole('button', { name: 'Devolver', exact: true }).click();
  const dialogoDevolver = page.getByRole('dialog', { name: `Devolver ${tramite.codigo}` });
  await dialogoDevolver.getByLabel('Motivo').fill('   ');
  await dialogoDevolver.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(dialogoDevolver.getByText(/escriba el motivo/i)).toBeVisible();
  await dialogoDevolver.getByLabel('Motivo').fill(MOTIVO);
  await dialogoDevolver.getByRole('button', { name: 'Confirmar devolución' }).click();
  await expect(page.getByRole('status')).toContainText('se devolvió a');

  // Su derivación queda devuelta y pierde el acceso: solo queda el registro de su actuación.
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText('Devuelta', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/su área ya no tiene este expediente/i)).toBeVisible();
  await expect(page.getByText(tramite.correo)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Devolver', exact: true })).toHaveCount(0);
  const datos = await page.request.get(`/api/v1/derivacion/expedientes/${tramite.id}`);
  expect(datos.status()).toBe(403);
  expect(((await datos.json()) as { codigo: string }).codigo).toBe('SIN_DERIVACION_VIGENTE');

  // Mesa de Partes ve la devolución en su bandeja, con la etiqueta y el motivo (QS-18).
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const mesa = await contexto.newPage();
    await ingresarComo(mesa, OPERADOR.usuario, OPERADOR.clave);
    await mesa.goto(`/derivacion/bandeja?codigo=${encodeURIComponent(tramite.codigo)}`);
    const fila = mesa
      .getByRole('row')
      .filter({ has: mesa.getByRole('link', { name: tramite.codigo }) });
    await expect(fila).toContainText('Devolución');
    await expect(fila).toContainText('Pendiente de recepción');
    await fila.getByRole('link', { name: tramite.codigo }).click();
    await expect(mesa.getByText(MOTIVO).first()).toBeVisible();

    // QS-19: Mesa de Partes no devuelve; el servidor lo rechaza aunque se fuerce.
    await expect(mesa.getByRole('button', { name: 'Devolver', exact: true })).toHaveCount(0);
    const id = new URL(mesa.url()).pathname.split('/').pop()!;
    const forzada = await mesa.request.post(`/api/v1/derivacion/derivaciones/${id}/devolucion`, {
      headers: {
        'X-Requested-With': 'mesa-partes',
        Origin: new URL(baseURL!).origin,
        'Idempotency-Key': randomUUID(),
      },
      data: { motivo: 'Intento.' },
    });
    expect(forzada.status()).toBe(409);
    expect(((await forzada.json()) as { codigo: string }).codigo).toBe('MESA_PARTES_NO_DEVUELVE');

    // Confirma la recepción y descarga el documento original (devolución vigente).
    await mesa.getByRole('button', { name: 'Confirmar recepción' }).click();
    await expect(mesa.getByText(new RegExp(`Recibida por ${OPERADOR.usuario}`))).toBeVisible();
    const descarga = mesa.waitForEvent('download');
    await mesa.getByRole('button', { name: `Descargar ${tramite.nombreArchivo}` }).click();
    expect((await readFile(await (await descarga).path())).equals(tramite.contenido)).toBe(true);

    // Vuelve a derivar: el área del tipo de trámite vuelve a sugerirse (H4-E3).
    await mesa.getByRole('button', { name: 'Derivar', exact: true }).click();
    const dialogo = mesa.getByRole('dialog', { name: `Derivar ${tramite.codigo}` });
    await expect(dialogo.getByLabel('Área de destino').locator('option:checked')).toHaveText(
      SECRETARIA,
    );
    await dialogo.getByLabel('Área de destino').selectOption({ label: AREA_PARA_DEVOLUCIONES });
    await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
    await dialogo.getByLabel('Indicaciones').fill('Esta vez, a otra oficina.');
    await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();
    await expect(mesa.getByRole('status')).toContainText(`se derivó a ${AREA_PARA_DEVOLUCIONES}`);

    // La devolución queda derivada; los documentos dejan de estar disponibles (QS-22) y el
    // recorrido lo muestra completo.
    await expect(
      mesa.getByRole('region', { name: 'Derivación' }).getByText('Derivada', { exact: true }),
    ).toBeVisible();
    const sinDocumentos = await mesa.request.get(`/api/v1/derivacion/expedientes/${tramite.id}`);
    expect(sinDocumentos.status()).toBe(403);
    await mesa.goto(`/recepcion/expedientes/${tramite.id}`);
    await expect(mesa.getByText(tramite.correo)).toBeVisible();
    await expect(
      mesa.getByRole('button', { name: `Descargar ${tramite.nombreArchivo}` }),
    ).toHaveCount(0);
    const recorrido = await mesa.request.get(
      `/api/v1/derivacion/expedientes/${tramite.id}/recorrido`,
    );
    const cuerpo = (await recorrido.json()) as {
      completo: boolean;
      derivaciones: Array<{ esDevolucion: boolean; estado: string }>;
    };
    expect(cuerpo.completo).toBe(true);
    expect(cuerpo.derivaciones.map((d) => [d.esDevolucion, d.estado])).toEqual([
      [false, 'DEVUELTA'],
      [true, 'DERIVADA'],
      [false, 'PENDIENTE_RECEPCION'],
    ]);
  } finally {
    await contexto.close();
  }
});
