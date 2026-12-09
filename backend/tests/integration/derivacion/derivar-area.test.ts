// T111 — Derivar desde un área contra Postgres (003, historia 3; H3-E1 a H3-E7, FR-001, FR-018,
// FR-026, ADR-015): una sola operación, datos intactos, DERIVADA, y el acceso se pierde al instante.
import {
  confirmarRecepcion,
  crearArea,
  derivar,
  derivarDesde,
  descargarDocumentoArea,
  descargarDocumentoDerivacion,
  expedienteParaArea,
  prepararDerivacion,
  subirAdjuntoDerivacion,
  verDerivacion,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let areaSecretaria: string;
let areaDireccion: string;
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

/** El ingreso derivado a Secretaría para atención, con su recepción confirmada. */
async function recibidoPorSecretaria() {
  const ingreso = await e.ingresoRegistrado();
  const documento = await subirAdjuntoDerivacion(e.operador, await pdfValido('proveído'));
  const { derivacionId, operacionId } = await e.derivarA(ingreso.id, areaSecretaria, 'ATENCION', {
    documentoTemporalId: documento.body.id,
  });
  expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);
  return { ingreso, derivacionId, operacionId };
}

beforeAll(async () => {
  e = await iniciarEscenario();
  areaSecretaria = await crearArea(e.base, 'Oficina Académica de prueba US3');
  areaDireccion = await crearArea(e.base, 'Oficina Directiva de prueba US3');
  secretaria = await e.personalDe(areaSecretaria);
  direccion = await e.personalDe(areaDireccion, 'DIRECCION_GENERAL');
});
afterAll(async () => {
  await e?.cerrar();
});

test('H3-E1: deriva a otra área para atención en una sola operación y la propia queda DERIVADA', async () => {
  const { ingreso, derivacionId } = await recibidoPorSecretaria();
  const antes = await fila(derivacionId);
  const [expedienteAntes] = await e.filas(
    'SELECT derivado_en, derivado_por, revisado_en FROM recepcion.expediente WHERE id = $1',
    [ingreso.id],
  );

  const prep = await prepararDerivacion(secretaria, ingreso.id);
  expect(prep.body).toMatchObject({
    puedeDerivar: true,
    desdeDerivacionId: derivacionId,
    esIngreso: false,
    revisionPendiente: false,
    areaSugerida: null,
  });

  const res = await derivarDesde(
    secretaria,
    ingreso.id,
    derivacionId,
    { areaId: areaDireccion, indicaciones: 'Requiere su aprobación.' },
    {},
  );
  expect(res.status).toBe(201);
  const nuevaId = res.body.derivaciones[0].id as string;
  expect(res.body.derivaciones).toHaveLength(1);
  expect(res.body.derivaciones[0]).toMatchObject({
    areaOrigen: { id: areaSecretaria },
    areaDestino: { id: areaDireccion },
    derivaDesdeId: derivacionId,
    estado: 'PENDIENTE_RECEPCION',
    responsable: { nombreUsuario: secretaria.nombreUsuario, rol: 'USUARIO_AREA' },
  });
  expect(res.body.cerrada).toMatchObject({ id: derivacionId, estado: 'DERIVADA' });

  // La nueva es de la misma operación que ninguna otra, y la anterior queda cerrada por ella.
  const despues = await fila(derivacionId);
  expect(despues).toMatchObject({
    estado: 'DERIVADA',
    cerrada_por: secretaria.usuarioId,
    cerrada_por_derivacion_id: nuevaId,
  });
  expect(despues.cerrada_en).toBeInstanceOf(Date);
  // H3-E1 y FR-006: sus datos no cambian, solo el estado y el cierre.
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
  const operaciones = await e.filas(
    `SELECT o.tipo FROM derivacion.operacion o JOIN derivacion.derivacion d ON d.operacion_id = o.id
      WHERE d.id = $1`,
    [nuevaId],
  );
  expect(operaciones).toEqual([{ tipo: 'DERIVACION' }]);

  // La marca de derivado y la revisión son del ingreso: no se tocan.
  const [expedienteDespues] = await e.filas(
    'SELECT derivado_en, derivado_por, revisado_en FROM recepcion.expediente WHERE id = $1',
    [ingreso.id],
  );
  expect(expedienteDespues).toEqual(expedienteAntes);

  // Un solo evento por la derivación nueva, con su actor, que dice qué cerró.
  const derivados = await eventos('EXPEDIENTE_DERIVADO', ingreso.id);
  expect(derivados).toHaveLength(2);
  expect(derivados[1]).toMatchObject({
    actor_nombre_usuario: secretaria.nombreUsuario,
    actor_rol: 'USUARIO_AREA',
    detalle: {
      derivacionId: nuevaId,
      areaOrigenId: areaSecretaria,
      areaDestinoId: areaDireccion,
      cierraDerivacionId: derivacionId,
    },
  });
  expect(JSON.stringify(derivados[1]!.detalle)).not.toMatch(/Luis|Huamán/);
});

