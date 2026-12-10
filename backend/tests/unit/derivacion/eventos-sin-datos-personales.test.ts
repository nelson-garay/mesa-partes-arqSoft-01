// T196 — Los eventos de derivación no llevan datos personales (003; quickstart §3, checklist de
// seguridad, hallazgo B5). Se recorre el ciclo completo con los dobles (derivar con documento,
// confirmar, devolver, y un intento denegado) y se comprueba, para cada evento registrado:
//   1. que su `detalle` solo tenga claves de una lista cerrada por acción;
//   2. que ningún valor sea un texto libre, salvo el `motivo` de la devolución, que se guarda por
//      diseño (FR-028) y se advierte en pantalla;
//   3. que no aparezca ningún dato del administrado (nombres, documento, correo, teléfono).
// Si un evento nuevo añade una clave, esta prueba falla y obliga a decidir si es un dato personal.
import { ConfirmarRecepcionUseCase } from '../../../src/modules/derivacion/application/confirmar-recepcion.use-case.js';
import { DerivarExpedienteUseCase } from '../../../src/modules/derivacion/application/derivar-expediente.use-case.js';
import { DevolverDerivacionUseCase } from '../../../src/modules/derivacion/application/devolver-derivacion.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import {
  ADMINISTRATIVO,
  armarPuertos,
  detalleDelExpediente,
  EXPEDIENTE,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
  TEMPORAL,
  uow,
} from './dobles.js';

const POLITICA = {
  conocimientoConfirma: true,
  conocimientoDeriva: false,
  atencionSimultanea: false,
  clasesComunicacion: ['OFICIO', 'DOCUMENTO_EXTERNO'],
  exigeDocumentosCompletos: false,
};

/** Claves permitidas en el `detalle` de cada acción de la 003. */
const CLAVES_PERMITIDAS: Record<string, readonly string[]> = {
  EXPEDIENTE_DERIVADO: [
    'derivacionId',
    'operacionId',
    'areaOrigenId',
    'areaDestinoId',
    'finalidad',
    'areaSugeridaId',
    'cierraDerivacionId',
    'politica',
  ],
  DOCUMENTO_DERIVACION_INCORPORADO: ['operacionId', 'documentoId', 'huella'],
  DERIVACION_RECIBIDA: ['derivacionId', 'areaId'],
  DERIVACION_DEVUELTA: ['derivacionId', 'devolucionId', 'motivo'],
  // Según la ruta que deniega: derivación, documento u operación (ver `denegar(...)` en
  // `application/`). Son identificadores; `motivo` es el código del error.
  ACCESO_DENEGADO: ['motivo', 'derivacionId', 'documentoId', 'operacionId'],
  // Lo registra Recepción (`marcar-revisado.use-case.ts`): `revisadoEn` es una fecha ISO y
  // `origen` vale siempre 'DERIVACION' (fijo en `siFalta`); la revisión manual de la 002 no lo
  // lleva. Ninguna de las dos claves tiene datos del administrado. En jsonb las claves salen
  // ordenadas por largo, por eso se vio `origen` antes que `revisadoEn`.
  INGRESO_REVISADO: ['revisadoEn', 'origen'],
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HUELLA = /^[0-9a-f]{64}$/;
const CODIGO = /^[A-Z_]+$/;
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Los valores permitidos: identificadores, huellas, códigos en mayúsculas, números y booleanos. */
function esValorSinTextoLibre(v: unknown): boolean {
  if (v === null || typeof v === 'number' || typeof v === 'boolean') return true;
  if (typeof v === 'string')
    return UUID.test(v) || HUELLA.test(v) || CODIGO.test(v) || FECHA_ISO.test(v);
  if (Array.isArray(v)) return v.every(esValorSinTextoLibre);
  if (typeof v === 'object') return Object.values(v).every(esValorSinTextoLibre);
  return false;
}

async function recorrerElCiclo() {
  const p = armarPuertos();
  const derivar = new DerivarExpedienteUseCase({
    ...p,
    politica: new PoliticaDerivacion({ conocimientoDeriva: false, atencionSimultanea: false }),
    configuracion: POLITICA,
    uow,
    reloj,
  });
  const confirmar = new ConfirmarRecepcionUseCase({ ...p, uow, reloj });
  const devolver = new DevolverDerivacionUseCase({ ...p, uow, reloj });

  // Un intento denegado: el Administrativo no recibió el expediente.
  await derivar
    .ejecutar({
      expedienteId: EXPEDIENTE,
      usuario: ADMINISTRATIVO,
      claveIdempotencia: '0192f0c0-0000-7000-8000-00000000ee01',
      destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'Atender.' }],
    })
    .catch(() => undefined);

  const r = await derivar.ejecutar({
    expedienteId: EXPEDIENTE,
    usuario: OPERADOR,
    claveIdempotencia: '0192f0c0-0000-7000-8000-00000000ee02',
    destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'Atender.' }],
    documentoTemporalId: TEMPORAL,
  });
  const derivacionId = r.derivaciones[0]!.id;
  await confirmar.ejecutar({ derivacionId, usuario: SECRETARIO });
  await devolver.ejecutar({
    derivacionId,
    usuario: SECRETARIO,
    claveIdempotencia: '0192f0c0-0000-7000-8000-00000000ee03',
    motivo: 'No corresponde a Secretaría.',
  });
  return p.eventos;
}

