// T020 — Migraciones: unicidad normalizada, exclusión temporal, CHECK del catálogo, uuid v7,
// valores por defecto y ningún DELETE ni TRUNCATE para el rol de la aplicación (FR-031).
// Las restricciones se comprueban con el rol `app_mesa_partes`, el mismo de la API.
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from './soporte/base-de-datos.js';

const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsZGVwcnVlYmE$aGFzaGRlcHJ1ZWJh';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let base: BaseDePruebas;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});

afterAll(async () => {
  await base.cerrar();
});

const q = (sql: string, params: unknown[] = []) => base.app.query(sql, params);

async function crearArea(nombre: string): Promise<string> {
  const { rows } = await q('INSERT INTO administracion.area (nombre) VALUES ($1) RETURNING id', [
    nombre,
  ]);
  return rows[0].id as string;
}

async function crearUsuario(nombreUsuario: string): Promise<string> {
  const { rows } = await q(
    `INSERT INTO administracion.usuario (nombre_usuario, nombre_completo, hash_contrasena)
     VALUES ($1, 'Persona de Prueba', $2) RETURNING id`,
    [nombreUsuario, HASH],
  );
  return rows[0].id as string;
}

async function crearTipo(nombre: string): Promise<string> {
  const { rows } = await q(
    'INSERT INTO administracion.tipo_tramite (nombre) VALUES ($1) RETURNING id',
    [nombre],
  );
  return rows[0].id as string;
}

describe('área', () => {
  test('id uuid v7, estado ACTIVA, versión 1 y fechas del servidor por defecto', async () => {
    await crearArea('Secretaría Académica');
    const { rows } = await q(
      "SELECT * FROM administracion.area WHERE nombre = 'Secretaría Académica'",
    );
    expect(rows[0].id).toMatch(UUID_V7);
    expect(rows[0].estado).toBe('ACTIVA');
    expect(rows[0].version).toBe(1);
    expect(rows[0].creada_en).toBeInstanceOf(Date);
    expect(rows[0].actualizada_en).toBeInstanceOf(Date);
  });

  test('el nombre es único sin distinguir mayúsculas ni tildes (area.nombre_normalizado)', async () => {
    await crearArea('Mesa de Partes');
    expect(await codigoDeError(() => crearArea('MESA DE PÁRTES'))).toBe('23505');
  });

  test('el nombre no admite espacios al inicio o al final, ni menos de 3 caracteres', async () => {
    expect(await codigoDeError(() => crearArea(' Dirección General'))).toBe('23514');
    expect(await codigoDeError(() => crearArea('TI'))).toBe('23514');
  });
});

describe('usuario y asignación', () => {
  test('el nombre de usuario es único sin distinguir mayúsculas', async () => {
    await crearUsuario('Admin.TI');
    expect(await codigoDeError(() => crearUsuario('admin.ti'))).toBe('23505');
  });

  test('el nombre de usuario solo admite letras, números, punto, guion y guion bajo', async () => {
    expect(await codigoDeError(() => crearUsuario('con espacio'))).toBe('23514');
    expect(await codigoDeError(() => crearUsuario('ab'))).toBe('23514');
  });

  test('la contraseña solo se guarda como hash Argon2id', async () => {
    expect(
      await codigoDeError(() =>
        q(
          `INSERT INTO administracion.usuario (nombre_usuario, nombre_completo, hash_contrasena)
           VALUES ('texto.plano', 'Persona', 'mi contraseña legible')`,
        ),
      ),
    ).toBe('23514');
  });

  test('un usuario no puede tener dos asignaciones que se superpongan en el tiempo', async () => {
    const usuario = await crearUsuario('operador.uno');
    const area = await crearArea('Área de Asignaciones');
    await q(
      `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde, vigente_hasta)
       VALUES ($1, 'OPERADOR_MESA_PARTES', $2, '2026-01-01', '2026-06-01')`,
      [usuario, area],
    );
    await q(
      `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
       VALUES ($1, 'USUARIO_AREA', $2, '2026-06-01')`,
      [usuario, area],
    );
    expect(
      await codigoDeError(() =>
        q(
          `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
           VALUES ($1, 'DIRECCION_GENERAL', $2, '2026-07-01')`,
          [usuario, area],
        ),
      ),
    ).toBe('23P01');
  });

  test('el rol debe ser uno de los cuatro definidos (FR-011)', async () => {
    const usuario = await crearUsuario('rol.invalido');
    const area = await crearArea('Área de Roles');
    expect(
      await codigoDeError(() =>
        q(
          `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
           VALUES ($1, 'SUPERUSUARIO', $2, now())`,
          [usuario, area],
        ),
      ),
    ).toBe('23514');
  });
});

