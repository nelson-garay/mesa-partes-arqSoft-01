// T040 — Derivación del ingreso contra Postgres (003, historia 1; H1-E1 a H1-E6): preparación,
// registro con todos sus datos, revisión automática, marca de derivado, área sugerida y eventos
// sin datos del administrado.
import { randomUUID } from 'node:crypto';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../soporte/catalogo.js';
import { iniciarMailpit, type MailpitDePruebas } from '../soporte/correo.js';
import { presentarVirtual, type IngresoVirtual } from '../soporte/ingreso-virtual.js';
import {
  areaDe,
  crearArea,
  derivar,
  prepararDerivacion,
  sesionDe,
  type SesionDePersonal,
} from '../soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../soporte/portal.js';

let base: BaseDePruebas;
let mailpit: MailpitDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let otraArea: string;

const filas = async (sql: string, parametros: unknown[] = []) =>
  (await base.superusuario.query(sql, parametros)).rows;
const presentar = () =>
  presentarVirtual(
    { app: sistema.app, mailpit },
    tipo.tipoId,
    `ingreso.${randomUUID().slice(0, 8)}@correo.pe`,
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
  otraArea = await crearArea(base);
});
afterAll(async () => {
  await sistema?.cerrar();
  await mailpit?.detener();
  await base?.cerrar();
});

describe('derivar el ingreso', () => {
  let ingreso: IngresoVirtual;

  beforeAll(async () => {
    ingreso = await presentar();
  });

  test('la preparación sugiere el área congelada y avisa que falta revisar', async () => {
    const res = await prepararDerivacion(operador, ingreso.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      expedienteId: ingreso.id,
      codigo: ingreso.codigo,
      puedeDerivar: true,
      motivoNoPuede: null,
      esIngreso: true,
      revisionPendiente: true,
      areaSugerida: { id: tipo.areaId },
      avisoSugerencia: null,
      admiteVariosDestinos: false,
    });
    const areas = res.body.areasActivas as Array<{ id: string; personalActivo: number }>;
    expect(areas.map((a) => a.id)).toEqual(expect.arrayContaining([tipo.areaId, otraArea]));
    expect(areas.find((a) => a.id === otraArea)!.personalActivo).toBe(0);
    // Consultar la preparación no revisa ni deja eventos de derivación.
    const [e] = await filas('SELECT revisado_en FROM recepcion.expediente WHERE id = $1', [
      ingreso.id,
    ]);
    expect(e.revisado_en).toBeNull();
  });

  test('registra todos los datos, revisa, marca derivado y deja los dos eventos', async () => {
    const res = await derivar(operador, ingreso.id, {
      areaId: otraArea,
      finalidad: 'CONOCIMIENTO',
      indicaciones: '  Para su conocimiento.  ',
    });
    expect(res.status).toBe(201);
    const origen = await areaDe(base, operador.usuarioId);

    const [d] = await filas('SELECT * FROM derivacion.derivacion WHERE expediente_id = $1', [
      ingreso.id,
    ]);
    expect(d).toMatchObject({
      expediente_codigo: ingreso.codigo,
      area_origen_id: origen,
      area_destino_id: otraArea,
      area_sugerida_id: tipo.areaId,
      responsable_id: operador.usuarioId,
      responsable_rol: 'OPERADOR_MESA_PARTES',
      responsable_area_id: origen,
      indicaciones: 'Para su conocimiento.',
      finalidad: 'CONOCIMIENTO',
      estado: 'PENDIENTE_RECEPCION',
      es_devolucion: false,
    });
    expect(d.creada_en).toBeInstanceOf(Date);

    const [e] = await filas(
      'SELECT revisado_por, derivado_en, derivado_por FROM recepcion.expediente WHERE id = $1',
      [ingreso.id],
    );
    expect(e).toMatchObject({ revisado_por: operador.usuarioId, derivado_por: operador.usuarioId });
    expect(e.derivado_en).toBeInstanceOf(Date);

    const eventos = await filas(
      `SELECT accion, actor_id, detalle FROM historial.evento
        WHERE entidad_id = $1 AND accion IN ('INGRESO_REVISADO', 'EXPEDIENTE_DERIVADO')
        ORDER BY accion DESC`,
      [ingreso.id],
    );
    expect(eventos.map((x) => x.accion)).toEqual(['INGRESO_REVISADO', 'EXPEDIENTE_DERIVADO']);
    expect(eventos.every((x) => x.actor_id === operador.usuarioId)).toBe(true);
    expect(eventos[1]!.detalle).toMatchObject({
      derivacionId: d.id,
      areaOrigenId: origen,
      areaDestinoId: otraArea,
      areaSugeridaId: tipo.areaId,
      finalidad: 'CONOCIMIENTO',
    });
    // Sin datos del administrado.
    const texto = JSON.stringify(eventos);
    expect(texto).not.toContain(ingreso.correo);
    expect(texto).not.toContain('Quispe');
    expect(texto).not.toContain('12345678');
  });

  test('después ya no se puede derivar como ingreso', async () => {
    const res = await derivar(operador, ingreso.id, { areaId: tipo.areaId });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_YA_DERIVADO');
    const prep = await prepararDerivacion(operador, ingreso.id);
    expect(prep.body).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO',
    });
  });
});

describe('reglas', () => {
  test('un área desactivada no se sugiere ni se acepta', async () => {
    const otroTipo = await crearTipoDePrueba(base, { costo: '0' });
    const ingreso = await presentarVirtual(
      { app: sistema.app, mailpit },
      otroTipo.tipoId,
      'inactiva@correo.pe',
    );
    await base.superusuario.query(
      `UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1`,
      [otroTipo.areaId],
    );
    const prep = await prepararDerivacion(operador, ingreso.id);
    expect(prep.body).toMatchObject({
      areaSugerida: null,
      avisoSugerencia: 'AREA_SUGERIDA_INACTIVA',
    });
    const res = await derivar(operador, ingreso.id, { areaId: otroTipo.areaId });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('AREA_INACTIVA');
    const [e] = await filas(
      'SELECT revisado_en, derivado_en FROM recepcion.expediente WHERE id = $1',
      [ingreso.id],
    );
    expect(e).toMatchObject({ revisado_en: null, derivado_en: null });
  });

  test('no se deriva al área de origen', async () => {
    const ingreso = await presentar();
    const res = await derivar(operador, ingreso.id, {
      areaId: await areaDe(base, operador.usuarioId),
    });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('AREA_DESTINO_IGUAL_ORIGEN');
  });
});
