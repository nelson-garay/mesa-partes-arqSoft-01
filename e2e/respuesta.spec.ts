// T019 — Historia 1 de la 005 (quickstart «Fase 1»): Secretaría responde con texto y un PDF, el
// administrado recibe un aviso por correo SIN el contenido de la respuesta, la respuesta queda
// visible con su aviso, y un área sin competencia sobre el expediente es rechazada por el servidor.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { comoArchivo, pdfValido } from './soporte/archivos.js';
import { borrarCorreos, leerAvisoDeRespuesta } from './soporte/correo.js';
import {
  abrirDerivacionDeLaBandeja,
  derivarComoMesa,
  registrarExpediente,
  SECRETARIA,
  USUARIO_SECRETARIA,
  USUARIO_UNIDAD,
} from './soporte/derivacion.js';
import { ingresarComo } from './soporte/sesion.js';

const sufijo = Date.now().toString(36);
const TEXTO = 'Su certificado de estudios está listo para recoger.';

test('el área responde con un PDF, se avisa al administrado y otra área es rechazada (QS Fase 1)', async ({
  page,
  browser,
  baseURL,
}) => {
  await borrarCorreos();
  const correo = `respuesta.${sufijo}@correo.pe`;
  const tramite = await registrarExpediente(baseURL, correo);
  await derivarComoMesa(browser, baseURL, tramite);

  // Secretaría confirma la recepción y responde con texto y un adjunto.
  await ingresarComo(page, USUARIO_SECRETARIA.usuario, USUARIO_SECRETARIA.clave);
  await abrirDerivacionDeLaBandeja(page, tramite.codigo);
  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Responder', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: `Responder ${tramite.codigo}` });
  await expect(dialogo.getByText(/se avisará por correo/i)).toBeVisible();
  await dialogo.getByLabel('Texto de la respuesta').fill(TEXTO);
  await dialogo
    .getByLabel(/Adjuntos/)
    .setInputFiles(comoArchivo('certificado.pdf', pdfValido('respuesta')));
  await dialogo.getByRole('button', { name: 'Confirmar respuesta' }).click();
  await expect(page.getByRole('status')).toContainText('Se registró la respuesta');

  // La respuesta queda visible con su adjunto y el estado del aviso.
  const respuestas = page.getByRole('region', { name: 'Respuestas' });
  await expect(respuestas.getByText(TEXTO)).toBeVisible();
  // El área y el responsable llegan como cadenas (antes la línea salía «· ·»).
  await expect(respuestas).toContainText(`${SECRETARIA} · ${USUARIO_SECRETARIA.usuario}`);
  await expect(respuestas.getByRole('button', { name: 'Descargar certificado.pdf' })).toBeVisible();
  await expect(respuestas.getByText(/Aviso al administrado:/)).toBeVisible();

  // El administrado recibe el aviso por correo, sin el contenido de la respuesta.
  const aviso = await leerAvisoDeRespuesta(correo);
  expect(aviso.texto).toContain(tramite.codigo);
  expect(aviso.texto).not.toContain(TEXTO);

  // Un área sin competencia sobre el expediente es rechazada aunque se fuerce la petición.
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const otra = await contexto.newPage();
    await ingresarComo(otra, USUARIO_UNIDAD.usuario, USUARIO_UNIDAD.clave);
    const forzada = await otra.request.post(
      `/api/v1/respuestas/expedientes/${tramite.id}/respuestas`,
      {
        headers: {
          'X-Requested-With': 'mesa-partes',
          Origin: new URL(baseURL!).origin,
          'Idempotency-Key': randomUUID(),
        },
        data: { texto: 'Intento sin competencia.' },
      },
    );
    expect(forzada.status()).toBe(403);
  } finally {
    await contexto.close();
  }
});
