// T076 — Archivar un expediente (005, research D5; FR-020 a FR-024; H1-E9, H4-E1 a E9, H4-E6, SC-009),
// con PostgreSQL real: el acto, las marcas y el evento van en una sola transacción; las derivaciones
// no cambian de estado ni de datos de negocio; sobre un archivado todo responde 409 sin crear nada.
import { randomUUID } from 'node:crypto';
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import {
  archivar,
  confirmarRecepcion,
  derivar,
  derivarDesde,
  devolver,
  prepararArchivo,
  responder,
  sesionDe,
} from '../soporte/personal.js';
import { crearArea } from '../soporte/personal.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await e.base.superusuario.query(sql, parametros)).rows;
const uno = async (sql: string, parametros: unknown[] = []) => (await filas(sql, parametros))[0];

/** Cuántos registros hay hoy de lo que archivar o actuar podría crear. */
async function conteos(expedienteId: string) {
  const n = async (tabla: string) =>
    Number(
      (await uno(`SELECT count(*) AS n FROM ${tabla} WHERE expediente_id = $1`, [expedienteId])).n,
    );
  return {
    derivaciones: await n('derivacion.derivacion'),
    archivos: await n('derivacion.archivo_expediente'),
    respuestas: await n('respuestas.respuesta'),
    operaciones: Number((await uno('SELECT count(*) AS n FROM derivacion.operacion')).n),
  };
}

describe('archivar con atención vigente (H4-E1)', () => {
  test('crea el acto, marca todas las derivaciones y el expediente, y registra el evento', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const antes = await filas(
      'SELECT * FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY id',
      [ingreso.id],
    );
    const expediente = await uno('SELECT * FROM recepcion.expediente WHERE id = $1', [ingreso.id]);

    const res = await archivar(e.secretaria, ingreso.id, '  Trámite concluido.  ');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      expedienteId: ingreso.id,
      titulo: 'AREA',
      motivo: 'Trámite concluido.',
    });

    const acto = await uno('SELECT * FROM derivacion.archivo_expediente WHERE expediente_id = $1', [
      ingreso.id,
    ]);
    expect(acto).toMatchObject({
      expediente_codigo: ingreso.codigo,
      titulo: 'AREA',
      area_id: e.destino,
      archivado_por: e.secretaria.usuarioId,
      archivador_rol: 'USUARIO_AREA',
      motivo: 'Trámite concluido.',
    });

    // FR-023: las derivaciones solo reciben `archivada_en`; nada más cambia.
    const despues = await filas(
      'SELECT * FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY id',
      [ingreso.id],
    );
    expect(despues).toHaveLength(antes.length);
    despues.forEach((d, i) => {
      expect(d.archivada_en).toEqual(acto.archivado_en);
      expect({ ...d, archivada_en: null }).toEqual({ ...antes[i], archivada_en: null });
    });
    expect(despues.map((d) => d.estado)).toEqual(antes.map((d) => d.estado));

    // FR-024: el código, lo presentado y las condiciones congeladas no cambian.
    const marcado = await uno('SELECT * FROM recepcion.expediente WHERE id = $1', [ingreso.id]);
    expect(marcado.archivado_en).toEqual(acto.archivado_en);
    expect(marcado.archivado_por).toBe(e.secretaria.usuarioId);
    expect({ ...marcado, archivado_en: null, archivado_por: null }).toEqual({
      ...expediente,
      archivado_en: null,
      archivado_por: null,
    });

    const eventos = (await e.eventos('EXPEDIENTE_ARCHIVADO')).filter(
      (x) => x.entidad_id === ingreso.id,
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0].detalle).toMatchObject({
      titulo: 'AREA',
      motivo: 'Trámite concluido.',
      derivacionesMarcadas: despues.length,
    });
  });

  test('marca también las derivaciones cerradas (vigentes y cerradas)', async () => {
    const ingreso = await e.ingreso();
    const derivacionId = await e.derivarYRecibir(ingreso.id);
    // La secretaría deriva a otra área para atención: su derivación queda DERIVADA y la nueva, pendiente.
    const otra = await crearArea(e.base);
    const personalOtra = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', otra);
    const der = await derivarDesde(e.secretaria, ingreso.id, derivacionId, { areaId: otra });
    expect(der.status).toBe(201);
    await confirmarRecepcion(personalOtra, der.body.derivaciones[0].id);

    expect((await archivar(personalOtra, ingreso.id)).status).toBe(201);
    const sinMarca = await filas(
      'SELECT id FROM derivacion.derivacion WHERE expediente_id = $1 AND archivada_en IS NULL',
      [ingreso.id],
    );
    expect(sinMarca).toHaveLength(0);
    const estados = await filas(
      'SELECT estado FROM derivacion.derivacion WHERE expediente_id = $1 ORDER BY creada_en',
      [ingreso.id],
    );
    expect(estados.map((r) => r.estado)).toEqual(['DERIVADA', 'RECIBIDA']);
  });

  test('un reintento de la misma persona con el mismo motivo es idempotente', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const primera = await archivar(e.secretaria, ingreso.id, 'Concluido.');
    const segunda = await archivar(e.secretaria, ingreso.id, 'Concluido.');
    expect(primera.status).toBe(201);
    expect(segunda.status).toBe(200);
    expect(segunda.body).toEqual(primera.body);
    expect((await conteos(ingreso.id)).archivos).toBe(1);
    expect(
      (await e.eventos('EXPEDIENTE_ARCHIVADO')).filter((x) => x.entidad_id === ingreso.id),
    ).toHaveLength(1);
  });

  test('si falla el evento se revierte todo: ni acto, ni marcas', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const q = e.base.superusuario;
    await q.query(`CREATE FUNCTION public.fallar_archivado() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.accion = 'EXPEDIENTE_ARCHIVADO' THEN RAISE EXCEPTION 'falla simulada del evento'; END IF;
        RETURN NEW;
      END; $$`);
    await q.query(`CREATE TRIGGER fallar_archivado BEFORE INSERT ON historial.evento
                   FOR EACH ROW EXECUTE FUNCTION public.fallar_archivado()`);
    try {
      const res = await archivar(e.secretaria, ingreso.id);
      expect(res.status).toBe(500);
    } finally {
      await q.query('DROP TRIGGER fallar_archivado ON historial.evento');
      await q.query('DROP FUNCTION public.fallar_archivado()');
    }
    expect((await conteos(ingreso.id)).archivos).toBe(0);
    expect(
      await filas(
        'SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1 AND archivada_en IS NOT NULL',
        [ingreso.id],
      ),
    ).toHaveLength(0);
    expect(
      (await uno('SELECT archivado_en FROM recepcion.expediente WHERE id = $1', [ingreso.id]))
        .archivado_en,
    ).toBeNull();
    // Y como no quedó archivado, se puede archivar después.
    expect((await archivar(e.secretaria, ingreso.id)).status).toBe(201);
  });
});

