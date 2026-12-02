// T090 — Gestión de usuarios de punta a punta (quickstart, escenarios 5, 6 y 8; H3-E1, H3-E3,
// H3-E4, H3-E6): el administrador crea un operador; el operador ingresa en otro navegador y no
// puede abrir la gestión de usuarios (403 registrado); el administrador le cambia el área, que
// rige de inmediato; lo desactiva y la sesión abierta del operador deja de servir.
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { ADMIN } from './soporte/datos.js';
import { crearAdministrador, literal, psql } from './soporte/sistema.js';

const ADMINISTRADOR = {
  usuario: 'admin.usuarios',
  nombre: 'Administración de Usuarios',
  clave: 'clave larga del administrador de usuarios',
};
const OPERADOR = {
  usuario: 'operador.e2e',
  nombre: 'Operador de Prueba',
  inicial: 'frase inicial del operador de prueba',
  propia: 'mi frase propia para atender al publico',
};
const AREA_NUEVA = 'Mesa de Partes E2E';
const MENSAJE_GENERICO = 'Usuario o contraseña incorrectos.';

let contextoAdmin: BrowserContext;
let contextoOperador: BrowserContext;
let admin: Page;
let operador: Page;

async function nuevoContexto(browser: Browser, baseURL: string | undefined, info: TestInfo) {
  // Contextos propios (administrador y operador a la vez): se graban con su propio video, como
  // evidencia; las opciones de la configuración solo valen para el contexto del fixture.
  return browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    recordVideo: { dir: info.outputPath('videos') },
  });
}

/** Captura de ambos navegadores al final de cada prueba, adjunta al informe. */
async function capturar(info: TestInfo) {
  for (const [nombre, pagina] of [
    ['administrador', admin],
    ['operador', operador],
  ] as const) {
    if (pagina && !pagina.isClosed()) {
      await info.attach(`captura-${nombre}`, {
        body: await pagina.screenshot({ fullPage: true }),
        contentType: 'image/png',
      });
    }
  }
}

async function ingresar(page: Page, usuario: string, clave: string) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

const contar = (sql: string) => Number(psql(sql));

