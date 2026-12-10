// T005 — Configuración de 003 (research D8): valores iniciales (pendientes de validación por el
// instituto), lectura de cada variable y arranque fallido con la regla de FR-030 sin definir.
import { randomBytes } from 'node:crypto';
import { cargarConfig } from '../../../src/shared/config.js';

const base = {
  DB_APP_PASSWORD: 'x',
  SECRETO_VERIFICACION: randomBytes(32).toString('base64'),
  CLAVE_CIFRADO_NOTIFICACIONES: randomBytes(32).toString('base64'),
};

test('valores iniciales de .env.example', () => {
  expect(cargarConfig(base).derivacion).toEqual({
    conocimientoConfirma: true,
    conocimientoDeriva: false,
    atencionSimultanea: false,
    clasesComunicacion: ['OFICIO', 'DOCUMENTO_EXTERNO'],
    exigeDocumentosCompletos: false,
  });
});

test.each([
  ['DERIVACION_CONOCIMIENTO_CONFIRMA', 'false', { conocimientoConfirma: false }],
  ['DERIVACION_CONOCIMIENTO_DERIVA', 'true', { conocimientoDeriva: true }],
  ['DERIVACION_ATENCION_SIMULTANEA', 'true', { atencionSimultanea: true }],
  [
    'DERIVACION_CLASES_COMUNICACION',
    ' OFICIO , DENUNCIA ',
    { clasesComunicacion: ['OFICIO', 'DENUNCIA'] },
  ],
])('lee %s=%p', (variable, valor, esperado) => {
  expect(cargarConfig({ ...base, [variable]: valor }).derivacion).toMatchObject(esperado);
});

test.each([
  ['DERIVACION_CONOCIMIENTO_CONFIRMA', 'si'],
  ['DERIVACION_ATENCION_SIMULTANEA', '1'],
  ['DERIVACION_CLASES_COMUNICACION', 'OFICIO,CARTA'],
  ['DERIVACION_CLASES_COMUNICACION', ','],
])('rechaza %s=%p e indica la variable', (variable, valor) => {
  expect(() => cargarConfig({ ...base, [variable]: valor })).toThrow(new RegExp(variable));
});

test('con DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS=true no arranca y dice que está PENDIENTE', () => {
  expect(() => cargarConfig({ ...base, DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS: 'true' })).toThrow(
    /DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS.*PENDIENTE/s,
  );
});