test('H3-E6: derivar solo para conocimiento no cierra la derivación del área', async () => {
  const { ingreso, derivacionId } = await recibidoPorSecretaria();
  const res = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaDireccion,
    finalidad: 'CONOCIMIENTO',
    indicaciones: 'Para su conocimiento.',
  });
  expect(res.status).toBe(201);
  expect(res.body.cerrada).toBeNull();
  expect((await fila(derivacionId)).estado).toBe('RECIBIDA');
  expect((await expedienteParaArea(secretaria, ingreso.id)).status).toBe(200);
  const [evento] = (await eventos('EXPEDIENTE_DERIVADO', ingreso.id)).slice(-1);
  expect(evento!.detalle).toMatchObject({ cierraDerivacionId: null, finalidad: 'CONOCIMIENTO' });
});

test('H3-E2: con la recepción pendiente pide confirmarla y no registra nada', async () => {
  const ingreso = await e.ingresoRegistrado();
  const { derivacionId } = await e.derivarA(ingreso.id, areaSecretaria);
  const prep = await prepararDerivacion(secretaria, ingreso.id);
  expect(prep.body).toMatchObject({
    puedeDerivar: false,
    motivoNoPuede: 'RECEPCION_NO_CONFIRMADA',
  });
  const res = await derivarDesde(secretaria, ingreso.id, derivacionId, { areaId: areaDireccion });
  expect(res.status).toBe(409);
  expect(res.body.codigo).toBe('RECEPCION_NO_CONFIRMADA');
  expect(
    await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
  ).toHaveLength(1);
  expect((await fila(derivacionId)).estado).toBe('PENDIENTE_RECEPCION');
});

test('H3-E3: quien no recibió el expediente, incluida Dirección, no deriva y queda registrado', async () => {
  const ingreso = await e.ingresoRegistrado();
  const { derivacionId } = await e.derivarA(ingreso.id, areaSecretaria);
  expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);

  for (const intruso of [direccion, await e.personalDe(await crearArea(e.base))]) {
    const prep = await prepararDerivacion(intruso, ingreso.id);
    expect(prep.body).toMatchObject({ puedeDerivar: false, motivoNoPuede: 'SIN_PERMISO_DERIVAR' });
    const res = await derivarDesde(intruso, ingreso.id, derivacionId, { areaId: areaSecretaria });
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('SIN_PERMISO_DERIVAR');
    // Tampoco sirve inventar un id de derivación propio.
    const sin = await derivar(intruso, ingreso.id, { areaId: areaSecretaria });
    expect(sin.status).toBe(403);
  }
  const denegados = await eventos('ACCESO_DENEGADO', ingreso.id);
  expect(denegados).toHaveLength(4);
  expect(denegados.every((d) => d.detalle.motivo === 'SIN_PERMISO_DERIVAR')).toBe(true);
  expect(
    await e.filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
  ).toHaveLength(1);
  expect((await fila(derivacionId)).estado).toBe('RECIBIDA');
});

