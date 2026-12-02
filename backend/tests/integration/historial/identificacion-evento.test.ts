// T072 — Identificación persistente (H2-E5, FR-013, FR-031): un evento conserva la etiqueta de
// la entidad y el rol y el área del actor del momento de la actuación, aunque después cambien el
// nombre del área, el rol del usuario o su estado.
import {
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
const CLAVE = 'una clave larga para identificar';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
});

afterAll(async () => {
  // Con `?.`: si beforeAll falló a medias, igual se cierra lo que llegó a abrirse.
  await entorno?.cerrar();
  await base?.cerrar();
});

test('el evento sigue mostrando el rol, el área y la etiqueta de ese momento', async () => {
  const usuarioId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'persona.cambiante',
    contrasena: CLAVE,
    rol: 'OPERADOR_MESA_PARTES',
  });
  expect((await iniciarSesion(entorno.app, 'persona.cambiante', CLAVE)).status).toBe(200);
  expect((await iniciarSesion(entorno.app, 'persona.cambiante', 'equivocada')).status).toBe(401);

  // Después cambian el nombre del área, el rol (nueva asignación) y el usuario se desactiva.
  await base.superusuario.query(
    `UPDATE administracion.area SET nombre = 'Área Renombrada'
      WHERE id = (SELECT area_id FROM administracion.asignacion WHERE usuario_id = $1)`,
    [usuarioId],
  );
  await base.superusuario.query(
    `UPDATE administracion.asignacion SET vigente_hasta = now() WHERE usuario_id = $1`,
    [usuarioId],
  );
  await base.superusuario.query(
    `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
     SELECT usuario_id, 'USUARIO_AREA', area_id, now() + interval '1 second'
       FROM administracion.asignacion WHERE usuario_id = $1`,
    [usuarioId],
  );
  await base.superusuario.query(
    `UPDATE administracion.usuario SET estado = 'DESACTIVADO', nombre_usuario = 'persona.renombrada'
      WHERE id = $1`,
    [usuarioId],
  );

  const { rows } = await base.superusuario.query<{
    accion: string;
    actor_nombre_usuario: string;
    actor_rol: string;
    actor_area_nombre: string;
    entidad_etiqueta: string | null;
  }>(
    `SELECT accion, actor_nombre_usuario, actor_rol, actor_area_nombre, entidad_etiqueta
       FROM historial.evento WHERE actor_id = $1 ORDER BY secuencia`,
    [usuarioId],
  );
  expect(rows).toEqual([
    {
      accion: 'INICIO_SESION_EXITOSO',
      actor_nombre_usuario: 'persona.cambiante',
      actor_rol: 'OPERADOR_MESA_PARTES',
      actor_area_nombre: 'Área de Pruebas',
      entidad_etiqueta: null,
    },
    {
      accion: 'INICIO_SESION_FALLIDO',
      actor_nombre_usuario: 'persona.cambiante',
      actor_rol: 'OPERADOR_MESA_PARTES',
      actor_area_nombre: 'Área de Pruebas',
      entidad_etiqueta: 'persona.cambiante',
    },
  ]);
});
