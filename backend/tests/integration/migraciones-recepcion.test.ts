// T012 — Migraciones de 002 (005 a 007): actor ADMINISTRADO sin tocar los eventos de 001,
// restricciones de `recepcion` y `notificaciones`, y permisos del rol `app_mesa_partes`
// (data-model.md, Principio II y FR-031: nada de negocio se modifica ni se borra).
//
// Primero se aplican SOLO las migraciones de 001 (001 a 004) y se registra un evento; después
// se aplican las de 002. Así se comprueba que 005 no cambia ninguna fila del historial.
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { aplicarMigraciones } from '../../src/shared/db/migraciones.js';
import {
  CLAVE_MIGRADOR,
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from './soporte/base-de-datos.js';

const HASH_CLAVE = '$argon2id$v=19$m=19456,t=2,p=1$c2FsZGVwcnVlYmE$aGFzaGRlcHJ1ZWJh';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HUELLA = Buffer.alloc(32, 7);
const VIOLA_CHECK = '23514';
const VIOLA_UNICO = '23505';
const SIN_PERMISO = '42501';
const DISPARADOR = 'P0001';

let base: BaseDePruebas;
let eventoDe001: Record<string, unknown>;

async function migrar(directorio?: string) {
  await aplicarMigraciones({
    host: base.contenedor.getHost(),
    port: base.contenedor.getPort(),
    database: 'mesa_partes',
    password: CLAVE_MIGRADOR,
    ...(directorio ? { directorio } : {}),
    log: () => undefined,
  });
}

beforeAll(async () => {
  base = await iniciarBaseDePruebas({ migrar: false });

  // 1. Solo las migraciones de 001.
  const solo001 = mkdtempSync(path.join(tmpdir(), 'migraciones-001-'));
  try {
    for (const archivo of readdirSync('migrations').filter((a) => /^00[1-4]_/.test(a))) {
      copyFileSync(path.join('migrations', archivo), path.join(solo001, archivo));
    }
    await migrar(solo001);
  } finally {
    rmSync(solo001, { recursive: true, force: true });
  }

  // 2. Un evento "de 001", escrito antes de que exista el actor ADMINISTRADO.
  await base.app.query(
    `INSERT INTO historial.evento (secuencia, id, fecha_hora, actor_tipo, accion, entidad_tipo,
       hash_anterior, hash)
     VALUES (1, uuidv7(), now(), 'SISTEMA', 'AREA_CREADA', 'AREA', $1, $2)`,
    [Buffer.alloc(32, 0), HUELLA],
  );
  eventoDe001 = (await base.superusuario.query('SELECT * FROM historial.evento')).rows[0];

  // 3. Todas las migraciones (las de 002 se aplican ahora).
  await migrar();
});

afterAll(async () => {
  await base.cerrar();
});

const q = (sql: string, params: unknown[] = []) => base.app.query(sql, params);
const comoDueno = (sql: string, params: unknown[] = []) => base.superusuario.query(sql, params);

let numero = 0;
/** Inserta un expediente válido (por defecto, virtual del catálogo) y devuelve su id. */
async function crearExpediente(cambios: Record<string, unknown> = {}): Promise<string> {
  numero += 1;
  const fila: Record<string, unknown> = {
    codigo: `EXP-2026-${String(numero).padStart(6, '0')}`,
    anio: 2026,
    correlativo: numero,
    canal: 'VIRTUAL',
    recibido_en: new Date(),
    fecha_presentacion: '2026-12-02',
    regla_fecha_presentacion: 'MISMA_FECHA',
    tipo_tramite_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    condicion_tipo_tramite_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
    condiciones: { nombreTipo: 'Constancia', numeroVersion: 1, requisitos: [], costo: 0 },
    clase_documento: null,
    asunto: null,
    sin_voucher: false,
    clave_consulta_hash: HASH_CLAVE,
    clave_idempotencia: crypto.randomUUID(),
    registrado_por: null,
    ...cambios,
  };
  const columnas = Object.keys(fila);
  const { rows } = await q(
    `INSERT INTO recepcion.expediente (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(fila),
  );
  return rows[0].id as string;
}

/** Cambios para un expediente fuera del catálogo. */
const fueraDelCatalogo = {
  tipo_tramite_id: null,
  condicion_tipo_tramite_id: null,
  condiciones: null,
  clase_documento: 'OFICIO',
  asunto: 'Solicitud de información',
};

async function crearAdministrado(
  expedienteId: string,
  cambios: Record<string, unknown> = {},
): Promise<void> {
  const fila: Record<string, unknown> = {
    expediente_id: expedienteId,
    tipo_documento: 'DNI',
    numero_documento: '12345678',
    nombres: 'Ana',
    apellidos: 'Quispe Huamán',
    correo: 'ana@ejemplo.pe',
    correo_verificado: true,
    telefono: null,
    razon_social: null,
    ruc: null,
    ...cambios,
  };
  const columnas = Object.keys(fila);
  await q(
    `INSERT INTO recepcion.administrado (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(fila),
  );
}

async function crearDocumento(
  expedienteId: string,
  cambios: Record<string, unknown> = {},
): Promise<string> {
  const id = (await q('SELECT uuidv7() AS id')).rows[0].id as string;
  const fila: Record<string, unknown> = {
    id,
    expediente_id: expedienteId,
    clase: 'SOLICITUD',
    nombre_original: 'solicitud.pdf',
    tipo_mime: 'application/pdf',
    tamano_bytes: 1024,
    sha256: Buffer.alloc(32, numero % 250),
    ruta: `documentos/2026/12/${id}`,
    incorporado_por_tipo: 'ADMINISTRADO',
    incorporado_por_id: null,
    ...cambios,
  };
  const columnas = Object.keys(fila);
  await q(
    `INSERT INTO recepcion.documento (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(fila),
  );
  return id;
}

async function crearEnvio(cambios: Record<string, unknown> = {}): Promise<string> {
  const fila: Record<string, unknown> = {
    plantilla: 'CARGO_RECEPCION',
    destinatario: 'ana@ejemplo.pe',
    referencia_tipo: 'EXPEDIENTE',
    referencia_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5d',
    referencia_etiqueta: 'EXP-2026-000001',
    contenido_cifrado: Buffer.from('cifrado'),
    incluye_clave: true,
    ...cambios,
  };
  const columnas = Object.keys(fila);
  const { rows } = await q(
    `INSERT INTO notificaciones.envio (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(fila),
  );
  return rows[0].id as string;
}

// --------------------------------------------------------------------------------- 005

describe('historial: actor ADMINISTRADO (005, data-model.md › evento.actor_tipo)', () => {
  test('acepta un evento con actor ADMINISTRADO, sin actor_id', async () => {
    await q(
      `INSERT INTO historial.evento (secuencia, id, fecha_hora, actor_tipo, actor_nombre_usuario,
         accion, entidad_tipo, hash_anterior, hash)
       VALUES (2, uuidv7(), now(), 'ADMINISTRADO', 'DNI 12345678', 'EXPEDIENTE_REGISTRADO',
         'EXPEDIENTE', $1, $2)`,
      [HUELLA, Buffer.alloc(32, 8)],
    );
    const { rows } = await q(
      "SELECT actor_id FROM historial.evento WHERE actor_tipo = 'ADMINISTRADO'",
    );
    expect(rows).toEqual([{ actor_id: null }]);
  });

  test('sigue rechazando un tipo de actor desconocido', async () => {
    expect(
      await codigoDeError(() =>
        q(
          `INSERT INTO historial.evento (secuencia, id, fecha_hora, actor_tipo, accion,
             entidad_tipo, hash_anterior, hash)
           VALUES (99, uuidv7(), now(), 'VISITANTE', 'X', 'X', $1, $1)`,
          [HUELLA],
        ),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('el evento de 001 queda exactamente igual (la migración no toca filas)', async () => {
    const { rows } = await comoDueno('SELECT * FROM historial.evento WHERE secuencia = 1');
    expect(rows[0]).toEqual(eventoDe001);
  });
});

// ------------------------------------------------------------------- 006: expediente

describe('recepcion.expediente (data-model.md › expediente.*)', () => {
  test('id uuid v7, sin_voucher en false y creado_en del servidor por defecto', async () => {
    const id = await crearExpediente();
    const { rows } = await q('SELECT * FROM recepcion.expediente WHERE id = $1', [id]);
    expect(rows[0].id).toMatch(UUID_V7);
    expect(rows[0].creado_en).toBeInstanceOf(Date);
    expect(rows[0].revisado_en).toBeNull();
  });

  test('o es del catálogo (tipo, condición y condiciones) o está fuera (clase y asunto)', async () => {
    await crearExpediente(fueraDelCatalogo);
    // catálogo sin condiciones congeladas
    expect(await codigoDeError(() => crearExpediente({ condiciones: null }))).toBe(VIOLA_CHECK);
    // catálogo y clase a la vez
    expect(await codigoDeError(() => crearExpediente({ clase_documento: 'OFICIO' }))).toBe(
      VIOLA_CHECK,
    );
    // fuera del catálogo sin asunto
    expect(await codigoDeError(() => crearExpediente({ ...fueraDelCatalogo, asunto: null }))).toBe(
      VIOLA_CHECK,
    );
  });

  test('valores permitidos: canal, regla, clase y asunto de 3 a 300 caracteres', async () => {
    expect(await codigoDeError(() => crearExpediente({ canal: 'CORREO' }))).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearExpediente({ regla_fecha_presentacion: 'OTRA' }))).toBe(
      VIOLA_CHECK,
    );
    expect(
      await codigoDeError(() => crearExpediente({ ...fueraDelCatalogo, clase_documento: 'CARTA' })),
    ).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearExpediente({ ...fueraDelCatalogo, asunto: 'ab' }))).toBe(
      VIOLA_CHECK,
    );
    expect(
      await codigoDeError(() => crearExpediente({ ...fueraDelCatalogo, asunto: 'x'.repeat(301) })),
    ).toBe(VIOLA_CHECK);
  });

  test('la revisión solo existe en el canal virtual, con fecha y revisor juntos', async () => {
    const presencial = {
      canal: 'PRESENCIAL',
      registrado_por: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e',
    };
    expect(
      await codigoDeError(() =>
        crearExpediente({
          ...presencial,
          revisado_en: new Date(),
          revisado_por: presencial.registrado_por,
        }),
      ),
    ).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearExpediente({ revisado_en: new Date() }))).toBe(
      VIOLA_CHECK,
    );
  });

  test('registrado_por: obligatorio en el presencial y nulo en el virtual', async () => {
    expect(await codigoDeError(() => crearExpediente({ canal: 'PRESENCIAL' }))).toBe(VIOLA_CHECK);
    expect(
      await codigoDeError(() =>
        crearExpediente({ registrado_por: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e' }),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('sin_voucher solo en el canal presencial (FR-005, FR-012)', async () => {
    expect(await codigoDeError(() => crearExpediente({ sin_voucher: true }))).toBe(VIOLA_CHECK);
    await crearExpediente({
      canal: 'PRESENCIAL',
      registrado_por: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e',
      sin_voucher: true,
    });
  });

  test('la clave de consulta solo se guarda como hash Argon2id (FR-017)', async () => {
    expect(
      await codigoDeError(() => crearExpediente({ clave_consulta_hash: '7K3Q-M9TX-2HDV' })),
    ).toBe(VIOLA_CHECK);
  });

  test('únicos: código, clave de idempotencia y (año, correlativo)', async () => {
    const id = await crearExpediente();
    const { rows } = await q('SELECT * FROM recepcion.expediente WHERE id = $1', [id]);
    const original = rows[0];
    expect(await codigoDeError(() => crearExpediente({ codigo: original.codigo }))).toBe(
      VIOLA_UNICO,
    );
    expect(
      await codigoDeError(() =>
        crearExpediente({ clave_idempotencia: original.clave_idempotencia }),
      ),
    ).toBe(VIOLA_UNICO);
    expect(await codigoDeError(() => crearExpediente({ correlativo: original.correlativo }))).toBe(
      VIOLA_UNICO,
    );
  });

  test('la aplicación solo actualiza la revisión, y una sola vez', async () => {
    const id = await crearExpediente();
    const revisor = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5f';
    await q(
      'UPDATE recepcion.expediente SET revisado_en = now(), revisado_por = $2 WHERE id = $1',
      [id, revisor],
    );
    // otra columna: sin permiso de columna
    expect(
      await codigoDeError(() =>
        q("UPDATE recepcion.expediente SET codigo = 'EXP-2026-999999' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        q("UPDATE recepcion.expediente SET fecha_presentacion = '2026-01-01' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
    // la revisión ya registrada no se cambia
    expect(
      await codigoDeError(() =>
        q('UPDATE recepcion.expediente SET revisado_en = now() WHERE id = $1', [id]),
      ),
    ).toBe(DISPARADOR);
  });

  test('ni siquiera el dueño cambia el código ni borra un expediente (disparador)', async () => {
    const id = await crearExpediente();
    expect(
      await codigoDeError(() =>
        comoDueno("UPDATE recepcion.expediente SET codigo = 'EXP-2026-888888' WHERE id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
    expect(
      await codigoDeError(() => comoDueno('DELETE FROM recepcion.expediente WHERE id = $1', [id])),
    ).toBe(DISPARADOR);
    expect(await codigoDeError(() => comoDueno('TRUNCATE recepcion.expediente CASCADE'))).toBe(
      DISPARADOR,
    );
  });

  test('la aplicación no tiene DELETE sobre expedientes', async () => {
    const id = await crearExpediente();
    expect(
      await codigoDeError(() => q('DELETE FROM recepcion.expediente WHERE id = $1', [id])),
    ).toBe(SIN_PERMISO);
  });
});

// ----------------------------------------------------------------- 006: administrado

describe('recepcion.administrado (data-model.md › administrado.*)', () => {
  test('uno por expediente', async () => {
    const id = await crearExpediente();
    await crearAdministrado(id);
    expect(await codigoDeError(() => crearAdministrado(id))).toBe(VIOLA_UNICO);
  });

  test('número de documento según el tipo (DNI, CE, pasaporte)', async () => {
    await crearAdministrado(await crearExpediente(), {
      tipo_documento: 'CE',
      numero_documento: 'A12345678',
    });
    await crearAdministrado(await crearExpediente(), {
      tipo_documento: 'PASAPORTE',
      numero_documento: 'X123456',
    });
    for (const [tipo, numero] of [
      ['DNI', '1234567'],
      ['DNI', '12345678A'],
      ['CE', '12345678'],
      ['PASAPORTE', '12345'],
      ['LIBRETA', '12345678'],
    ]) {
      expect(
        await codigoDeError(async () =>
          crearAdministrado(await crearExpediente(), {
            tipo_documento: tipo,
            numero_documento: numero,
          }),
        ),
      ).toBe(VIOLA_CHECK);
    }
  });

  test('nombres y apellidos de 1 a 100 caracteres, sin espacios en los extremos', async () => {
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(), { nombres: ' Ana' }),
      ),
    ).toBe(VIOLA_CHECK);
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(), { apellidos: 'x'.repeat(101) }),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('correo verificado exige correo, en minúsculas; teléfono de 6 a 15 dígitos', async () => {
    expect(
      await codigoDeError(async () => crearAdministrado(await crearExpediente(), { correo: null })),
    ).toBe(VIOLA_CHECK);
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(), { correo: 'Ana@Ejemplo.pe' }),
      ),
    ).toBe(VIOLA_CHECK);
    await crearAdministrado(await crearExpediente(), {
      correo: null,
      correo_verificado: false,
      telefono: '+51966123456',
    });
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(), { telefono: '12-34' }),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('razón social y RUC van juntos, y el RUC tiene 11 dígitos (FR-019)', async () => {
    await crearAdministrado(await crearExpediente(fueraDelCatalogo), {
      razon_social: 'Municipalidad Distrital',
      ruc: '20123456789',
    });
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(fueraDelCatalogo), { razon_social: 'Sin RUC' }),
      ),
    ).toBe(VIOLA_CHECK);
    expect(
      await codigoDeError(async () =>
        crearAdministrado(await crearExpediente(fueraDelCatalogo), {
          razon_social: 'RUC corto',
          ruc: '2012345678',
        }),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('no se modifica ni se borra, ni con la aplicación ni como dueño', async () => {
    const id = await crearExpediente();
    await crearAdministrado(id);
    expect(
      await codigoDeError(() =>
        q("UPDATE recepcion.administrado SET nombres = 'Otra' WHERE expediente_id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        q('DELETE FROM recepcion.administrado WHERE expediente_id = $1', [id]),
      ),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        comoDueno("UPDATE recepcion.administrado SET nombres = 'Otra' WHERE expediente_id = $1", [
          id,
        ]),
      ),
    ).toBe(DISPARADOR);
  });
});

// ------------------------------------------------------------------- 006: documento

describe('recepcion.documento (data-model.md › documento.*)', () => {
  test('la misma huella una sola vez por expediente', async () => {
    const id = await crearExpediente();
    await crearDocumento(id, { sha256: HUELLA });
    expect(await codigoDeError(() => crearDocumento(id, { sha256: HUELLA }))).toBe(VIOLA_UNICO);
    // en otro expediente, sí
    await crearDocumento(await crearExpediente(), { sha256: HUELLA });
  });

  test('valores permitidos: clase, tipo, tamaño, huella de 32 bytes, ruta y quién lo incorporó', async () => {
    const id = await crearExpediente();
    for (const cambio of [
      { clase: 'FOTO' },
      { tipo_mime: 'image/png' },
      { tamano_bytes: 0 },
      { sha256: Buffer.alloc(16) },
      { ruta: '../../etc/passwd' },
      { nombre_original: '' },
      { incorporado_por_tipo: 'USUARIO' }, // sin incorporado_por_id
      { incorporado_por_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e' }, // ADMINISTRADO con id
    ]) {
      expect(await codigoDeError(() => crearDocumento(id, cambio))).toBe(VIOLA_CHECK);
    }
  });

  test('no se modifica ni se borra (Principio II), ni siquiera como dueño', async () => {
    const id = await crearDocumento(await crearExpediente());
    expect(
      await codigoDeError(() =>
        q("UPDATE recepcion.documento SET nombre_original = 'x.pdf' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() => q('DELETE FROM recepcion.documento WHERE id = $1', [id])),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        comoDueno("UPDATE recepcion.documento SET nombre_original = 'x.pdf' WHERE id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
    expect(
      await codigoDeError(() => comoDueno('DELETE FROM recepcion.documento WHERE id = $1', [id])),
    ).toBe(DISPARADOR);
  });
});

// ------------------------------------------------------------ 006: tablas de apoyo

describe('recepcion.correlativo (data-model.md › correlativo.*)', () => {
  test('la aplicación incrementa el contador del año con INSERT … ON CONFLICT', async () => {
    const siguiente = () =>
      q(
        `INSERT INTO recepcion.correlativo (anio, ultimo) VALUES (2030, 1)
         ON CONFLICT (anio) DO UPDATE SET ultimo = recepcion.correlativo.ultimo + 1
         RETURNING ultimo`,
      );
    expect((await siguiente()).rows[0].ultimo).toBe(1);
    expect((await siguiente()).rows[0].ultimo).toBe(2);
    expect(await codigoDeError(() => q('INSERT INTO recepcion.correlativo VALUES (2031, 0)'))).toBe(
      VIOLA_CHECK,
    );
  });
});

describe('recepcion.adjunto_temporal (data-model.md › adjunto_temporal.*)', () => {
  const crearTemporal = (cambios: Record<string, unknown>) => {
    const fila: Record<string, unknown> = {
      token_envio_hash: Buffer.alloc(32, 1),
      usuario_id: null,
      clase: 'DOCUMENTO',
      nombre_original: 'anexo.pdf',
      tipo_mime: 'application/pdf',
      tamano_bytes: 2048,
      sha256: HUELLA,
      expira_en: new Date(Date.now() + 7_200_000),
      ...cambios,
    };
    const columnas = Object.keys(fila);
    return q(
      `INSERT INTO recepcion.adjunto_temporal (${columnas.join(', ')})
       VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(fila),
    );
  };

  test('exactamente un dueño: el token o el operador', async () => {
    await crearTemporal({});
    await crearTemporal({
      token_envio_hash: null,
      usuario_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e',
    });
    expect(await codigoDeError(() => crearTemporal({ token_envio_hash: null }))).toBe(VIOLA_CHECK);
    expect(
      await codigoDeError(() =>
        crearTemporal({ usuario_id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e' }),
      ),
    ).toBe(VIOLA_CHECK);
  });

  test('la aplicación puede borrarlo (dato efímero, research D10)', async () => {
    const { rows } = await crearTemporal({});
    await q('DELETE FROM recepcion.adjunto_temporal WHERE id = $1', [rows[0].id]);
  });
});

describe('recepcion.verificacion_correo (data-model.md › verificacion_correo.*)', () => {
  const crearVerificacion = (cambios: Record<string, unknown> = {}) => {
    const fila: Record<string, unknown> = {
      correo: 'ana@ejemplo.pe',
      codigo_hmac: Buffer.alloc(32, 3),
      codigo_expira_en: new Date(Date.now() + 600_000),
      ip: '203.0.113.7',
      ...cambios,
    };
    const columnas = Object.keys(fila);
    return q(
      `INSERT INTO recepcion.verificacion_correo (${columnas.join(', ')})
       VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      Object.values(fila),
    );
  };

  test('valores por defecto, token único y borrado permitido', async () => {
    const { rows } = await crearVerificacion({
      confirmada_en: new Date(),
      token_hash: Buffer.alloc(32, 4),
      token_expira_en: new Date(Date.now() + 3_600_000),
    });
    expect(rows[0].id).toMatch(UUID_V7);
    expect(rows[0].intentos).toBe(0);
    expect(
      await codigoDeError(() =>
        crearVerificacion({
          confirmada_en: new Date(),
          token_hash: Buffer.alloc(32, 4),
          token_expira_en: new Date(Date.now() + 3_600_000),
        }),
      ),
    ).toBe(VIOLA_UNICO);
    await q('DELETE FROM recepcion.verificacion_correo WHERE id = $1', [rows[0].id]);
  });

  test('coherencia: correo en minúsculas, token solo tras confirmar, uso solo con token', async () => {
    expect(await codigoDeError(() => crearVerificacion({ correo: 'Ana@Ejemplo.pe' }))).toBe(
      VIOLA_CHECK,
    );
    expect(
      await codigoDeError(() =>
        crearVerificacion({
          token_hash: Buffer.alloc(32, 5),
          token_expira_en: new Date(Date.now() + 3_600_000),
        }),
      ),
    ).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearVerificacion({ usada_en: new Date() }))).toBe(
      VIOLA_CHECK,
    );
    expect(await codigoDeError(() => crearVerificacion({ intentos: -1 }))).toBe(VIOLA_CHECK);
  });
});

// ---------------------------------------------------------------- 007: notificaciones

describe('notificaciones.envio (data-model.md › envio.*)', () => {
  test('valores por defecto: PENDIENTE, 0 intentos, uuid v7', async () => {
    const id = await crearEnvio();
    const { rows } = await q('SELECT * FROM notificaciones.envio WHERE id = $1', [id]);
    expect(rows[0]).toMatchObject({ estado: 'PENDIENTE', intentos: 0, ultima_causa: null });
    expect(rows[0].id).toMatch(UUID_V7);
  });

  test('el contenido cifrado no sobrevive al envío (research D13)', async () => {
    const id = await crearEnvio();
    expect(
      await codigoDeError(() =>
        q("UPDATE notificaciones.envio SET estado = 'ENVIADO', enviado_en = now() WHERE id = $1", [
          id,
        ]),
      ),
    ).toBe(VIOLA_CHECK);
    await q(
      `UPDATE notificaciones.envio
       SET estado = 'ENVIADO', enviado_en = now(), contenido_cifrado = NULL, intentos = 1
       WHERE id = $1`,
      [id],
    );
  });

  test('valores permitidos: plantilla, estado, causa y error de hasta 500 caracteres', async () => {
    expect(await codigoDeError(() => crearEnvio({ plantilla: 'BOLETIN' }))).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearEnvio({ estado: 'REBOTADO' }))).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearEnvio({ ultima_causa: 'OTRA' }))).toBe(VIOLA_CHECK);
    expect(await codigoDeError(() => crearEnvio({ ultimo_error: 'x'.repeat(501) }))).toBe(
      VIOLA_CHECK,
    );
    expect(await codigoDeError(() => crearEnvio({ destinatario: 'Ana@Ejemplo.pe' }))).toBe(
      VIOLA_CHECK,
    );
  });

  test('un reenvío apunta a un envío existente', async () => {
    const original = await crearEnvio();
    await crearEnvio({ reenvio_de: original, incluye_clave: false });
    expect(
      await codigoDeError(() => crearEnvio({ reenvio_de: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a50' })),
    ).toBe('23503');
  });

  test('la aplicación no borra envíos ni cambia su destinatario', async () => {
    const id = await crearEnvio();
    expect(
      await codigoDeError(() => q('DELETE FROM notificaciones.envio WHERE id = $1', [id])),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        q("UPDATE notificaciones.envio SET destinatario = 'otro@ejemplo.pe' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
  });
});

// --------------------------------------------------------------------------------- 008 (003)

describe('recepcion.expediente: marca de derivado (008, data-model.md › expediente.derivado_por)', () => {
  const OPERADOR = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5e';
  const derivar = (id: string) =>
    q('UPDATE recepcion.expediente SET derivado_en = now(), derivado_por = $2 WHERE id = $1', [
      id,
      OPERADOR,
    ]);

  test('pasa de NULL a un valor una sola vez, en ingresos virtuales y presenciales', async () => {
    for (const cambios of [{}, { canal: 'PRESENCIAL', registrado_por: OPERADOR }]) {
      const id = await crearExpediente(cambios);
      await derivar(id);
      expect(await codigoDeError(() => derivar(id))).toBe(DISPARADOR);
      expect(
        await codigoDeError(() =>
          q(
            'UPDATE recepcion.expediente SET derivado_en = NULL, derivado_por = NULL WHERE id = $1',
            [id],
          ),
        ),
      ).toBe(DISPARADOR);
    }
  });

  test('derivado_en y derivado_por se fijan juntas', async () => {
    const id = await crearExpediente();
    for (const sql of [
      'UPDATE recepcion.expediente SET derivado_en = now() WHERE id = $1',
      `UPDATE recepcion.expediente SET derivado_por = '${OPERADOR}' WHERE id = $1`,
    ]) {
      expect(await codigoDeError(() => q(sql, [id]))).toBe(VIOLA_CHECK);
    }
  });

  test('las demás columnas siguen protegidas y la revisión funciona igual', async () => {
    const id = await crearExpediente();
    await derivar(id);
    await q(
      'UPDATE recepcion.expediente SET revisado_en = now(), revisado_por = $2 WHERE id = $1',
      [id, OPERADOR],
    );
    expect(
      await codigoDeError(() =>
        q("UPDATE recepcion.expediente SET codigo = 'X' WHERE id = $1", [id]),
      ),
    ).toBe(SIN_PERMISO);
    expect(
      await codigoDeError(() =>
        comoDueno("UPDATE recepcion.expediente SET codigo = 'X' WHERE id = $1", [id]),
      ),
    ).toBe(DISPARADOR);
  });

  test('existe el índice expediente_por_derivar, parcial sobre los no derivados', async () => {
    const { rows } = await comoDueno(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'recepcion' AND indexname = 'expediente_por_derivar'",
    );
    expect(rows[0]?.indexdef).toMatch(/\(recibido_en\).*WHERE \(derivado_en IS NULL\)/);
  });
});