describe('catálogo de tipos de trámite', () => {
  let area: string;
  let admin: string;

  beforeAll(async () => {
    area = await crearArea('Área del Catálogo');
    admin = await crearUsuario('admin.catalogo');
  });

  const condicion = (tipo: string, valores: Partial<Record<string, unknown>> = {}) => {
    const v = {
      numero: 1,
      requisitos: '[]',
      costo: '0',
      plazo: 5,
      desde: '2026-01-01',
      hasta: null,
      ...valores,
    };
    return q(
      `INSERT INTO administracion.condicion_tipo_tramite
         (tipo_tramite_id, numero_version, requisitos, costo, plazo_dias_habiles, area_destino_id,
          vigente_desde, vigente_hasta, registrada_por)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9)`,
      [tipo, v.numero, v.requisitos, v.costo, v.plazo, area, v.desde, v.hasta, admin],
    );
  };

  test('el nombre del tipo es único sin distinguir mayúsculas ni tildes (tipo_tramite.nombre_normalizado)', async () => {
    await crearTipo('Constancia de Estudios');
    expect(await codigoDeError(() => crearTipo('constancia de ESTUDIOS'))).toBe('23505');
  });

  test('costo ≥ 0 y plazo > 0 (CHECK)', async () => {
    const tipo = await crearTipo('Certificado de Notas');
    expect(await codigoDeError(() => condicion(tipo, { costo: '-1' }))).toBe('23514');
    expect(await codigoDeError(() => condicion(tipo, { plazo: 0 }))).toBe('23514');
    await condicion(tipo, { costo: '0', plazo: 1 });
  });

  test('cada requisito es un texto de 1 a 500 caracteres', async () => {
    const tipo = await crearTipo('Traslado Externo');
    expect(await codigoDeError(() => condicion(tipo, { requisitos: '[""]' }))).toBe('23514');
    expect(await codigoDeError(() => condicion(tipo, { requisitos: '[1]' }))).toBe('23514');
    expect(
      await codigoDeError(() => condicion(tipo, { requisitos: JSON.stringify(['x'.repeat(501)]) })),
    ).toBe('23514');
    await condicion(tipo, { requisitos: JSON.stringify(['DNI', 'x'.repeat(500)]) });
  });

  test('el número de versión es único por tipo y las vigencias no se superponen', async () => {
    const tipo = await crearTipo('Duplicado de Carné');
    await condicion(tipo, { numero: 1, desde: '2026-01-01', hasta: '2026-03-01' });
    expect(await codigoDeError(() => condicion(tipo, { numero: 1, desde: '2026-03-01' }))).toBe(
      '23505',
    );
    expect(await codigoDeError(() => condicion(tipo, { numero: 2, desde: '2026-02-01' }))).toBe(
      '23P01',
    );
    await condicion(tipo, { numero: 2, desde: '2026-03-01' });
  });

  test('los ids del catálogo son uuid v7', async () => {
    const tipo = await crearTipo('Constancia de Egreso');
    expect(tipo).toMatch(UUID_V7);
    await condicion(tipo);
    const { rows } = await q(
      'SELECT id FROM administracion.condicion_tipo_tramite WHERE tipo_tramite_id = $1',
      [tipo],
    );
    expect(rows[0].id).toMatch(UUID_V7);
  });
});

describe('nada se borra (FR-031)', () => {
  const tablas = [
    'area',
    'usuario',
    'asignacion',
    'sesion',
    'tipo_tramite',
    'condicion_tipo_tramite',
  ];

  test.each(tablas)('el rol de la aplicación no puede hacer DELETE en %s', async (tabla) => {
    expect(await codigoDeError(() => q(`DELETE FROM administracion.${tabla}`))).toBe('42501');
  });

  test.each(tablas)('el rol de la aplicación no puede hacer TRUNCATE en %s', async (tabla) => {
    expect(await codigoDeError(() => q(`TRUNCATE administracion.${tabla} CASCADE`))).toBe('42501');
  });

  test('el rol de la aplicación sí puede leer, insertar y actualizar', async () => {
    const id = await crearArea('Área Actualizable');
    await q("UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1", [id]);
    const { rows } = await q('SELECT estado FROM administracion.area WHERE id = $1', [id]);
    expect(rows[0].estado).toBe('DESACTIVADA');
  });
});