test.describe.serial('gestión de usuarios', () => {
  test.beforeAll(async ({ browser, baseURL }, info) => {
    crearAdministrador(
      ADMINISTRADOR.usuario,
      ADMINISTRADOR.nombre,
      ADMINISTRADOR.clave,
      ADMIN.usuario,
    );
    contextoAdmin = await nuevoContexto(browser, baseURL, info);
    contextoOperador = await nuevoContexto(browser, baseURL, info);
    admin = await contextoAdmin.newPage();
    operador = await contextoOperador.newPage();
  });

  test.afterEach(async ({}, info) => {
    await capturar(info);
  });

  test.afterAll(async () => {
    await contextoAdmin?.close();
    await contextoOperador?.close();
  });

  test('el administrador crea un usuario con su rol y su área (H3-E1)', async ({ baseURL }) => {
    await ingresar(admin, ADMINISTRADOR.usuario, ADMINISTRADOR.clave);
    await expect(admin).toHaveURL(/\/$/);
    // El área de destino del cambio se registra por la API, como lo haría el administrador: un
    // INSERT directo en la base no borraría la caché de áreas activas (Redis, ADR-006).
    const origen = new URL(baseURL!).origin;
    const area = await admin.request.post('/api/v1/areas', {
      data: { nombre: AREA_NUEVA },
      headers: { 'X-Requested-With': 'mesa-partes', Origin: origen },
    });
    expect(area.status()).toBe(201);
    await admin.getByRole('link', { name: 'Gestionar usuarios' }).click();
    await expect(admin.getByRole('table', { name: 'Usuarios' })).toBeVisible();
    await admin.getByRole('link', { name: 'Nuevo usuario' }).click();

    await admin.getByLabel('Nombre de usuario').fill(OPERADOR.usuario);
    await admin.getByLabel('Nombre completo').fill(OPERADOR.nombre);
    await admin.getByLabel('Rol').selectOption({ label: 'Operador de Mesa de Partes' });
    await admin.getByLabel('Área').selectOption({ label: ADMIN.area });
    await admin.getByLabel('Contraseña inicial', { exact: true }).fill(OPERADOR.inicial);
    await admin.getByLabel('Repita la contraseña inicial').fill(OPERADOR.inicial);
    await admin.getByRole('button', { name: 'Crear usuario' }).click();

    await expect(admin.getByRole('heading', { name: `Usuario ${OPERADOR.usuario}` })).toBeVisible();
    await expect(admin.getByText('Debe cambiar su contraseña en el próximo ingreso')).toBeVisible();
    expect(
      contar(`SELECT count(*) FROM historial.evento
               WHERE accion = 'USUARIO_CREADO' AND entidad_etiqueta = ${literal(OPERADOR.usuario)}
                 AND actor_nombre_usuario = ${literal(ADMINISTRADOR.usuario)}`),
    ).toBe(1);
  });

  test('el operador ingresa, cambia su contraseña y no puede gestionar usuarios (H3-E6)', async () => {
    await ingresar(operador, OPERADOR.usuario, OPERADOR.inicial);
    await expect(operador).toHaveURL(/\/cambiar-contrasena$/);
    await operador.getByLabel('Contraseña actual').fill(OPERADOR.inicial);
    await operador.getByLabel('Contraseña nueva', { exact: true }).fill(OPERADOR.propia);
    await operador.getByLabel('Repita la contraseña nueva').fill(OPERADOR.propia);
    await operador.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(operador).toHaveURL(/\/$/);
    await expect(operador.getByText('Operador de Mesa de Partes')).toBeVisible();
    await expect(operador.getByRole('link', { name: 'Gestionar usuarios' })).toHaveCount(0);

    // Aunque escriba la dirección, el servidor lo niega y lo registra (FR-015).
    await operador.goto('/administracion/usuarios');
    await expect(operador.getByRole('alert')).toHaveText('Su rol no permite usar esta función.');
    await expect(operador.getByRole('table')).toHaveCount(0);
    await expect
      .poll(() =>
        contar(`SELECT count(*) FROM historial.evento
                 WHERE accion = 'ACCESO_DENEGADO' AND actor_nombre_usuario = ${literal(OPERADOR.usuario)}
                   AND actor_rol = 'OPERADOR_MESA_PARTES'`),
      )
      .toBeGreaterThanOrEqual(1);
  });

  test('el cambio de área rige de inmediato y queda en el historial de asignaciones (H3-E3)', async () => {
    await admin.getByLabel('Área').selectOption({ label: AREA_NUEVA });
    await admin.getByRole('button', { name: 'Cambiar asignación' }).click();
    await expect(admin.getByRole('status')).toHaveText('La nueva asignación rige desde ahora.');

    await admin.getByRole('link', { name: 'Ver historial de asignaciones' }).click();
    const filas = admin.getByRole('table', { name: 'Historial de asignaciones' }).getByRole('row');
    await expect(filas).toHaveCount(3);
    await expect(filas.nth(1)).toContainText(AREA_NUEVA);
    await expect(filas.nth(1)).toContainText('Vigente');
    await expect(filas.nth(2)).toContainText(ADMIN.area);
    await expect(filas.nth(2)).toContainText(ADMINISTRADOR.usuario);

    // La sesión abierta del operador ya trabaja con su área nueva.
    await operador.goto('/');
    await expect(operador.getByText(AREA_NUEVA)).toBeVisible();
    await admin.getByRole('link', { name: '← Volver a la ficha' }).click();
  });

  test('desactivarlo con la sesión abierta lo saca en su siguiente acción (H3-E4, FR-008)', async () => {
    await admin.getByRole('button', { name: 'Desactivar usuario' }).click();
    await admin.getByRole('alertdialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(admin.getByRole('button', { name: 'Activar usuario' })).toBeVisible();

    // La siguiente petición del operador ya no tiene sesión: vuelve al inicio de sesión.
    await operador.reload();
    await expect(operador).toHaveURL(/\/iniciar-sesion$/);
    await ingresar(operador, OPERADOR.usuario, OPERADOR.propia);
    await expect(operador.getByRole('alert')).toHaveText(MENSAJE_GENERICO);

    expect(
      contar(`SELECT count(*) FROM administracion.sesion s
                JOIN administracion.usuario u ON u.id = s.usuario_id
               WHERE u.nombre_usuario = ${literal(OPERADOR.usuario)} AND s.cerrada_en IS NULL`),
    ).toBe(0);
    expect(
      contar(`SELECT count(*) FROM historial.evento
               WHERE entidad_etiqueta = ${literal(OPERADOR.usuario)}
                 AND accion IN ('USUARIO_CREADO', 'ASIGNACION_CAMBIADA', 'USUARIO_DESACTIVADO')`),
    ).toBe(3);
  });
});
