// T045 — Subsanar de extremo a extremo (B3, B7 a B10, B12, B13; FR-018 a FR-027, FR-035, FR-038, SC-006):
// la válida (un AGREGA y un REEMPLAZA), los archivos inválidos (todo se rechaza y el contador de intentos
// no sube), el reemplazo no vigente, sin observación, archivado, la repetición y el todo o nada.
// Escrita, sin correr.
import { randomUUID } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  ejecutableRenombrado,
  pdfCifrado,
  pdfConJavaScript,
  pdfDanado,
  pdfDeTamano,
  zipAnidado,
  zipCifrado,
} from '../../fixtures/archivos/fabrica.js';
import {
  conFallo,
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  type EscenarioSubsanacion,
} from './soporte-subsanar.js';
import { observar } from './soporte.js';

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

const enDocumentos = async (): Promise<number> => {
  const raiz = path.join(e.sistema.raizArchivos, 'documentos');
  const existe = await stat(raiz).then(
    () => true,
    () => false,
  );
  return existe ? (await readdir(raiz, { recursive: true })).length : 0;
};
const enTemporal = async (): Promise<number> => {
  const raiz = path.join(e.sistema.raizArchivos, 'temporal');
  return (await readdir(raiz).catch(() => [])).length;
};
const subsanacionesDe = (id: string) =>
  e.filas('SELECT * FROM observaciones.subsanacion WHERE expediente_id = $1', [id]);
const documentosDe = (id: string) =>
  e.filas(
    'SELECT * FROM observaciones.documento_subsanacion WHERE expediente_id = $1 ORDER BY orden',
    [id],
  );
const eventos = (accion: string, id: string) =>
  e.filas('SELECT detalle FROM historial.evento WHERE accion = $1 AND entidad_id = $2', [
    accion,
    id,
  ]);

