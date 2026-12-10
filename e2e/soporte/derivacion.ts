// Datos de las end-to-end de la 003 (T046): las áreas, su personal, un tipo de trámite cuya área
// destino es Secretaría Académica y el registro de expedientes. Se siembran en la preparación
// global (preparar.ts), antes de que algún test cargue el catálogo público (caché de 5 minutos).
import { expect, request, type Browser, type Page } from '@playwright/test';
import { ADMIN, OPERADOR } from './datos.js';
import {
  presentarTramiteVirtual,
  tipoIdPorNombre,
  type FueraDelCatalogo,
  type TramitePresentado,
} from './portal-api.js';
import { ingresarComo } from './sesion.js';
import { crearUsuarioConRol, literal, psql } from './sistema.js';

export const SECRETARIA = 'Secretaría Académica';
export const DIRECCION = 'Dirección General';
export const UNIDAD = 'Unidad Administrativa';
/** Área de prueba con personal, ajena a lo derivado a Secretaría (H2-E5). UNIDAD queda sin personal. */
export const AREA_CON_PERSONAL = 'Área E2E con personal';
/**
 * Historia 4 (T137): área sin personal que recibe lo que Mesa de Partes vuelve a derivar tras una
 * devolución. Propia de esa prueba, para no sumar derivaciones a las demás áreas de US1 a US3.
 */
export const AREA_PARA_DEVOLUCIONES = 'Oficina E2E de devoluciones';
export const TIPO_DE_SECRETARIA = 'Certificado de estudios E2E';

export const USUARIO_SECRETARIA = {
  usuario: 'derivacion.secretaria',
  nombre: 'Secretaría E2E',
  clave: 'frase larga de la secretaria e2e',
};
export const USUARIO_DIRECCION = {
  usuario: 'direccion.e2e',
  nombre: 'Dirección E2E',
  clave: 'frase larga de la direccion e2e',
};
/** Historia 2 (T094): personal de otra área (AREA_CON_PERSONAL), que no debe ver lo derivado a Secretaría. */
export const USUARIO_UNIDAD = {
  usuario: 'derivacion.unidad',
  nombre: 'Unidad Administrativa E2E',
  clave: 'frase larga de la unidad e2e',
};

function crearArea(nombre: string): void {
  psql(`
    INSERT INTO administracion.area (nombre) VALUES (${literal(nombre)})
    ON CONFLICT (nombre_normalizado) DO NOTHING;
  `);
}

/** El usuario nace en el área del administrador y se mueve a la suya antes de usarse. */
function crearPersonalDeArea(
  u: { usuario: string; nombre: string; clave: string },
  rol: string,
  area: string,
): void {
  crearUsuarioConRol(u.usuario, u.nombre, u.clave, ADMIN.usuario, rol);
  psql(`
    UPDATE administracion.asignacion
       SET area_id = (SELECT id FROM administracion.area WHERE nombre = ${literal(area)})
     WHERE usuario_id =
           (SELECT id FROM administracion.usuario WHERE nombre_usuario = ${literal(u.usuario)});
  `);
}

export function prepararDerivacion(): void {
  for (const area of [SECRETARIA, DIRECCION, UNIDAD, AREA_CON_PERSONAL, AREA_PARA_DEVOLUCIONES]) {
    crearArea(area);
  }
  crearPersonalDeArea(USUARIO_SECRETARIA, 'USUARIO_AREA', SECRETARIA);
  crearPersonalDeArea(USUARIO_DIRECCION, 'DIRECCION_GENERAL', DIRECCION);
  crearPersonalDeArea(USUARIO_UNIDAD, 'USUARIO_AREA', AREA_CON_PERSONAL);
  psql(`
    WITH t AS (
      INSERT INTO administracion.tipo_tramite (nombre) VALUES (${literal(TIPO_DE_SECRETARIA)})
      ON CONFLICT DO NOTHING RETURNING id
    )
    INSERT INTO administracion.condicion_tipo_tramite
      (tipo_tramite_id, numero_version, requisitos, costo, plazo_dias_habiles,
       area_destino_id, vigente_desde, registrada_por)
    SELECT t.id, 1, '["Solicitud firmada"]'::jsonb, 0, 5, a.id, now(), u.id
      FROM t, administracion.area a, administracion.usuario u
     WHERE a.nombre = ${literal(SECRETARIA)} AND u.nombre_usuario = ${literal(ADMIN.usuario)};
  `);
}

/** Presenta un trámite virtual: del tipo de Secretaría Académica, o fuera del catálogo. */
export async function registrarExpediente(
  baseURL: string | undefined,
  correo: string,
  fueraDelCatalogo?: FueraDelCatalogo,
): Promise<TramitePresentado> {
  const api = await request.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const tipo = fueraDelCatalogo ?? (await tipoIdPorNombre(api, TIPO_DE_SECRETARIA));
    return await presentarTramiteVirtual(api, tipo, correo);
  } finally {
    await api.dispose();
  }
}

// ------------------------------------------------------------------ Historia 3 (T115, T116)

/** Mesa de Partes deriva el ingreso a su área sugerida (Secretaría), en un contexto aparte. */
export async function derivarComoMesa(
  browser: Browser,
  baseURL: string | undefined,
  t: TramitePresentado,
  indicaciones = 'Emitir el certificado.',
): Promise<void> {
  const contexto = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const page = await contexto.newPage();
    await ingresarComo(page, OPERADOR.usuario, OPERADOR.clave);
    await page.goto(`/recepcion/expedientes/${t.id}`);
    await page.getByRole('button', { name: 'Derivar', exact: true }).click();
    const dialogo = page.getByRole('dialog', { name: `Derivar ${t.codigo}` });
    await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
    await dialogo.getByLabel('Indicaciones').fill(indicaciones);
    await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();
    await expect(page.getByRole('status')).toContainText(`se derivó a ${SECRETARIA}`);
  } finally {
    await contexto.close();
  }
}

/** Abre el detalle de la derivación del código desde la bandeja del área (todas las vistas). */
export async function abrirDerivacionDeLaBandeja(page: Page, codigo: string): Promise<void> {
  await page.goto(`/derivacion/bandeja?vista=TODAS&codigo=${encodeURIComponent(codigo)}`);
  await page.getByRole('link', { name: codigo }).click();
  await expect(
    page.getByRole('heading', { name: `Derivación del expediente ${codigo}` }),
  ).toBeVisible();
}

/** La sesión de `page` es de Secretaría: confirma la recepción y deriva a `destino`. */
export async function recibirYDerivar(
  page: Page,
  codigo: string,
  destino: string,
  indicaciones: string,
): Promise<void> {
  await abrirDerivacionDeLaBandeja(page, codigo);
  await page.getByRole('button', { name: 'Confirmar recepción' }).click();
  await expect(
    page.getByRole('region', { name: 'Derivación' }).getByText(/Recibida por/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Derivar', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: `Derivar ${codigo}` });
  await dialogo.getByLabel('Área de destino').selectOption({ label: destino });
  await dialogo.getByLabel('Finalidad').selectOption('ATENCION');
  await dialogo.getByLabel('Indicaciones').fill(indicaciones);
  await dialogo.getByRole('button', { name: 'Confirmar derivación' }).click();
  await expect(page.getByRole('status')).toContainText(`se derivó a ${destino}`);
}
