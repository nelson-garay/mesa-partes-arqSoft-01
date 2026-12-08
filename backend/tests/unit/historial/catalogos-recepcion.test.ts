// T016 — Catálogos del Historial ampliados por 002 (research D11; data-model.md › evento.actor_tipo,
// evento.entidad_tipo, evento.accion).
import {
  ACCIONES,
  TIPOS_ACTOR,
  TIPOS_ENTIDAD,
  validarNuevoEvento,
  type NuevoEvento,
} from '../../../src/modules/historial/domain/evento.js';

const ACCIONES_002 = [
  'VERIFICACION_CORREO_SOLICITADA',
  'EXPEDIENTE_REGISTRADO',
  'DOCUMENTO_INCORPORADO',
  'EXPEDIENTE_CONSULTADO',
  'DOCUMENTO_DESCARGADO',
  'INGRESO_REVISADO',
  'CARGO_REIMPRESO',
  'NOTIFICACION_PROGRAMADA',
  'NOTIFICACION_ENVIADA',
  'NOTIFICACION_FALLIDA',
  'NOTIFICACION_REENVIO_SOLICITADO',
  'DOCUMENTO_ALTERADO',
  'DOCUMENTOS_VERIFICADOS',
];

const eventoDeAdministrado = (cambios: Partial<NuevoEvento> = {}): NuevoEvento => ({
  actor: { tipo: 'ADMINISTRADO', nombreUsuario: 'DNI 12345678' },
  accion: 'EXPEDIENTE_REGISTRADO',
  entidad: {
    tipo: 'EXPEDIENTE',
    id: '0193a5c2-0000-7000-8000-000000000001',
    etiqueta: 'EXP-2026-000001',
  },
  detalle: { canal: 'VIRTUAL' },
  ...cambios,
});

describe('catálogos del historial (002)', () => {
  test('admite exactamente las 13 acciones nuevas, sin VERIFICACION_CORREO_CONFIRMADA', () => {
    for (const accion of ACCIONES_002) expect(ACCIONES).toContain(accion);
    expect(ACCIONES).not.toContain('VERIFICACION_CORREO_CONFIRMADA');
    expect(ACCIONES_002).toHaveLength(13);
  });

  test('admite las entidades EXPEDIENTE, NOTIFICACION y VERIFICACION_CORREO', () => {
    expect(TIPOS_ENTIDAD).toEqual(
      expect.arrayContaining(['EXPEDIENTE', 'NOTIFICACION', 'VERIFICACION_CORREO']),
    );
  });

  test('admite el actor ADMINISTRADO identificado por su documento, sin id', () => {
    expect(TIPOS_ACTOR).toContain('ADMINISTRADO');
    expect(() => validarNuevoEvento(eventoDeAdministrado())).not.toThrow();
  });

  test('el actor ADMINISTRADO exige "<tipo> <número>" y no lleva id (FR-028)', () => {
    expect(() =>
      validarNuevoEvento(eventoDeAdministrado({ actor: { tipo: 'ADMINISTRADO' } })),
    ).toThrow(/documento/);
    expect(() =>
      validarNuevoEvento(
        eventoDeAdministrado({
          actor: {
            tipo: 'ADMINISTRADO',
            id: '0193a5c2-0000-7000-8000-000000000009',
            nombreUsuario: 'DNI 12345678',
          },
        }),
      ),
    ).toThrow(/id/);
  });

  test('ningún detalle lleva la clave de consulta, el código de verificación ni el token (FR-027)', () => {
    for (const detalle of [
      { claveConsulta: '7K3Q-M9TX-2HDV' },
      { datos: { codigoVerificacion: '123456' } },
      { tokenEnvio: 'abc' },
    ]) {
      expect(() => validarNuevoEvento(eventoDeAdministrado({ detalle }))).toThrow(/detalle/);
    }
    // Un "codigo" a secas (el del expediente) sí se permite.
    expect(() =>
      validarNuevoEvento(eventoDeAdministrado({ detalle: { codigo: 'EXP-2026-000001' } })),
    ).not.toThrow();
  });
});
