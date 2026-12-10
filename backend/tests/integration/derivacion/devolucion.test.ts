// T133 — Devolver contra Postgres (003, historia 4; H4-E1 a H4-E6, FR-019 a FR-022, FR-026, ADR-015,
// research D3, D6 y D16): una sola operación, sin límite, el expediente no cambia, el acceso del
// que devuelve se corta y el del que recibe se restablece.
import { randomUUID } from 'node:crypto';
import {
  areaDe,
  bandejaArea,
  confirmarRecepcion,
  crearArea,
  derivarDesde,
  descargarDocumento,
  detalleExpediente,
  devolver,
  enviadosArea,
  expedienteParaArea,
  prepararDerivacion,
  recorridoExpediente,
  verDerivacion,
  descargarDocumentoArea,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let areaSecretaria: string;
let areaDireccion: string;
let areaMesa: string;
let secretaria: SesionDePersonal;
let direccion: SesionDePersonal;

const eventos = (accion: string, expedienteId: string) =>
  e.filas(
    `SELECT detalle, actor_nombre_usuario, actor_rol FROM historial.evento
      WHERE accion = $1 AND entidad_id = $2 ORDER BY secuencia`,
    [accion, expedienteId],
  );
const fila = async (id: string) =>
  (await e.filas('SELECT * FROM derivacion.derivacion WHERE id = $1', [id]))[0]!;
const marcasDelExpediente = async (id: string) =>
  (
    await e.filas(
      'SELECT revisado_en, revisado_por, derivado_en, derivado_por FROM recepcion.expediente WHERE id = $1',
      [id],
    )
  )[0]!;

beforeAll(async () => {
  e = await iniciarEscenario();
  areaSecretaria = await crearArea(e.base, 'Oficina Académica de prueba US4');
  areaDireccion = await crearArea(e.base, 'Oficina Directiva de prueba US4');
  areaMesa = await areaDe(e.base, e.operador.usuarioId);
  secretaria = await e.personalDe(areaSecretaria);
  direccion = await e.personalDe(areaDireccion, 'DIRECCION_GENERAL');
});
afterAll(async () => {
  await e?.cerrar();
});

/** Mesa de Partes → Secretaría; con `recibida`, ya confirmada. */
async function enSecretaria(
  recibida: boolean,
  finalidad: 'ATENCION' | 'CONOCIMIENTO' = 'ATENCION',
) {
  const ingreso = await e.ingresoRegistrado();
  const { derivacionId, operacionId } = await e.derivarA(ingreso.id, areaSecretaria, finalidad);
  if (recibida) expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);
  return { ingreso, derivacionId, operacionId };
}