describe('quién no puede archivar (H4-E2 a E5, E9)', () => {
  test('sin atención vigente: 403 y queda ACCESO_DENEGADO, sin crear registros', async () => {
    const ingreso = await e.ingreso();
    const ajena = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', await crearArea(e.base));
    const antes = await conteos(ingreso.id);
    const res = await archivar(ajena, ingreso.id);
    expect(res.status).toBe(403);
    expect(await conteos(ingreso.id)).toEqual(antes);
    const denegados = (await e.eventos('ACCESO_DENEGADO')).filter(
      (x) => x.entidad_id === ingreso.id,
    );
    expect(denegados.at(-1)!.detalle).toMatchObject({ motivo: 'SIN_ATENCION_VIGENTE' });
  });

  test('con la recepción pendiente: 409 hasta confirmarla (H4-E5)', async () => {
    const ingreso = await e.ingreso();
    const der = await derivar(e.operador, ingreso.id, { areaId: e.destino });
    expect(der.status).toBe(201);
    const res = await archivar(e.secretaria, ingreso.id);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('DERIVACION_PENDIENTE_DE_RECEPCION');
    await confirmarRecepcion(e.secretaria, der.body.derivaciones[0].id);
    expect((await archivar(e.secretaria, ingreso.id)).status).toBe(201);
  });

  test('el motivo es obligatorio (H4-E9)', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    expect((await archivar(e.secretaria, ingreso.id, '   ')).status).toBe(400);
    expect((await archivar(e.secretaria, ingreso.id, 'x'.repeat(2001))).status).toBe(400);
    expect((await conteos(ingreso.id)).archivos).toBe(0);
  });

  test('exige Idempotency-Key (428)', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    expect((await archivar(e.secretaria, ingreso.id, 'Concluido.', null)).status).toBe(428);
  });

  test('la preparación explica por qué no (sin registrar eventos)', async () => {
    const ingreso = await e.ingreso();
    expect((await prepararArchivo(e.operador, ingreso.id)).body).toMatchObject({
      puedeArchivar: true,
      titulo: 'MESA_DE_PARTES',
    });
    await e.derivarYRecibir(ingreso.id);
    expect((await prepararArchivo(e.operador, ingreso.id)).body).toMatchObject({
      puedeArchivar: false,
      motivoNoPuede: 'EXPEDIENTE_DERIVADO',
    });
    expect((await prepararArchivo(e.secretaria, ingreso.id)).body).toMatchObject({
      puedeArchivar: true,
      titulo: 'AREA',
    });
    await archivar(e.secretaria, ingreso.id);
    expect((await prepararArchivo(e.secretaria, ingreso.id)).body).toMatchObject({
      puedeArchivar: false,
      motivoNoPuede: 'YA_ARCHIVADO',
    });
  });
});

