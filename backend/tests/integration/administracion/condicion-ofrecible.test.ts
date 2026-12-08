// T018 — catalogo.condicionOfrecible(tipoId): la condición vigente con el nombre del tipo solo si
// el tipo y su área están activos; sin caché; con FOR SHARE (contracts/api-publica-modulos.md).
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { crearTipoDePrueba } from '../soporte/catalogo.js';

let base: BaseDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  sistema = await iniciarAplicacionDePruebas(base);
});
afterAll(async () => {
  await sistema.cerrar();
  await base.cerrar();
});

const catalogo = () => sistema.modulos.administracion.catalogo;
const enTransaccion = <T>(fn: () => Promise<T>) => sistema.modulos.uow.ejecutar(fn);

test('devuelve la condición vigente y el nombre del tipo cuando es ofrecible', async () => {
  const tipo = await crearTipoDePrueba(base, { costo: '15.00' });
  const c = await enTransaccion(() => catalogo().condicionOfrecible(tipo.tipoId));
  expect(c).toMatchObject({
    id: tipo.condicionId,
    tipoTramiteId: tipo.tipoId,
    nombreTipo: tipo.nombre,
    numeroVersion: 1,
    costo: '15.00',
    areaDestinoId: tipo.areaId,
  });
});

test('null si el tipo está desactivado, si su área está desactivada o si el id no existe', async () => {
  const inactivo = await crearTipoDePrueba(base);
  await base.superusuario.query(
    "UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1",
    [inactivo.tipoId],
  );
  const conAreaInactiva = await crearTipoDePrueba(base);
  await base.superusuario.query(
    "UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1",
    [conAreaInactiva.areaId],
  );
  expect(await enTransaccion(() => catalogo().condicionOfrecible(inactivo.tipoId))).toBeNull();
  expect(
    await enTransaccion(() => catalogo().condicionOfrecible(conAreaInactiva.tipoId)),
  ).toBeNull();
  expect(await catalogo().condicionOfrecible('no-es-un-uuid')).toBeNull();
  expect(await catalogo().condicionOfrecible('0193a5c2-0000-7000-8000-00000000abcd')).toBeNull();
});

test('no usa la caché: un cambio hecho por fuera se ve al instante', async () => {
  const tipo = await crearTipoDePrueba(base);
  expect(await catalogo().condicionOfrecible(tipo.tipoId)).not.toBeNull();
  await base.superusuario.query(
    "UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1",
    [tipo.tipoId],
  );
  expect(await catalogo().condicionOfrecible(tipo.tipoId)).toBeNull();
});

test('bloquea con FOR SHARE: la desactivación concurrente espera a que termine la transacción', async () => {
  const tipo = await crearTipoDePrueba(base);
  let liberar!: () => void;
  const esperando = new Promise<void>((r) => (liberar = r));
  let leyo!: () => void;
  const yaLeyo = new Promise<void>((r) => (leyo = r));

  const registro = enTransaccion(async () => {
    await catalogo().condicionOfrecible(tipo.tipoId);
    leyo();
    await esperando;
  });
  await yaLeyo;

  const otro = await base.superusuario.connect();
  try {
    await otro.query('BEGIN');
    await otro.query("SET LOCAL lock_timeout = '300ms'");
    await expect(
      otro.query("UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1", [
        tipo.tipoId,
      ]),
    ).rejects.toMatchObject({ code: '55P03' });
    await otro.query('ROLLBACK');
  } finally {
    otro.release();
  }

  liberar();
  await registro;
  await base.superusuario.query(
    "UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1",
    [tipo.tipoId],
  );
});
