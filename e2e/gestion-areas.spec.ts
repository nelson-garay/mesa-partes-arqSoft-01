// T136 — Gestión de áreas de punta a punta (H4-E1 a H4-E4; quickstart, escenarios 4 y 9): crear
// un área; rechazar otra con el mismo nombre en minúsculas y con espacios; asignarla a un
// usuario; intentar desactivarla y ver cuántos la usan (sin nombres); seguir el enlace al listado
// filtrado para ver quién es; reasignarlo y desactivarla; comprobar que ya no se ofrece.
import { expect, test, type Page } from '@playwright/test';
import { ADMIN } from './soporte/datos.js';
import { crearAdministrador, literal, psql } from './soporte/sistema.js';

const ADMINISTRADOR = {
  usuario: 'admin.areas',
  nombre: 'Administración de Áreas',
  clave: 'clave larga del administrador de areas',
};
const AREA = 'Secretaría Académica E2E';
const USUARIO = 'secretaria.e2e';

async function ingresar(page: Page) {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Usuario').fill(ADMINISTRADOR.usuario);
  await page.getByLabel('Contraseña').fill(ADMINISTRADOR.clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function abrirArea(page: Page) {
  await page.goto('/administracion/areas');
  await page.getByRole('link', { name: AREA }).click();
  await expect(page.getByRole('heading', { name: `Área ${AREA}` })).toBeVisible();
}

async function desactivar(page: Page) {
  await page.getByRole('button', { name: 'Desactivar área' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar' }).click();
}

const contar = (sql: string) => Number(psql(sql));

test.describe.serial('gestión de áreas', () => {
  test.beforeAll(() => {
    crearAdministrador(
      ADMINISTRADOR.usuario,
      ADMINISTRADOR.nombre,
      ADMINISTRADOR.clave,
      ADMIN.usuario,
    );
  });

  test('registra un área y rechaza otra con el mismo nombre (H4-E1, H4-E2)', async ({ page }) => {
    await ingresar(page);
    await page.getByRole('link', { name: 'Gestionar áreas' }).click();
    await expect(page.getByRole('table', { name: 'Áreas' })).toBeVisible();

    await page.getByRole('link', { name: 'Nueva área' }).click();
    await page.getByLabel('Nombre del área').fill(AREA);
    await page.getByRole('button', { name: 'Registrar área' }).click();
    await expect(page.getByRole('heading', { name: `Área ${AREA}` })).toBeVisible();

    await page.goto('/administracion/areas/nueva');
    await page.getByLabel('Nombre del área').fill(`  ${AREA.toLowerCase()}  `);
    await page.getByRole('button', { name: 'Registrar área' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ya existe un área con ese nombre.');
    expect(
      contar(`SELECT count(*) FROM historial.evento
               WHERE accion = 'AREA_CREADA' AND entidad_etiqueta = ${literal(AREA)}`),
    ).toBe(1);
  });

  test('en uso no se desactiva: dice cuántos la usan y enlaza al listado filtrado (H4-E4)', async ({
    page,
  }) => {
    await ingresar(page);
    // Asignarla a un usuario nuevo.
    await page.goto('/administracion/usuarios/nuevo');
    await page.getByLabel('Nombre de usuario').fill(USUARIO);
    await page.getByLabel('Nombre completo').fill('Secretaria de Prueba');
    await page.getByLabel('Rol').selectOption({ label: 'Usuario de área' });
    await page.getByLabel('Área').selectOption({ label: AREA });
    await page
      .getByLabel('Contraseña inicial', { exact: true })
      .fill('frase inicial de la secretaria');
    await page.getByLabel('Repita la contraseña inicial').fill('frase inicial de la secretaria');
    await page.getByRole('button', { name: 'Crear usuario' }).click();
    await expect(page.getByRole('heading', { name: `Usuario ${USUARIO}` })).toBeVisible();

    await abrirArea(page);
    await desactivar(page);
    const aviso = page.getByRole('alert');
    await expect(aviso).toContainText('No se puede desactivar el área porque está en uso');
    await expect(aviso).toContainText('1 usuario activo');
    await expect(aviso).toContainText('0 tipos de trámite activos');
    // Sin nombres (FR-020).
    await expect(aviso).not.toContainText(USUARIO);
    await expect(aviso).not.toContainText('Secretaria de Prueba');

    // El enlace lleva al listado de usuarios filtrado por el área: allí se ve quién es.
    await aviso.getByRole('link', { name: 'Ver los usuarios activos de esta área' }).click();
    const filas = page.getByRole('table', { name: 'Usuarios' }).getByRole('row');
    await expect(filas).toHaveCount(2);
    await expect(filas.nth(1)).toContainText(USUARIO);
    await expect(page.getByLabel('Área')).toHaveValue(/.+/);
  });

  test('reasignado el usuario, el área se desactiva y ya no se ofrece (H4-E3)', async ({
    page,
  }) => {
    await ingresar(page);
    await page.goto('/administracion/usuarios');
    await page.getByRole('link', { name: USUARIO }).click();
    // Espera a que el usuario esté cargado: al llegar, el formulario restablece el select a su área
    // actual y pisaría la selección. La <dd> con el área actual solo existe tras esa carga (las
    // <option> tienen rol option, no definition).
    const areaActual = page.getByRole('definition').filter({ hasText: AREA });
    await expect(areaActual).toHaveCount(1);
    await expect(areaActual).toBeVisible();
    await page.getByLabel('Área').selectOption({ label: ADMIN.area });
    await page.getByRole('button', { name: 'Cambiar asignación' }).click();
    await expect(page.getByRole('status')).toHaveText('La nueva asignación rige desde ahora.');

    await abrirArea(page);
    await desactivar(page);
    await expect(page.getByRole('status')).toHaveText('Área desactivada.');
    await expect(page.getByRole('button', { name: 'Activar área' })).toBeVisible();

    // Ya no se ofrece para asignar usuarios.
    await page.goto('/administracion/usuarios/nuevo');
    await expect(page.getByRole('option', { name: ADMIN.area })).toHaveCount(1);
    await expect(page.getByRole('option', { name: AREA })).toHaveCount(0);

    // Sigue en el historial: el evento y la asignación pasada la identifican.
    expect(
      contar(`SELECT count(*) FROM historial.evento
               WHERE accion = 'AREA_DESACTIVADA' AND entidad_etiqueta = ${literal(AREA)}`),
    ).toBe(1);
    await page.goto('/administracion/usuarios');
    await page.getByRole('link', { name: USUARIO }).click();
    await page.getByRole('link', { name: 'Ver historial de asignaciones' }).click();
    await expect(
      page.getByRole('table', { name: 'Historial de asignaciones' }).getByRole('row').nth(2),
    ).toContainText(AREA);
  });
});