test.each([
  ['sin confirmar la recepción', false],
  ['después de confirmarla', true],
])(
  'H4-E1: devolver %s cierra la original DEVUELTA y crea la inversa, en una sola operación',
  async (_n, recibida) => {
    const { ingreso, derivacionId } = await enSecretaria(recibida);
    const antes = await fila(derivacionId);
    const marcasAntes = await marcasDelExpediente(ingreso.id);

    const res = await devolver(secretaria, derivacionId, '  Debe verlo Dirección.  ');
    expect(res.status).toBe(201);
    const inversaId = res.body.derivaciones[0].id as string;
    expect(res.body.derivaciones).toHaveLength(1);
    expect(res.body.derivaciones[0]).toMatchObject({
      areaOrigen: { id: areaSecretaria },
      areaDestino: { id: areaMesa },
      esDevolucion: true,
      devuelveId: derivacionId,
      finalidad: 'ATENCION',
      indicaciones: 'Debe verlo Dirección.',
      estado: 'PENDIENTE_RECEPCION',
      responsable: { nombreUsuario: secretaria.nombreUsuario, rol: 'USUARIO_AREA' },
    });
    expect(res.body.cerrada).toMatchObject({ id: derivacionId, estado: 'DEVUELTA' });

    // La original: solo cambian el estado y el cierre (FR-006).
    const despues = await fila(derivacionId);
    expect(despues).toMatchObject({
      estado: 'DEVUELTA',
      cerrada_por: secretaria.usuarioId,
      cerrada_por_derivacion_id: inversaId,
    });
    expect(despues.cerrada_en).toBeInstanceOf(Date);
    for (const campo of [
      'operacion_id',
      'area_origen_id',
      'area_destino_id',
      'responsable_id',
      'creada_en',
      'indicaciones',
      'finalidad',
      'recibida_en',
      'recibida_por',
    ]) {
      expect(despues[campo]).toEqual(antes[campo]);
    }

    // Una sola operación nueva, de tipo DEVOLUCION, con la derivación inversa y nada más.
    const operaciones = await e.filas(
      `SELECT o.tipo, o.usuario_id, (SELECT count(*)::int FROM derivacion.derivacion x
                                    WHERE x.operacion_id = o.id) AS derivaciones
       FROM derivacion.operacion o JOIN derivacion.derivacion d ON d.operacion_id = o.id
      WHERE d.id = $1`,
      [inversaId],
    );
    expect(operaciones).toEqual([
      { tipo: 'DEVOLUCION', usuario_id: secretaria.usuarioId, derivaciones: 1 },
    ]);
    const inversa = await fila(inversaId);
    expect(inversa).toMatchObject({
      es_devolucion: true,
      devuelve_id: derivacionId,
      deriva_desde_id: null,
      area_sugerida_id: null,
      estado: 'PENDIENTE_RECEPCION',
    });

    // Un solo evento de la devolución, con su actor y el motivo, y ninguno de derivación de más.
    const devueltos = await eventos('DERIVACION_DEVUELTA', ingreso.id);
    expect(devueltos).toHaveLength(1);
    expect(devueltos[0]).toMatchObject({
      actor_nombre_usuario: secretaria.nombreUsuario,
      actor_rol: 'USUARIO_AREA',
      detalle: {
        derivacionId,
        devolucionId: inversaId,
        motivo: 'Debe verlo Dirección.',
      },
    });
    expect(await eventos('EXPEDIENTE_DERIVADO', ingreso.id)).toHaveLength(1);

    // H4-E5: devolver es un acto interno; el ingreso no cambia.
    expect(await marcasDelExpediente(ingreso.id)).toEqual(marcasAntes);
  },
);

test('H4-E2: sin motivo, o con uno en blanco, no se acepta y no queda nada', async () => {
  const { ingreso, derivacionId } = await enSecretaria(true);
  for (const motivo of ['', '   ', 'x'.repeat(2001)]) {
    const res = await devolver(secretaria, derivacionId, motivo);
    expect(res.status).toBe(400);
  }
  expect((await fila(derivacionId)).estado).toBe('RECIBIDA');
  expect(
    await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
  ).toHaveLength(1);
  expect(await eventos('DERIVACION_DEVUELTA', ingreso.id)).toHaveLength(0);
});

test('H4-E6: el que devuelve ve solo su actuación y el que recibe recupera el acceso (FR-026)', async () => {
  const { ingreso, derivacionId } = await enSecretaria(true);
  // Secretaría tiene acceso a los documentos antes de devolver…
  expect((await expedienteParaArea(secretaria, ingreso.id)).status).toBe(200);
  const res = await devolver(secretaria, derivacionId);
  expect(res.status).toBe(201);

  // …y lo pierde al instante: ni el detalle ni los documentos, también el de derivación.
  const detalle = await expedienteParaArea(secretaria, ingreso.id);
  expect(detalle.status).toBe(403);
  expect(detalle.body.codigo).toBe('SIN_DERIVACION_VIGENTE');
  expect(
    (await descargarDocumentoArea(secretaria, ingreso.id, ingreso.documentos.DIGITALIZADO!)).status,
  ).toBe(403);
  expect((await eventos('ACCESO_DENEGADO', ingreso.id)).length).toBeGreaterThanOrEqual(2);

  // Su actuación sí: la derivación suya, sin datos del administrado ni documento (FR-026).
  const propia = await verDerivacion(secretaria, derivacionId);
  expect(propia.status).toBe(200);
  expect(propia.body).toMatchObject({ estado: 'DEVUELTA', documento: null });
  expect(JSON.stringify(propia.body)).not.toMatch(/Luis|Huamán/);
  const enviados = await enviadosArea(secretaria, { codigo: ingreso.codigo });
  expect(enviados.body.elementos[0]).toMatchObject({
    esDevolucion: true,
    estado: 'PENDIENTE_RECEPCION',
  });
});

