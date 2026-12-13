// T054 — Contrato y lista blanca de `POST /publico/seguimiento` con una observación vigente (004, FR-015):
// la respuesta cumple el esquema `SeguimientoPublico` (con `observacion` opcional), solo trae lo permitido
// y no filtra nombres de personal, identidad ni datos internos. Sin observación vigente, el cuerpo no
// trae el campo. No edita `consulta-lista-blanca.contract.test.ts` ni `consulta-indistinguible.contract.test.ts`
// (005). Escrita, sin correr.
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  type EscenarioSubsanacion,
} from '../integration/observaciones/soporte-subsanar.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

const MOTIVO = 'Falta la copia legible de su DNI por ambos lados.';

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

test('con observación vigente: 200 que cumple el contrato y trae desde, motivo y documentos', async () => {
  const ing = await e.expedienteObservado(MOTIVO);
  const res = await e.consultarSeguimiento(ing);
  expect(res.status).toBe(200);
  expect(incumplimientosDelContrato(res)).toEqual([]);
  expect(Object.keys(res.body.observacion).sort()).toEqual(['desde', 'documentos', 'motivo']);
  expect(res.body.observacion.motivo).toBe(MOTIVO);
  expect(res.body.observacion.desde).toMatch(/-05:00$/);
  for (const d of res.body.observacion.documentos) {
    expect(Object.keys(d).sort()).toEqual(['clase', 'id', 'nombre', 'presentadoEn']);
  }
});

test('la observación no filtra personal, identidad, correo ni datos internos', async () => {
  const ing = await e.expedienteObservado(MOTIVO);
  const texto = JSON.stringify((await e.consultarSeguimiento(ing)).body);
  for (const prohibido of [
    e.secretaria.nombreUsuario,
    e.secretaria.usuarioId,
    e.operador.nombreUsuario,
    e.operador.usuarioId,
    'responsable',
    'USUARIO_AREA',
    'sha256',
    'huella',
    'ruta',
    'envio',
  ]) {
    expect(texto).not.toContain(prohibido);
  }
});

test('tras subsanar, el cuerpo vuelve a ser el de 005: sin el campo observacion', async () => {
  const ing = await e.expedienteObservado(MOTIVO);
  expect((await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] })).status).toBe(201);
  const res = await e.consultarSeguimiento(ing);
  expect(res.status).toBe(200);
  expect('observacion' in res.body).toBe(false);
  expect(incumplimientosDelContrato(res)).toEqual([]);
});