test('H3-E4 y H3-E5: ni a su propia área ni a una desactivada', async () => {
  const { ingreso, derivacionId } = await recibidoPorSecretaria();
  const propia = await derivarDesde(secretaria, ingreso.id, derivacionId, {
    areaId: areaSecretaria,
  });
  expect(propia.status).toBe(409);
  expect(propia.body.codigo).toBe('AREA_DESTINO_IGUAL_ORIGEN');

  const cerrada = await crearArea(e.base);
  await e.base.superusuario.query(
    `UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1`,
    [cerrada],
  );
  const prep = await prepararDerivacion(secretaria, ingreso.id);
  expect(prep.body.areasActivas.map((a: { id: string }) => a.id)).not.toContain(cerrada);
  expect(prep.body.areasActivas.map((a: { id: string }) => a.id)).not.toContain(areaSecretaria);
  const inactiva = await derivarDesde(secretaria, ingreso.id, derivacionId, { areaId: cerrada });
  expect(inactiva.status).toBe(409);
  expect(inactiva.body.codigo).toBe('AREA_INACTIVA');
  expect((await fila(derivacionId)).estado).toBe('RECIBIDA');
});

test('H3-E7: después de derivar, el área ve solo el registro de su actuación (FR-026)', async () => {
  const { ingreso, derivacionId, operacionId } = await recibidoPorSecretaria();
  const res = await derivarDesde(secretaria, ingreso.id, derivacionId, { areaId: areaDireccion });
  expect(res.status).toBe(201);

  const detalle = await expedienteParaArea(secretaria, ingreso.id);
  expect(detalle.status).toBe(403);
  expect(detalle.body.codigo).toBe('SIN_DERIVACION_VIGENTE');
  const documento = await descargarDocumentoArea(
    secretaria,
    ingreso.id,
    ingreso.documentos.DIGITALIZADO!,
  );
  expect(documento.status).toBe(403);
  const derivacionDoc = await descargarDocumentoDerivacion(secretaria, operacionId);
  expect(derivacionDoc.status).toBe(403);
  expect((await eventos('ACCESO_DENEGADO', ingreso.id)).length).toBeGreaterThanOrEqual(3);

  // El registro de su actuación sí: sin datos del administrado y sin documento de derivación.
  const propia = await verDerivacion(secretaria, derivacionId);
  expect(propia.status).toBe(200);
  expect(propia.body).toMatchObject({
    estado: 'DERIVADA',
    expedienteCodigo: ingreso.codigo,
    areaOrigen: { id: expect.any(String) },
    areaDestino: { id: areaSecretaria },
    cerrada: { porDerivacionId: res.body.derivaciones[0].id },
    documento: null,
  });
  expect(JSON.stringify(propia.body)).not.toMatch(/Luis|Huamán/);
  const nueva = await verDerivacion(secretaria, res.body.derivaciones[0].id);
  expect(nueva.status).toBe(200);

  // La nueva área sí accede a los documentos desde que la derivación existe.
  expect((await expedienteParaArea(direccion, ingreso.id)).status).toBe(200);
});

test('Dirección confirma lo que recibió y puede derivarlo a su vez (FR-001)', async () => {
  const { ingreso, derivacionId } = await recibidoPorSecretaria();
  const res = await derivarDesde(secretaria, ingreso.id, derivacionId, { areaId: areaDireccion });
  const nuevaId = res.body.derivaciones[0].id as string;
  expect((await confirmarRecepcion(direccion, nuevaId)).status).toBe(200);
  const unidad = await crearArea(e.base);
  const adelante = await derivarDesde(direccion, ingreso.id, nuevaId, { areaId: unidad });
  expect(adelante.status).toBe(201);
  expect((await fila(nuevaId)).estado).toBe('DERIVADA');
});