test('H4-E3 y D6: Mesa de Partes ve la devolución, la confirma, descarga y vuelve a derivar', async () => {
  const { ingreso, derivacionId } = await enSecretaria(false);
  const documento = ingreso.documentos.DIGITALIZADO!;

  // Antes de la devolución, el ingreso ya derivado no deja descargar (D6).
  const antes = await descargarDocumento(e.operador, ingreso.id, documento);
  expect(antes.status).toBe(403);
  expect(antes.body.codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
  expect((await prepararDerivacion(e.operador, ingreso.id)).body).toMatchObject({
    puedeDerivar: false,
    motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO',
  });

  const res = await devolver(secretaria, derivacionId, 'Es de otra oficina.');
  const devolucionId = res.body.derivaciones[0].id as string;

  // Con la devolución pendiente: la ve en su bandeja y descarga; aún no puede derivar.
  const bandeja = await bandejaArea(e.operador, { codigo: ingreso.codigo });
  expect(bandeja.body.elementos).toHaveLength(1);
  expect(bandeja.body.elementos[0]).toMatchObject({
    id: devolucionId,
    esDevolucion: true,
    indicaciones: 'Es de otra oficina.',
    estado: 'PENDIENTE_RECEPCION',
  });
  expect((await descargarDocumento(e.operador, ingreso.id, documento)).status).toBe(200);
  expect((await detalleExpediente(e.operador, ingreso.id)).body.documentosDisponibles).toBe(true);
  expect((await prepararDerivacion(e.operador, ingreso.id)).body).toMatchObject({
    puedeDerivar: false,
    motivoNoPuede: 'RECEPCION_NO_CONFIRMADA',
  });
  const pronto = await derivarDesde(e.operador, ingreso.id, devolucionId, {
    areaId: areaDireccion,
  });
  expect(pronto.status).toBe(409);
  expect(pronto.body.codigo).toBe('RECEPCION_NO_CONFIRMADA');

  // Confirmada, sigue en su bandeja por defecto y puede derivar con el área del tipo sugerida.
  expect((await confirmarRecepcion(e.operador, devolucionId)).status).toBe(200);
  expect(
    (await bandejaArea(e.operador, { codigo: ingreso.codigo })).body.elementos.map(
      (d: { id: string }) => d.id,
    ),
  ).toEqual([devolucionId]);
  const prep = await prepararDerivacion(e.operador, ingreso.id);
  expect(prep.body).toMatchObject({
    puedeDerivar: true,
    desdeDerivacionId: devolucionId,
    esIngreso: false,
    revisionPendiente: false,
  });
  expect(prep.body.areasActivas.map((a: { id: string }) => a.id)).not.toContain(areaMesa);

  const marcas = await marcasDelExpediente(ingreso.id);
  const nueva = await derivarDesde(e.operador, ingreso.id, devolucionId, {
    areaId: areaDireccion,
    indicaciones: 'Esta vez, a Dirección.',
  });
  expect(nueva.status).toBe(201);
  expect(nueva.body.cerrada).toMatchObject({ id: devolucionId, estado: 'DERIVADA' });
  expect(nueva.body.derivaciones[0]).toMatchObject({
    areaOrigen: { id: areaMesa },
    areaDestino: { id: areaDireccion },
    derivaDesdeId: devolucionId,
    esDevolucion: false,
  });
  expect(await fila(devolucionId)).toMatchObject({
    estado: 'DERIVADA',
    cerrada_por: e.operador.usuarioId,
    cerrada_por_derivacion_id: nueva.body.derivaciones[0].id,
  });
  // Es del ingreso: ni la revisión ni la marca de derivado se vuelven a tocar.
  expect(await marcasDelExpediente(ingreso.id)).toEqual(marcas);

  // Y los documentos vuelven a no estar disponibles para Mesa de Partes (D6).
  const despues = await descargarDocumento(e.operador, ingreso.id, documento);
  expect(despues.status).toBe(403);
  expect(despues.body.codigo).toBe('DOCUMENTOS_NO_DISPONIBLES');
  expect((await expedienteParaArea(direccion, ingreso.id)).status).toBe(200);
  // Mesa de Partes sigue viendo siempre datos y recorrido.
  expect((await detalleExpediente(e.operador, ingreso.id)).body.datosAdministrado).toBeDefined();
  const recorrido = await recorridoExpediente(e.operador, ingreso.id);
  expect(recorrido.body.completo).toBe(true);
  expect(recorrido.body.derivaciones.map((d: { esDevolucion: boolean }) => d.esDevolucion)).toEqual(
    [false, true, false],
  );
});

test('FR-010: una devolución recibida de conocimiento sigue en la bandeja por defecto de Mesa de Partes', async () => {
  const { ingreso, derivacionId } = await enSecretaria(true, 'CONOCIMIENTO');
  const res = await devolver(secretaria, derivacionId, 'No es para nosotros.');
  const devolucionId = res.body.derivaciones[0].id as string;
  expect(res.body.derivaciones[0].finalidad).toBe('CONOCIMIENTO');
  expect((await confirmarRecepcion(e.operador, devolucionId)).status).toBe(200);
  const lista = await bandejaArea(e.operador, { codigo: ingreso.codigo });
  expect(lista.body.elementos.map((d: { id: string }) => d.id)).toEqual([devolucionId]);
  // Y puede volver a derivarla, cerrándola como DERIVADA aunque sea de conocimiento (FR-018).
  const nueva = await derivarDesde(e.operador, ingreso.id, devolucionId, { areaId: areaDireccion });
  expect(nueva.status).toBe(201);
  expect((await fila(devolucionId)).estado).toBe('DERIVADA');
  expect((await bandejaArea(e.operador, { codigo: ingreso.codigo })).body.elementos).toHaveLength(
    0,
  );
});

test('Las devoluciones de otras áreas solo están por defecto mientras pidan acción (FR-010)', async () => {
  // Dirección devuelve a Secretaría una de atención: pendiente, y recibida sigue por la regla común.
  const { ingreso, derivacionId } = await enSecretaria(true);
  const adelante = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaDireccion,
  });
  const enDireccion = adelante.body.derivaciones[0].id as string;
  const dev = await devolver(direccion, enDireccion, 'Falta un dato.');
  expect(dev.status).toBe(201);
  const devolucionId = dev.body.derivaciones[0].id as string;
  expect((await confirmarRecepcion(secretaria, devolucionId)).status).toBe(200);
  expect(
    (await bandejaArea(secretaria, { codigo: ingreso.codigo })).body.elementos.map(
      (d: { id: string }) => d.id,
    ),
  ).toEqual([devolucionId]);
  // Secretaría recupera el acceso a los documentos (H4-E6) y la puede derivar de nuevo.
  expect((await expedienteParaArea(secretaria, ingreso.id)).status).toBe(200);
  expect((await expedienteParaArea(direccion, ingreso.id)).status).toBe(403);
  const otra = await derivarDesde(secretaria, ingreso.id, devolucionId, { areaId: areaDireccion });
  expect(otra.status).toBe(201);
  expect((await fila(devolucionId)).estado).toBe('DERIVADA');
});

