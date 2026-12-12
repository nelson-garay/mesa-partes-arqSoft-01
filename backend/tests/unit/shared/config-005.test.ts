// T004 — Configuración de 005 (research D10): valores iniciales, límites configurables y arranque
// fallido con las reglas que el instituto aún no definió (FR-001, FR-010).
import { randomBytes } from 'node:crypto';
import { cargarConfig } from '../../../src/shared/config.js';

const base = {
  DB_APP_PASSWORD: 'x',
  SECRETO_VERIFICACION: randomBytes(32).toString('base64'),
  CLAVE_CIFRADO_NOTIFICACIONES: randomBytes(32).toString('base64'),
};

test('valores iniciales de research D10', () => {
  const config = cargarConfig({ ...base, DOMINIO: 'mesa.example.pe' });
  expect(config.consulta).toEqual({
    codigo: { intentos: 5, ventanaMinutos: 15, bloqueoMinutos: 15 },
    origen: { intentos: 20, ventanaMinutos: 60, bloqueoMinutos: 60 },
    limpiezaCron: '15 * * * *',
  });
  expect(config.respuestas).toEqual({
    competencia: 'ATENCION_VIGENTE',
    exigeConformidad: false,
    avisoUrl: 'https://mesa.example.pe/seguimiento',
  });
  expect(config.archivo).toEqual({ exigeRespuesta: false });
});

test.each([
  ['CONSULTA_CODIGO_INTENTOS', '3', { codigo: { intentos: 3 } }],
  ['CONSULTA_CODIGO_VENTANA_MINUTOS', '10', { codigo: { ventanaMinutos: 10 } }],
  ['CONSULTA_CODIGO_BLOQUEO_MINUTOS', '30', { codigo: { bloqueoMinutos: 30 } }],
  ['CONSULTA_ORIGEN_INTENTOS', '40', { origen: { intentos: 40 } }],
  ['CONSULTA_ORIGEN_VENTANA_MINUTOS', '30', { origen: { ventanaMinutos: 30 } }],
  ['CONSULTA_ORIGEN_BLOQUEO_MINUTOS', '120', { origen: { bloqueoMinutos: 120 } }],
  ['CONSULTA_LIMPIEZA_CRON', '0 * * * *', { limpiezaCron: '0 * * * *' }],
])('acepta cambiar %s=%p', (variable, valor, esperado) => {
  expect(cargarConfig({ ...base, [variable]: valor }).consulta).toMatchObject(esperado);
});

test('acepta ARCHIVO_EXIGE_RESPUESTA=true y RESPUESTA_AVISO_URL propio', () => {
  const config = cargarConfig({
    ...base,
    ARCHIVO_EXIGE_RESPUESTA: 'true',
    RESPUESTA_AVISO_URL: 'https://otro.example.pe/seguimiento',
  });
  expect(config.archivo.exigeRespuesta).toBe(true);
  expect(config.respuestas.avisoUrl).toBe('https://otro.example.pe/seguimiento');
});

test.each([
  ['CONSULTA_CODIGO_INTENTOS', '0'],
  ['CONSULTA_ORIGEN_INTENTOS', 'muchos'],
  ['ARCHIVO_EXIGE_RESPUESTA', 'si'],
])('rechaza %s=%p e indica la variable', (variable, valor) => {
  expect(() => cargarConfig({ ...base, [variable]: valor })).toThrow(new RegExp(variable));
});

test('con RESPUESTA_EXIGE_CONFORMIDAD=true no arranca y explica en español', () => {
  expect(() => cargarConfig({ ...base, RESPUESTA_EXIGE_CONFORMIDAD: 'true' })).toThrow(
    /RESPUESTA_EXIGE_CONFORMIDAD.*(PENDIENTE|instituto)/s,
  );
});

test('con RESPUESTA_COMPETENCIA distinta de ATENCION_VIGENTE no arranca y explica en español', () => {
  expect(() => cargarConfig({ ...base, RESPUESTA_COMPETENCIA: 'CUALQUIER_AREA' })).toThrow(
    /RESPUESTA_COMPETENCIA.*(PENDIENTE|ATENCION_VIGENTE)/s,
  );
});
