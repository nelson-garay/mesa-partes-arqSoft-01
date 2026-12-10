// T195 a T197 — Pruebas de seguridad de la derivación contra Postgres (003; checklist de
// seguridad, hallazgos B3, B4 y B5):
//   - FR-008: derivar no altera lo que presentó el administrado, el código, las fechas ni los
//     documentos;
//   - CSRF: una escritura de derivación sin `X-Requested-With: mesa-partes` y `Origin` correcto se
//     rechaza con 403 y no deja nada registrado;
//   - los eventos de derivación guardados no llevan datos personales.
// Necesitan Docker (Postgres, Redis y Mailpit reales): escritas completas, SIN EJECUTAR.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual, type IngresoVirtual } from '../soporte/ingreso-virtual.js';
import {
  API_DERIVACION,
  confirmarRecepcion,
  conSesion,
  crearArea,
  derivar,
  derivarDesde,
  devolver,
  sesionDe,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let areaA: string;
let areaB: string;
let personalA: SesionDePersonal;
let personalB: SesionDePersonal;

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;
const presentar = () =>
  presentarVirtual(
    { app: sistema.app, mailpit },
    tipo.tipoId,
    `seguridad.${randomUUID().slice(0, 8)}@correo.pe`,
  );

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  mailpit = await iniciarMailpit();
  sistema = await iniciarAplicacionDePruebas(
    base,
    {
      SMTP_SERVIDOR: mailpit.smtp.servidor,
      SMTP_PUERTO: String(mailpit.smtp.puerto),
      CORREO_REMITENTE: 'mesa-partes@pruebas.local',
      AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS,
    },
    { tareas: true },
  );
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  areaA = await crearArea(base);
  areaB = await crearArea(base);
  personalA = await sesionDe(base, sistema.app, 'USUARIO_AREA', areaA);
  personalB = await sesionDe(base, sistema.app, 'USUARIO_AREA', areaB);
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

/** Lo que presentó el administrado: expediente (sin las marcas que Derivación sí fija), datos y documentos. */
async function fotoDelExpediente(id: string) {
  const [expediente] = await filas(
    `SELECT to_jsonb(e) - 'revisado_en' - 'revisado_por' - 'derivado_en' - 'derivado_por' AS datos
       FROM recepcion.expediente e WHERE e.id = $1`,
    [id],
  );
  const administrado = await filas(
    'SELECT to_jsonb(a) AS datos FROM recepcion.administrado a WHERE a.expediente_id = $1',
    [id],
  );
  const documentos = await filas(
    'SELECT to_jsonb(d) AS datos FROM recepcion.documento d WHERE d.expediente_id = $1 ORDER BY d.id',
    [id],
  );
  return { expediente, administrado, documentos };
}

describe('FR-008: derivar no altera lo presentado por el administrado', () => {
  test('el expediente, el administrado y los documentos quedan idénticos tras todo el ciclo', async () => {
    const ingreso = await presentar();
    const antes = await fotoDelExpediente(ingreso.id);
    expect(antes.administrado).toHaveLength(1);
    expect(antes.documentos.length).toBeGreaterThan(0);

    // Derivar el ingreso, confirmar, derivar entre áreas y devolver: las cuatro historias.
    const r1 = await derivar(operador, ingreso.id, { areaId: areaA });
    expect(r1.status).toBe(201);
    const idA = r1.body.derivaciones[0].id as string;
    expect((await confirmarRecepcion(personalA, idA)).status).toBe(200);
    const r2 = await derivarDesde(personalA, ingreso.id, idA, { areaId: areaB });
    expect(r2.status).toBe(201);
    const idB = r2.body.derivaciones[0].id as string;
    expect((await devolver(personalB, idB, 'No corresponde.')).status).toBe(201);

    expect(await fotoDelExpediente(ingreso.id)).toEqual(antes);
  });

  test('lo único que Derivación fija en el expediente es la marca de revisado y de derivado', async () => {
    const ingreso = await presentar();
    const [antes] = await filas(
      'SELECT revisado_en, derivado_en FROM recepcion.expediente WHERE id = $1',
      [ingreso.id],
    );
    expect(antes).toEqual({ revisado_en: null, derivado_en: null });
    expect((await derivar(operador, ingreso.id, { areaId: areaA })).status).toBe(201);
    const [despues] = await filas(
      'SELECT revisado_en, derivado_en FROM recepcion.expediente WHERE id = $1',
      [ingreso.id],
    );
    expect(despues.revisado_en).toBeInstanceOf(Date);
    expect(despues.derivado_en).toBeInstanceOf(Date);
  });
});

describe('CSRF en las rutas de escritura de derivación', () => {
  const SIN_CABECERAS = {};
  const CASOS: Array<[string, Record<string, string>]> = [
    ['sin ninguna de las dos cabeceras', SIN_CABECERAS],
    ['sin Origin', { 'X-Requested-With': 'mesa-partes' }],
    ['sin X-Requested-With', { Origin: CSRF.Origin }],
    ['con un Origin ajeno', { 'X-Requested-With': 'mesa-partes', Origin: 'https://ajeno.example' }],
  ];

  test.each(CASOS)(
    'derivar %s: 403 CSRF_RECHAZADO y no se registra nada',
    async (_n, cabeceras) => {
      const ingreso = await presentar();
      const res = await conSesion(
        operador,
        request(operador.app).post(`${API_DERIVACION}/expedientes/${ingreso.id}/derivaciones`),
      )
        .set({ 'Idempotency-Key': randomUUID(), ...cabeceras })
        .send({ destinos: [{ areaId: areaA, finalidad: 'ATENCION', indicaciones: 'Atender.' }] });
      expect(res.status).toBe(403);
      expect(res.body.codigo).toBe('CSRF_RECHAZADO');
      expect(
        await filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
      ).toHaveLength(0);
      const [e] = await filas('SELECT derivado_en FROM recepcion.expediente WHERE id = $1', [
        ingreso.id,
      ]);
      expect(e.derivado_en).toBeNull();
    },
  );

  test.each(CASOS)('confirmar %s: 403 y la derivación sigue pendiente', async (_n, cabeceras) => {
    const ingreso = await presentar();
    const r = await derivar(operador, ingreso.id, { areaId: areaA });
    const id = r.body.derivaciones[0].id as string;
    const res = await conSesion(
      personalA,
      request(personalA.app).post(`${API_DERIVACION}/derivaciones/${id}/recepcion`),
    )
      .set(cabeceras)
      .send();
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('CSRF_RECHAZADO');
    const [d] = await filas('SELECT estado FROM derivacion.derivacion WHERE id = $1', [id]);
    expect(d.estado).toBe('PENDIENTE_RECEPCION');
  });

  test.each(CASOS)('devolver %s: 403 y no se devuelve nada', async (_n, cabeceras) => {
    const ingreso = await presentar();
    const r = await derivar(operador, ingreso.id, { areaId: areaA });
    const id = r.body.derivaciones[0].id as string;
    const res = await conSesion(
      personalA,
      request(personalA.app).post(`${API_DERIVACION}/derivaciones/${id}/devolucion`),
    )
      .set({ 'Idempotency-Key': randomUUID(), ...cabeceras })
      .send({ motivo: 'No corresponde.' });
    expect(res.status).toBe(403);
    expect(res.body.codigo).toBe('CSRF_RECHAZADO');
    expect(
      await filas('SELECT 1 FROM derivacion.derivacion WHERE expediente_id = $1', [ingreso.id]),
    ).toHaveLength(1);
  });
});

describe('los eventos de derivación guardados no llevan datos personales', () => {
  const CLAVES: Record<string, readonly string[]> = {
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
  const ACCIONES = Object.keys(CLAVES);

  test('claves permitidas, sin texto libre (salvo el motivo) y sin datos del administrado', async () => {
    const ingreso: IngresoVirtual = await presentar();
    const r1 = await derivar(operador, ingreso.id, { areaId: areaA });
    const idA = r1.body.derivaciones[0].id as string;
    await confirmarRecepcion(personalA, idA);
    // Un intento denegado: el personal de la otra área no recibió el expediente.
    await derivarDesde(personalB, ingreso.id, idA, { areaId: areaA });
    const r2 = await derivarDesde(personalA, ingreso.id, idA, { areaId: areaB });
    await devolver(personalB, r2.body.derivaciones[0].id as string, 'No corresponde.');

    const eventos = await filas(
      `SELECT accion, detalle, entidad_etiqueta FROM historial.evento
        WHERE entidad_id = $1 AND accion = ANY($2)`,
      [ingreso.id, ACCIONES],
    );
    expect(new Set(eventos.map((e) => e.accion))).toEqual(
      new Set(['INGRESO_REVISADO', ...ACCIONES.filter((a) => a !== 'INGRESO_REVISADO')]),
    );

    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const CODIGO = /^[A-Z_]+$/;
    const FECHA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
    const sinTexto = (v: unknown): boolean =>
      v === null ||
      typeof v === 'number' ||
      typeof v === 'boolean' ||
      (typeof v === 'string' && (UUID.test(v) || CODIGO.test(v) || FECHA_ISO.test(v))) ||
      (Array.isArray(v) && v.every(sinTexto)) ||
      (typeof v === 'object' && Object.values(v).every(sinTexto));

    for (const e of eventos) {
      const detalle = (e.detalle ?? {}) as Record<string, unknown>;
      for (const [clave, valor] of Object.entries(detalle)) {
        expect({ accion: e.accion, clave, permitida: CLAVES[e.accion]!.includes(clave) }).toEqual({
          accion: e.accion,
          clave,
          permitida: true,
        });
        if (e.accion === 'DERIVACION_DEVUELTA' && clave === 'motivo') continue;
        expect({ accion: e.accion, clave, sinTexto: sinTexto(valor) }).toEqual({
          accion: e.accion,
          clave,
          sinTexto: true,
        });
      }
    }

    const texto = JSON.stringify(eventos);
    for (const dato of [ingreso.correo, 'Quispe', '12345678', 'Para su atención.']) {
      expect(texto).not.toContain(dato);
    }
  });
});