test('H4-E4: no hay límite de devoluciones y el historial las conserva todas', async () => {
  const { ingreso, derivacionId } = await enSecretaria(true);
  const adelante = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaDireccion,
  });
  let actual = adelante.body.derivaciones[0].id as string;
  let quien: SesionDePersonal = direccion;
  let otro: SesionDePersonal = secretaria;
  for (let vuelta = 0; vuelta < 4; vuelta += 1) {
    const res = await devolver(quien, actual, `Vuelta ${vuelta}`);
    expect(res.status).toBe(201);
    actual = res.body.derivaciones[0].id as string;
    [quien, otro] = [otro, quien];
  }
  expect(
    await e.filas(
      'SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1 AND es_devolucion',
      [ingreso.id],
    ),
  ).toHaveLength(4);
  expect(await eventos('DERIVACION_DEVUELTA', ingreso.id)).toHaveLength(4);
  const recorrido = await recorridoExpediente(e.operador, ingreso.id);
  expect(recorrido.body.derivaciones).toHaveLength(6);
});

test('D10: Mesa de Partes no devuelve, y si se fuerza la API responde 409 sin cambios', async () => {
  const { ingreso, derivacionId } = await enSecretaria(true);
  const dev = await devolver(secretaria, derivacionId);
  const devolucionId = dev.body.derivaciones[0].id as string;
  const res = await devolver(e.operador, devolucionId, 'Intento.');
  expect(res.status).toBe(409);
  expect(res.body.codigo).toBe('MESA_PARTES_NO_DEVUELVE');
  expect((await fila(devolucionId)).estado).toBe('PENDIENTE_RECEPCION');
  expect(await eventos('DERIVACION_DEVUELTA', ingreso.id)).toHaveLength(1);
});

