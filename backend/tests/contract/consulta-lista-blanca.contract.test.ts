// T046 — Lista blanca (005, research D6; FR-014, SC-007; hallazgos b, h, i de 003): se siembra un
// expediente con nombres de personal, motivo e indicaciones de una devolución, voucher, documentos
// presentados, documento de identidad y correo; NINGUNO aparece en la consulta ni en el recorrido.
import { devolver } from '../integration/soporte/personal.js';
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
} from '../integration/consulta/soporte.js';

const INDICACIONES = 'INDICACIONES-RESERVADAS-Q1';
const MOTIVO = 'MOTIVO-DE-DEVOLUCION-Q2';
const CORREO = 'datos.privados@correo.pe';
const DOCUMENTO_IDENTIDAD = '45678912';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

function noContiene(texto: string, prohibidos: string[]) {
  for (const p of prohibidos) expect(texto).not.toContain(p);
}

test('una devolución no filtra motivo, indicaciones, personal, identidad ni correo', async () => {
  const ingreso = await e.ingreso({ correo: CORREO });
  const derivacionId = await e.derivarYRecibir(ingreso.id, INDICACIONES);
  expect((await devolver(e.secretaria, derivacionId, MOTIVO)).status).toBe(201);

  const res = await e.consultar(ingreso);
  expect(res.status).toBe(200);
  const texto = JSON.stringify(res.body);
  noContiene(texto, [
    INDICACIONES,
    MOTIVO,
    CORREO,
    DOCUMENTO_IDENTIDAD,
    'Huamán',
    'Luis',
    e.operador.nombreUsuario,
    e.secretaria.nombreUsuario,
    e.operador.usuarioId,
    e.secretaria.usuarioId,
    'escaneo.pdf',
    'VOUCHER',
    'DIGITALIZADO',
    'sha256',
    'huella',
  ]);
  // Sí dice lo que corresponde, en lenguaje del administrado.
  expect(res.body.recorrido.map((p: { texto: string }) => p.texto)).toEqual(
    expect.arrayContaining([
      'Recibido en Mesa de Partes',
      expect.stringMatching(/^Enviado a /),
      expect.stringMatching(/^Devuelto a /),
    ]),
  );
});

test('una respuesta muestra su texto y sus documentos, pero no quién respondió', async () => {
  const ingreso = await e.ingreso({ correo: CORREO });
  await e.derivarYRecibir(ingreso.id, INDICACIONES);
  await e.responderConDocumento(ingreso.id, 'TEXTO-VISIBLE-PARA-EL-ADMINISTRADO');
  const res = await e.consultar(ingreso);
  expect(res.status).toBe(200);
  const texto = JSON.stringify(res.body);
  expect(texto).toContain('TEXTO-VISIBLE-PARA-EL-ADMINISTRADO');
  noContiene(texto, [
    INDICACIONES,
    CORREO,
    DOCUMENTO_IDENTIDAD,
    e.secretaria.nombreUsuario,
    e.secretaria.usuarioId,
    'USUARIO_AREA',
    'responsable',
    'envio',
  ]);
  expect(res.body.estado).toBe('RESPONDIDO');
  // Lista blanca por construcción: solo estas claves en cada nivel.
  expect(Object.keys(res.body).sort()).toEqual([
    'areaActual',
    'codigo',
    'estado',
    'estadoTexto',
    'recibidoEn',
    'recorrido',
    'respuestas',
    'tipoTramite',
  ]);
  expect(Object.keys(res.body.respuestas[0]).sort()).toEqual([
    'area',
    'documentos',
    'en',
    'id',
    'texto',
  ]);
  expect(Object.keys(res.body.respuestas[0].documentos[0]).sort()).toEqual([
    'id',
    'nombre',
    'tamanoBytes',
    'tipoMime',
  ]);
});

test('un expediente sin derivar está «Recibido» en Mesa de Partes', async () => {
  const ingreso = await e.ingreso();
  const res = await e.consultar(ingreso);
  expect(res.body).toMatchObject({ estado: 'RECIBIDO', areaActual: 'Mesa de Partes' });
});
