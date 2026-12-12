// T077 — Acciones simultáneas sobre un expediente que se archiva (005, SC-010; research D5 y D11), con
// dos conexiones reales: como archivar y las demás actuaciones toman el MISMO bloqueo por expediente,
// el resultado siempre equivale a un orden. La que llega segunda ve el estado actual (409 o 403) y
// NO crea registros: 0 respuestas, derivaciones o archivos duplicados o contradictorios.
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import {
  archivar,
  confirmarRecepcion,
  crearArea,
  derivarDesde,
  devolver,
  responder,
  sesionDe,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { randomUUID } from 'node:crypto';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const uno = async (sql: string, parametros: unknown[] = []) =>
  (await e.base.superusuario.query(sql, parametros)).rows[0];
const total = async (tabla: string, expedienteId: string) =>
  Number(
    (await uno(`SELECT count(*) AS n FROM ${tabla} WHERE expediente_id = $1`, [expedienteId])).n,
  );

/** Un expediente con la atención recibida por Secretaría. */
async function enAtencion() {
  const ingreso = await e.ingreso();
  const derivacionId = await e.derivarYRecibir(ingreso.id);
  return { ingreso, derivacionId };
}

/** El archivo, si existe: nunca más de uno. */
const archivos = (id: string) => total('derivacion.archivo_expediente', id);

describe('archivar contra otra actuación (SC-010)', () => {
  test('archivar vs responder: ninguna respuesta queda después del archivo', async () => {
    for (let i = 0; i < 3; i++) {
      const { ingreso } = await enAtencion();
      const [a, r] = await Promise.all([
        archivar(e.secretaria, ingreso.id, `Concluido ${i}.`),
        responder(e.secretaria, ingreso.id, { texto: `Respuesta ${i}.` }),
      ]);
      expect(a.status).toBe(201);
      expect([201, 409]).toContain(r.status);
      expect(await archivos(ingreso.id)).toBe(1);
      const archivo = await uno(
        'SELECT archivado_en FROM derivacion.archivo_expediente WHERE expediente_id = $1',
        [ingreso.id],
      );
      // La respuesta, si se registró, es anterior al archivo; si perdió, no creó nada.
      const respuestas = (
        await e.base.superusuario.query(
          'SELECT registrada_en FROM respuestas.respuesta WHERE expediente_id = $1',
          [ingreso.id],
        )
      ).rows;
      expect(respuestas).toHaveLength(r.status === 201 ? 1 : 0);
      for (const x of respuestas) expect(x.registrada_en <= archivo.archivado_en).toBe(true);
      if (r.status === 409) expect(r.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    }
  });

  test('archivar vs derivar: solo una aplica', async () => {
    for (let i = 0; i < 3; i++) {
      const { ingreso, derivacionId } = await enAtencion();
      const destino = await crearArea(e.base);
      const [a, d] = await Promise.all([
        archivar(e.secretaria, ingreso.id),
        derivarDesde(e.secretaria, ingreso.id, derivacionId, { areaId: destino }),
      ]);
      expect([a.status, d.status].sort()).toEqual(
        // archivar primero → derivar 409; derivar primero → archivar 403 (ya no tiene la atención).
        a.status === 201 ? [201, 409] : [201, 403],
      );
      expect(await archivos(ingreso.id)).toBe(a.status === 201 ? 1 : 0);
      // Derivaciones: la de ingreso y, solo si derivar ganó, la nueva.
      expect(await total('derivacion.derivacion', ingreso.id)).toBe(d.status === 201 ? 2 : 1);
      if (a.status === 201) expect(d.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    }
  });

  test('archivar vs devolver: solo una aplica', async () => {
    for (let i = 0; i < 3; i++) {
      const { ingreso, derivacionId } = await enAtencion();
      const [a, d] = await Promise.all([
        archivar(e.secretaria, ingreso.id),
        devolver(e.secretaria, derivacionId, 'No corresponde.'),
      ]);
      expect([a.status, d.status].sort()).toEqual(a.status === 201 ? [201, 409] : [201, 403]);
      expect(await total('derivacion.derivacion', ingreso.id)).toBe(d.status === 201 ? 2 : 1);
      expect(await archivos(ingreso.id)).toBe(a.status === 201 ? 1 : 0);
    }
  });

  test('archivar vs confirmar: si archivar gana, la derivación pendiente no cambia', async () => {
    for (let i = 0; i < 3; i++) {
      const { ingreso, derivacionId } = await enAtencion();
      const otra = await crearArea(e.base);
      const personalOtra = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', otra);
      const aviso = await derivarDesde(e.secretaria, ingreso.id, derivacionId, {
        areaId: otra,
        finalidad: 'CONOCIMIENTO',
      });
      const pendienteId = aviso.body.derivaciones[0].id as string;
      const [a, c] = await Promise.all([
        archivar(e.secretaria, ingreso.id),
        confirmarRecepcion(personalOtra, pendienteId),
      ]);
      expect(a.status).toBe(201);
      expect([200, 409]).toContain(c.status);
      const estado = (
        await uno('SELECT estado FROM derivacion.derivacion WHERE id = $1', [pendienteId])
      ).estado;
      expect(estado).toBe(c.status === 200 ? 'RECIBIDA' : 'PENDIENTE_RECEPCION');
      if (c.status === 409) expect(c.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
      expect(await archivos(ingreso.id)).toBe(1);
    }
  });

  test('archivar vs archivar: un solo archivo, el otro ve el estado actual', async () => {
    for (let i = 0; i < 3; i++) {
      const { ingreso } = await enAtencion();
      const colega: SesionDePersonal = await sesionDe(
        e.base,
        e.sistema.app,
        'USUARIO_AREA',
        e.destino,
      );
      const [a, b] = await Promise.all([
        archivar(e.secretaria, ingreso.id, 'Motivo de la primera.'),
        archivar(colega, ingreso.id, 'Motivo de la segunda.'),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await archivos(ingreso.id)).toBe(1);
      expect(
        (await e.eventos('EXPEDIENTE_ARCHIVADO')).filter((x) => x.entidad_id === ingreso.id),
      ).toHaveLength(1);
      const perdedora = a.status === 409 ? a : b;
      expect(perdedora.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    }
  });
});

test('doble envío de una respuesta con la misma Idempotency-Key: una sola respuesta', async () => {
  const { ingreso } = await enAtencion();
  const clave = randomUUID();
  const [a, b] = await Promise.all([
    responder(e.secretaria, ingreso.id, { texto: 'Atendido.' }, clave),
    responder(e.secretaria, ingreso.id, { texto: 'Atendido.' }, clave),
  ]);
  expect([a.status, b.status].some((s) => s === 201)).toBe(true);
  for (const r of [a, b]) expect([200, 201, 409]).toContain(r.status);
  expect(await total('respuestas.respuesta', ingreso.id)).toBe(1);
});