test('D16: no se devuelve a un área desactivada y no queda nada', async () => {
  // Mesa de Partes → Secretaría → Dirección; Secretaría ya derivó todo lo suyo y se desactiva.
  const { ingreso, derivacionId } = await enSecretaria(true);
  const adelante = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaDireccion,
  });
  const enDireccion = adelante.body.derivaciones[0].id as string;
  await e.base.superusuario.query(
    `UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1`,
    [areaSecretaria],
  );
  try {
    const res = await devolver(direccion, enDireccion, 'Que lo vea Secretaría.');
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('AREA_INACTIVA');
    expect((await fila(enDireccion)).estado).toBe('PENDIENTE_RECEPCION');
    expect(
      await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
    ).toHaveLength(2);
    expect(await eventos('DERIVACION_DEVUELTA', ingreso.id)).toHaveLength(0);
    // Dirección sí puede confirmar la recepción y derivar a otra área (spec, caso límite).
    expect((await confirmarRecepcion(direccion, enDireccion)).status).toBe(200);
  } finally {
    await e.base.superusuario.query(
      `UPDATE administracion.area SET estado = 'ACTIVA' WHERE id = $1`,
      [areaSecretaria],
    );
  }
});

test('otra área no devuelve (403 NO_ES_AREA_DESTINO) y queda ACCESO_DENEGADO', async () => {
  const { ingreso, derivacionId } = await enSecretaria(false);
  const intruso = await e.personalDe(await crearArea(e.base, 'Oficina ajena de prueba US4'));
  for (const quien of [intruso, direccion]) {
    const res = await devolver(quien, derivacionId);
    expect(res.status).toBe(403);
  }
  expect((await fila(derivacionId)).estado).toBe('PENDIENTE_RECEPCION');
  const denegados = await eventos('ACCESO_DENEGADO', ingreso.id);
  expect(denegados).toHaveLength(2);
  expect(denegados.every((d) => d.detalle.motivo === 'NO_ES_AREA_DESTINO')).toBe(true);
  expect((await devolver(secretaria, randomUUID())).status).toBe(404);
});

test('una derivación ya devuelta o derivada responde 409 con el estado actual', async () => {
  const { derivacionId } = await enSecretaria(true);
  expect((await devolver(secretaria, derivacionId)).status).toBe(201);
  const otra = await devolver(secretaria, derivacionId);
  expect(otra.status).toBe(409);
  expect(otra.body).toMatchObject({ codigo: 'DERIVACION_CAMBIO_ESTADO', estadoActual: 'DEVUELTA' });
});

test('la misma Idempotency-Key no devuelve dos veces (200 con lo ya registrado)', async () => {
  const { ingreso, derivacionId } = await enSecretaria(false);
  const clave = randomUUID();
  const primera = await devolver(secretaria, derivacionId, 'Una vez.', clave);
  const segunda = await devolver(secretaria, derivacionId, 'Una vez.', clave);
  expect(primera.status).toBe(201);
  expect(segunda.status).toBe(200);
  expect(segunda.body.operacionId).toBe(primera.body.operacionId);
  expect(segunda.body.derivaciones[0].id).toBe(primera.body.derivaciones[0].id);
  expect(segunda.body.cerrada).toMatchObject({ id: derivacionId, estado: 'DEVUELTA' });
  expect(
    await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
  ).toHaveLength(2);
  expect(await eventos('DERIVACION_DEVUELTA', ingreso.id)).toHaveLength(1);
});