describe('subsanación válida (B3)', () => {
  test('201: un AGREGA y un REEMPLAZA, mismo código, observación cerrada y tres eventos de más', async () => {
    const ing = await e.expedienteObservado();
    const [original] = await e.documentosVigentes(ing);
    const res = await e.enviar(ing, {
      archivos: [await pdfNombrado('dni.pdf'), await pdfNombrado('solicitud-corregida.pdf')],
      declaraciones: [
        { accion: 'AGREGA' },
        { accion: 'REEMPLAZA', reemplazaDocumentoId: original!.id },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      codigo: ing.codigo,
      documentos: [
        { nombre: 'dni.pdf', accion: 'AGREGA' },
        { nombre: 'solicitud-corregida.pdf', accion: 'REEMPLAZA' },
      ],
    });
    expect(Object.keys(res.body).sort()).toEqual(['codigo', 'documentos', 'recibidaEn']);

    expect(await subsanacionesDe(ing.id)).toHaveLength(1);
    const docs = await documentosDe(ing.id);
    expect(docs.map((d) => [d.orden, d.declaracion])).toEqual([
      [1, 'AGREGA'],
      [2, 'REEMPLAZA'],
    ]);
    expect(docs[1]).toMatchObject({
      reemplaza_documento_id: original!.id,
      reemplaza_origen: 'RECEPCION',
    });
    // El reemplazado sigue existiendo: nada se sobrescribe ni se borra (FR-022).
    expect(
      await e.filas('SELECT 1 FROM recepcion.documento WHERE id = $1', [original!.id]),
    ).toHaveLength(1);
    expect(await eventos('SUBSANACION_RECIBIDA', ing.id)).toHaveLength(1);
    expect(await eventos('DOCUMENTO_SUBSANACION_INCORPORADO', ing.id)).toHaveLength(1);
    expect(await eventos('DOCUMENTO_SUBSANACION_REEMPLAZADO', ing.id)).toHaveLength(1);

    // El actor es el administrado y la clave nunca se registra.
    const [evento] = await e.filas(
      `SELECT actor_tipo, actor_nombre_usuario, detalle::text AS detalle FROM historial.evento
        WHERE accion = 'SUBSANACION_RECIBIDA' AND entidad_id = $1`,
      [ing.id],
    );
    expect(evento).toMatchObject({ actor_tipo: 'ADMINISTRADO' });
    expect(evento!.detalle).not.toContain(ing.clave);
    expect(JSON.stringify(evento)).not.toContain(ing.clave);

    // Los archivos quedaron en documentos/ y la observación ya no está vigente.
    expect(await enDocumentos()).toBeGreaterThanOrEqual(2);
    const consulta = await e.consultarSeguimiento(ing);
    expect('observacion' in consulta.body).toBe(false);
  });

  test('el área ve la subsanación en el listado con sus documentos', async () => {
    const ing = await e.expedienteObservado();
    await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
    const { listarObservaciones } = await import('./soporte.js');
    const lista = await listarObservaciones(e.secretaria, ing.id);
    expect(lista.status).toBe(200);
    expect(lista.body.observaciones[0]).toMatchObject({ vigente: false });
    expect(lista.body.observaciones[0].subsanacion.documentos[0]).toMatchObject({
      nombre: 'dni.pdf',
      accion: 'AGREGA',
      huella: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });
});

describe('archivos inválidos (B7, FR-021, FR-035, FR-038, SC-006)', () => {
  const casos: Array<[string, () => Promise<Buffer>, number]> = [
    ['PDF dañado', async () => pdfDanado(), 422],
    ['PDF protegido', async () => pdfCifrado(), 422],
    ['PDF con contenido activo', async () => pdfConJavaScript(), 422],
    ['ZIP cifrado', zipCifrado, 422],
    ['ZIP anidado', zipAnidado, 422],
    ['un ejecutable renombrado', async () => ejecutableRenombrado(), 422],
  ];

  test.each(casos)(
    '%s: se rechaza todo el envío y la observación sigue vigente',
    async (_n, hacer, estado) => {
      const ing = await e.expedienteObservado();
      const antesTemporal = await enTemporal();
      const antesDocumentos = await enDocumentos();
      const res = await e.enviar(ing, {
        archivos: [
          await pdfNombrado('bueno.pdf'),
          { nombre: 'malo.pdf', contenido: await hacer() },
        ],
      });
      expect(res.status).toBe(estado);
      expect(res.body.codigo).toBe('ARCHIVO_RECHAZADO');
      expect(await subsanacionesDe(ing.id)).toHaveLength(0);
      expect(await documentosDe(ing.id)).toHaveLength(0);
      expect(await eventos('SUBSANACION_RECIBIDA', ing.id)).toHaveLength(0);
      expect(await enDocumentos()).toBe(antesDocumentos);
      expect(await enTemporal()).toBe(antesTemporal);
      expect('observacion' in (await e.consultarSeguimiento(ing)).body).toBe(true);
    },
  );

  test('un .txt no es PDF ni ZIP', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [{ nombre: 'nota.txt', contenido: Buffer.from('hola') }],
    });
    expect(res.status).toBe(422);
  });

  test('un archivo de más de 10 MB: 413 ARCHIVO_MUY_GRANDE', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [{ nombre: 'grande.pdf', contenido: await pdfDeTamano(11) }],
    });
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ARCHIVO_MUY_GRANDE');
  });

  test('más de 30 MB en total: 413 ENVIO_MUY_GRANDE', async () => {
    const ing = await e.expedienteObservado();
    const archivos = await Promise.all(
      [1, 2, 3, 4].map(async (n) => ({
        nombre: `parte-${n}.pdf`,
        contenido: await pdfDeTamano(8),
      })),
    );
    const res = await e.enviar(ing, { archivos });
    expect(res.status).toBe(413);
    expect(res.body.codigo).toBe('ENVIO_MUY_GRANDE');
  });

  test('11 archivos (el máximo es 10): 413 y se rechaza entero', async () => {
    const ing = await e.expedienteObservado();
    const archivos = await Promise.all(
      Array.from({ length: 11 }, (_, i) => pdfNombrado(`doc-${i + 1}.pdf`)),
    );
    const res = await e.enviar(ing, { archivos });
    expect(res.status).toBe(413);
    expect(await subsanacionesDe(ing.id)).toHaveLength(0);
  });

  test('el contador de intentos no sube con archivos inválidos: tras 7 envíos malos la consulta sigue abierta', async () => {
    const ing = await e.expedienteObservado();
    for (let i = 0; i < 7; i++) {
      const res = await e.enviar(ing, {
        archivos: [{ nombre: 'malo.pdf', contenido: pdfDanado() }],
      });
      expect(res.status).toBe(422);
    }
    expect((await e.consultarSeguimiento(ing)).status).toBe(200);
  });
});