interface Evento {
  accion: string;
  detalle: Record<string, unknown>;
}

/** Las claves del detalle que no están permitidas para su acción. */
const clavesNoPermitidas = (e: Evento): string[] =>
  Object.keys(e.detalle).filter((c) => !(CLAVES_PERMITIDAS[e.accion] ?? []).includes(c));

/** Las claves cuyo valor es texto libre (salvo el motivo de la devolución, que es por diseño). */
const clavesConTextoLibre = (e: Evento): string[] =>
  Object.entries(e.detalle)
    .filter(([c]) => !(e.accion === 'DERIVACION_DEVUELTA' && c === 'motivo'))
    .filter(([, v]) => !esValorSinTextoLibre(v))
    .map(([c]) => c);

describe('eventos de la derivación', () => {
  it('el ciclo completo registra las cinco acciones esperadas', async () => {
    const eventos = await recorrerElCiclo();
    expect(new Set(eventos.map((e) => e.accion))).toEqual(
      new Set([
        'ACCESO_DENEGADO',
        'EXPEDIENTE_DERIVADO',
        'DOCUMENTO_DERIVACION_INCORPORADO',
        'DERIVACION_RECIBIDA',
        'DERIVACION_DEVUELTA',
      ]),
    );
  });

  it('el detalle de cada evento solo tiene las claves permitidas de su acción', async () => {
    for (const e of await recorrerElCiclo()) {
      expect(CLAVES_PERMITIDAS[e.accion]).toBeDefined();
      expect({ accion: e.accion, claves: clavesNoPermitidas(e) }).toEqual({
        accion: e.accion,
        claves: [],
      });
    }
  });

  it('ningún valor es texto libre, salvo el motivo de la devolución (FR-028)', async () => {
    for (const e of await recorrerElCiclo()) {
      expect({ accion: e.accion, claves: clavesConTextoLibre(e) }).toEqual({
        accion: e.accion,
        claves: [],
      });
    }
  });

  it('la etiqueta de la entidad es el código del expediente, no un dato del administrado', async () => {
    for (const e of await recorrerElCiclo()) {
      expect(e.entidad).toEqual({
        tipo: 'EXPEDIENTE',
        id: EXPEDIENTE,
        etiqueta: 'EXP-2026-000001',
      });
    }
  });

  it('no aparece ningún dato del administrado ni las indicaciones en ningún evento', async () => {
    const { administrado } = detalleDelExpediente();
    const prohibidos = [
      administrado.numeroDocumento,
      administrado.nombres,
      administrado.apellidos,
      'Atender.', // las indicaciones de la derivación son texto libre y no van al evento
      '@', // ningún correo
    ];
    const texto = JSON.stringify(await recorrerElCiclo());
    for (const dato of prohibidos) expect(texto).not.toContain(dato);
  });

  it('la comprobación detecta un evento que filtra datos del administrado', () => {
    const filtrado: Evento = {
      accion: 'EXPEDIENTE_DERIVADO',
      detalle: {
        derivacionId: 'no-es-uuid',
        administrado: 'Ana Quispe 12345678',
        finalidad: 'ATENCION',
      },
    };
    expect(clavesNoPermitidas(filtrado)).toEqual(['administrado']);
    expect(clavesConTextoLibre(filtrado)).toEqual(['derivacionId', 'administrado']);
  });
});