describe('Mesa de Partes archiva (H4-E3, H4-E4)', () => {
  test('un expediente por derivar (p. ej. un oficio informativo) se archiva y deja la lista «por derivar»', async () => {
    const ingreso = await e.ingreso();
    const res = await archivar(e.operador, ingreso.id, 'Oficio informativo.');
    expect(res.status).toBe(201);
    expect(res.body.titulo).toBe('MESA_DE_PARTES');
    const marcado = await uno('SELECT archivado_en FROM recepcion.expediente WHERE id = $1', [
      ingreso.id,
    ]);
    expect(marcado.archivado_en).not.toBeNull();
    // Ya no se deriva (409), y no creó derivaciones.
    const der = await derivar(e.operador, ingreso.id, { areaId: e.destino });
    expect(der.status).toBe(409);
    expect(der.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    expect((await conteos(ingreso.id)).derivaciones).toBe(0);
  });

  test('uno ya derivado no lo archiva Mesa de Partes: 403 y queda registrado', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const res = await archivar(e.operador, ingreso.id);
    expect(res.status).toBe(403);
    const denegados = (await e.eventos('ACCESO_DENEGADO')).filter(
      (x) => x.entidad_id === ingreso.id,
    );
    expect(denegados.at(-1)!.detalle).toMatchObject({ motivo: 'MESA_DE_PARTES_NO_ARCHIVA' });
  });
});

describe('sobre un expediente archivado todo responde 409 sin crear registros (H1-E9, H4-E6, SC-009)', () => {
  test('derivar, confirmar, devolver, responder y archivar otra vez', async () => {
    const ingreso = await e.ingreso();
    const derivacionId = await e.derivarYRecibir(ingreso.id);
    // Otra área recibe una derivación de conocimiento, todavía pendiente de recepción.
    const otra = await crearArea(e.base);
    const personalOtra = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', otra);
    const aviso = await derivarDesde(e.secretaria, ingreso.id, derivacionId, {
      areaId: otra,
      finalidad: 'CONOCIMIENTO',
    });
    expect(aviso.status).toBe(201);
    const pendienteId = aviso.body.derivaciones[0].id as string;
    expect((await archivar(e.secretaria, ingreso.id)).status).toBe(201);

    const antes = await conteos(ingreso.id);
    const intentos = [
      await derivarDesde(e.secretaria, ingreso.id, derivacionId, {
        areaId: await crearArea(e.base),
      }),
      await confirmarRecepcion(personalOtra, pendienteId),
      await devolver(personalOtra, pendienteId),
      await responder(e.secretaria, ingreso.id, { texto: 'Tarde.' }),
      await archivar(e.secretaria, ingreso.id, 'Otro motivo.'),
      await archivar(e.operador, ingreso.id, 'Otro.'),
    ];
    for (const r of intentos.slice(0, 5)) {
      expect(r.status).toBe(409);
      expect(r.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    }
    // Mesa de Partes, sin derivación vigente sobre un expediente ya derivado, recibe 403 (no 409).
    expect(intentos[5]!.status).toBe(403);
    expect(await conteos(ingreso.id)).toEqual(antes);
    const pendiente = await uno('SELECT estado FROM derivacion.derivacion WHERE id = $1', [
      pendienteId,
    ]);
    expect(pendiente.estado).toBe('PENDIENTE_RECEPCION');
  });

  test('con otro Idempotency-Key y el mismo motivo, la misma persona recibe el archivo (no 409)', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    await archivar(e.secretaria, ingreso.id, 'Mismo motivo.', randomUUID());
    expect((await archivar(e.secretaria, ingreso.id, 'Mismo motivo.', randomUUID())).status).toBe(
      200,
    );
  });
});