describe('reemplazo no vigente (B8, FR-023)', () => {
  test('uno inexistente: 409 REEMPLAZO_NO_VIGENTE y nada incorporado', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [await pdfNombrado('a.pdf'), await pdfNombrado('b.pdf')],
      declaraciones: [
        { accion: 'AGREGA' },
        { accion: 'REEMPLAZA', reemplazaDocumentoId: randomUUID() },
      ],
    });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('REEMPLAZO_NO_VIGENTE');
    expect(await subsanacionesDe(ing.id)).toHaveLength(0);
    expect(await documentosDe(ing.id)).toHaveLength(0);
  });

  test('uno de OTRO expediente: 409 REEMPLAZO_NO_VIGENTE', async () => {
    const mio = await e.expedienteObservado();
    const ajeno = await e.expedienteObservado();
    const [docAjeno] = await e.documentosVigentes(ajeno);
    const res = await e.enviar(mio, {
      archivos: [await pdfNombrado('a.pdf')],
      declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: docAjeno!.id }],
    });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('REEMPLAZO_NO_VIGENTE');
  });

  test('uno ya reemplazado en una subsanación anterior: 409 REEMPLAZO_NO_VIGENTE, y sí se reemplaza la versión nueva', async () => {
    const ing = await e.expedienteObservado();
    const [original] = await e.documentosVigentes(ing);
    expect(
      (
        await e.enviar(ing, {
          archivos: [await pdfNombrado('v2.pdf')],
          declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: original!.id }],
        })
      ).status,
    ).toBe(201);
    // Una segunda observación y un intento de reemplazar otra vez la versión ORIGINAL.
    expect((await observar(e.secretaria, ing.id, { motivo: 'Otra vez.' })).status).toBe(201);
    const vigentes = await e.documentosVigentes(ing);
    expect(vigentes.map((d) => d.id)).not.toContain(original!.id);
    const res = await e.enviar(ing, {
      archivos: [await pdfNombrado('v3.pdf')],
      declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: original!.id }],
    });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('REEMPLAZO_NO_VIGENTE');
    // La versión vigente (la de la subsanación) sí se puede reemplazar.
    const v2 = vigentes.find((d) => d.nombre === 'v2.pdf')!;
    const ok = await e.enviar(ing, {
      archivos: [await pdfNombrado('v3.pdf')],
      declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: v2.id }],
    });
    expect(ok.status).toBe(201);
    expect((await documentosDe(ing.id)).at(-1)).toMatchObject({
      reemplaza_origen: 'SUBSANACION',
      reemplaza_documento_id: v2.id,
    });
  });
});

describe('sin observación vigente y archivado (B9, FR-025)', () => {
  test('uno sin observación: 409 SIN_OBSERVACION_VIGENTE', async () => {
    const ing = await e.expedienteEnAtencion();
    const res = await e.enviar(ing, { archivos: [await pdfNombrado('a.pdf')] });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('SIN_OBSERVACION_VIGENTE');
    expect(await documentosDe(ing.id)).toHaveLength(0);
  });

  test('uno archivado: 409 EXPEDIENTE_ARCHIVADO', async () => {
    const ing = await e.expedienteObservado();
    await e.responderConDocumento(ing.id);
    expect((await e.archivar(ing.id)).status).toBe(201);
    const res = await e.enviar(ing, { archivos: [await pdfNombrado('a.pdf')] });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    expect(await subsanacionesDe(ing.id)).toHaveLength(0);
  });
});

