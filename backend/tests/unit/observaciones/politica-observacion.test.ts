// T003 — PoliticaObservacion (FR-001, FR-003, FR-004, FR-005; ADR-027): quién puede observar. La
// misma tabla de casos corre contra PoliticaRespuesta para detectar divergencias.
import { PoliticaObservacion } from '../../../src/modules/observaciones/domain/politica-observacion.js';
import { PoliticaRespuesta } from '../../../src/modules/respuestas/domain/politica-respuesta.js';
import type { EstadoParaActuar } from '../../../src/modules/observaciones/domain/compuerta-expediente.port.js';
import {
  AccesoDenegadoError,
  ExpedienteArchivadoError,
  ObservacionYaVigenteError,
} from '../../../src/shared/errores.js';

const politica = new PoliticaObservacion();
const respuesta = new PoliticaRespuesta();

const estado = (cambios: Partial<EstadoParaActuar> = {}): EstadoParaActuar => ({
  atencionVigente: true,
  pendienteDeRecepcion: false,
  soloConocimiento: false,
  archivado: false,
  ...cambios,
});
const sinVigente = { yaHayVigente: false };

describe('quién puede observar', () => {
  it.each(['USUARIO_AREA', 'DIRECCION_GENERAL'])('%s con atención vigente puede', (rol) => {
    expect(politica.motivoNoPuede({ rol }, estado(), sinVigente)).toBeNull();
    expect(() => politica.exigirPuedeObservar({ rol }, estado(), sinVigente)).not.toThrow();
  });

  it.each(['OPERADOR_MESA_PARTES', 'ADMINISTRADOR_SISTEMA'])(
    '%s no puede: ROL_SIN_PERMISO (FR-003)',
    (rol) => {
      expect(politica.motivoNoPuede({ rol }, estado(), sinVigente)).toBe('ROL_SIN_PERMISO');
      expect(() => politica.exigirPuedeObservar({ rol }, estado(), sinVigente)).toThrow(
        expect.objectContaining({ codigo: 'ROL_SIN_PERMISO' }),
      );
    },
  );

  it('un área solo con conocimiento no puede', () => {
    const e = estado({ atencionVigente: false, soloConocimiento: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e, sinVigente)).toBe(
      'SOLO_CONOCIMIENTO',
    );
    expect(() => politica.exigirPuedeObservar({ rol: 'USUARIO_AREA' }, e, sinVigente)).toThrow(
      AccesoDenegadoError,
    );
  });

  it('un área sin derivación vigente no puede', () => {
    const e = estado({ atencionVigente: false });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e, sinVigente)).toBe(
      'SIN_ATENCION_VIGENTE',
    );
  });

  it('con la atención pendiente de recepción todavía no puede', () => {
    const e = estado({ atencionVigente: false, pendienteDeRecepcion: true });
    expect(politica.motivoNoPuede({ rol: 'DIRECCION_GENERAL' }, e, sinVigente)).toBe(
      'SIN_ATENCION_VIGENTE',
    );
  });

  it('un expediente archivado no se observa: 409 (FR-004)', () => {
    const e = estado({ archivado: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e, sinVigente)).toBe(
      'EXPEDIENTE_ARCHIVADO',
    );
    expect(() => politica.exigirPuedeObservar({ rol: 'USUARIO_AREA' }, e, sinVigente)).toThrow(
      ExpedienteArchivadoError,
    );
  });

  it('con una observación vigente no se admite otra: 409 (FR-005)', () => {
    const vigente = { yaHayVigente: true };
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, estado(), vigente)).toBe(
      'OBSERVACION_YA_VIGENTE',
    );
    expect(() => politica.exigirPuedeObservar({ rol: 'USUARIO_AREA' }, estado(), vigente)).toThrow(
      ObservacionYaVigenteError,
    );
  });

  it('un área sin competencia recibe 403 aunque esté archivado o haya una vigente (no se revela)', () => {
    const e = estado({ atencionVigente: false, archivado: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e, { yaHayVigente: true })).toBe(
      'SIN_ATENCION_VIGENTE',
    );
  });

  it('el orden es rol → competencia → archivado → ya vigente', () => {
    const e = estado({ archivado: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e, { yaHayVigente: true })).toBe(
      'EXPEDIENTE_ARCHIVADO',
    );
  });
});

describe('misma tabla de casos que PoliticaRespuesta (ADR-027)', () => {
  const roles = [
    'USUARIO_AREA',
    'DIRECCION_GENERAL',
    'OPERADOR_MESA_PARTES',
    'ADMINISTRADOR_SISTEMA',
  ];
  const estados: Array<[string, EstadoParaActuar]> = [
    ['atención recibida', estado()],
    ['solo conocimiento', estado({ atencionVigente: false, soloConocimiento: true })],
    ['sin derivación', estado({ atencionVigente: false })],
    ['pendiente de recepción', estado({ atencionVigente: false, pendienteDeRecepcion: true })],
    ['archivado con atención', estado({ archivado: true })],
    ['archivado sin atención', estado({ atencionVigente: false, archivado: true })],
  ];

  it.each(roles.flatMap((rol) => estados.map(([nombre, e]) => [rol, nombre, e] as const)))(
    '%s · %s decide igual que responder',
    (rol, _nombre, e) => {
      expect(politica.motivoNoPuede({ rol }, e, sinVigente)).toBe(
        respuesta.motivoNoPuede({ rol }, e),
      );
    },
  );
});