describe('forma del envío (B10)', () => {
  test.each([
    ['sin archivos', async () => ({ archivos: [], declaraciones: [] })],
    [
      '2 archivos y 1 declaración',
      async () => ({
        archivos: [await pdfNombrado('a.pdf'), await pdfNombrado('b.pdf')],
        declaraciones: [{ accion: 'AGREGA' as const }],
      }),
    ],
    [
      'REEMPLAZA sin documento',
      async () => ({
        archivos: [await pdfNombrado('a.pdf')],
        declaraciones: [{ accion: 'REEMPLAZA' as const }],
      }),
    ],
    [
      'AGREGA con documento',
      async () => ({
        archivos: [await pdfNombrado('a.pdf')],
        declaraciones: [{ accion: 'AGREGA' as const, reemplazaDocumentoId: randomUUID() }],
      }),
    ],
    [
      'declaraciones que no son JSON',
      async () => ({ archivos: [await pdfNombrado('a.pdf')], declaraciones: 'no es json' }),
    ],
  ])('%s: 400 ENTRADA_INVALIDA', async (_n, armar) => {
    const ing = await e.expedienteObservado();
    const antes = await enTemporal();
    const res = await e.enviar(ing, await armar());
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ENTRADA_INVALIDA');
    expect(await documentosDe(ing.id)).toHaveLength(0);
    expect(await enTemporal()).toBe(antes);
  });

  test('un archivo repetido dentro del envío: 400 ARCHIVO_REPETIDO', async () => {
    const ing = await e.expedienteObservado();
    const a = await pdfNombrado('a.pdf');
    const res = await e.enviar(ing, {
      archivos: [a, { nombre: 'copia.pdf', contenido: a.contenido }],
    });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ARCHIVO_REPETIDO');
  });

  test('sin Idempotency-Key: 428', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, { archivos: [await pdfNombrado('a.pdf')], idempotencia: null });
    expect(res.status).toBe(428);
  });
});

describe('repetición (B12, FR-026)', () => {
  test('la misma Idempotency-Key devuelve la subsanación ya registrada (200) sin duplicar', async () => {
    const ing = await e.expedienteObservado();
    const clave = randomUUID();
    const archivos = [await pdfNombrado('dni.pdf')];
    const a = await e.enviar(ing, { archivos, idempotencia: clave });
    const b = await e.enviar(ing, { archivos, idempotencia: clave });
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body).toEqual(a.body);
    expect(await subsanacionesDe(ing.id)).toHaveLength(1);
    expect(await documentosDe(ing.id)).toHaveLength(1);
    expect(await eventos('SUBSANACION_RECIBIDA', ing.id)).toHaveLength(1);
  });
});

describe('todo o nada (B13, FR-026, SC-006)', () => {
  test('si el historial no responde, no queda subsanación ni archivos en documentos/ y la observación sigue vigente', async () => {
    const ing = await e.expedienteObservado();
    const antes = await enDocumentos();
    const res = await conFallo(
      e.base,
      'historial.evento',
      `NEW.accion = 'SUBSANACION_RECIBIDA'`,
      async () =>
        e.enviar(ing, { archivos: [await pdfNombrado('a.pdf'), await pdfNombrado('b.pdf')] }),
    );
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await subsanacionesDe(ing.id)).toHaveLength(0);
    expect(await documentosDe(ing.id)).toHaveLength(0);
    expect(await eventos('DOCUMENTO_SUBSANACION_INCORPORADO', ing.id)).toHaveLength(0);
    expect(await enDocumentos()).toBe(antes);
    expect('observacion' in (await e.consultarSeguimiento(ing)).body).toBe(true);
    // Y una vez restablecido, el mismo envío sí se acepta.
    expect((await e.enviar(ing, { archivos: [await pdfNombrado('a.pdf')] })).status).toBe(201);
  });

  test('si falla el segundo documento al guardarse, no queda ninguno ni sus archivos', async () => {
    const ing = await e.expedienteObservado();
    const antes = await enDocumentos();
    const res = await conFallo(
      e.base,
      'observaciones.documento_subsanacion',
      `NEW.orden = 2`,
      async () =>
        e.enviar(ing, { archivos: [await pdfNombrado('a.pdf'), await pdfNombrado('b.pdf')] }),
    );
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await documentosDe(ing.id)).toHaveLength(0);
    expect(await subsanacionesDe(ing.id)).toHaveLength(0);
    expect(await enDocumentos()).toBe(antes);
  });
});
