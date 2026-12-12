// T013 — PoliticaRespuesta (FR-001, FR-002; H1-E4, H1-E5, H1-E9): quién puede responder.
import { PoliticaRespuesta } from '../../../src/modules/respuestas/domain/politica-respuesta.js';
import { Respuesta } from '../../../src/modules/respuestas/domain/respuesta.js';
import type { EstadoParaActuar } from '../../../src/modules/respuestas/domain/compuerta-expediente.port.js';
import {
  AccesoDenegadoError,
  DatosInvalidosError,
  ExpedienteArchivadoError,
} from '../../../src/shared/errores.js';

const politica = new PoliticaRespuesta();

const estado = (cambios: Partial<EstadoParaActuar> = {}): EstadoParaActuar => ({
  atencionVigente: true,
  pendienteDeRecepcion: false,
  soloConocimiento: false,
  archivado: false,
  ...cambios,
});

describe('quién puede responder', () => {
  it.each(['USUARIO_AREA', 'DIRECCION_GENERAL'])('%s con atención vigente puede', (rol) => {
    expect(politica.motivoNoPuede({ rol }, estado())).toBeNull();
    expect(() => politica.exigirPuedeResponder({ rol }, estado())).not.toThrow();
  });

  it.each(['OPERADOR_MESA_PARTES', 'ADMINISTRADOR_SISTEMA'])(
    '%s no puede: ROL_SIN_PERMISO (H1-E4)',
    (rol) => {
      expect(politica.motivoNoPuede({ rol }, estado())).toBe('ROL_SIN_PERMISO');
      expect(() => politica.exigirPuedeResponder({ rol }, estado())).toThrow(
        expect.objectContaining({ codigo: 'ROL_SIN_PERMISO' }),
      );
    },
  );

  it('un área con derivación solo de conocimiento no puede (H1-E4)', () => {
    const e = estado({ atencionVigente: false, soloConocimiento: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e)).toBe('SOLO_CONOCIMIENTO');
    expect(() => politica.exigirPuedeResponder({ rol: 'USUARIO_AREA' }, e)).toThrow(
      AccesoDenegadoError,
    );
  });

  it('un área sin derivación vigente no puede (H1-E5)', () => {
    const e = estado({ atencionVigente: false });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e)).toBe('SIN_ATENCION_VIGENTE');
    expect(() => politica.exigirPuedeResponder({ rol: 'USUARIO_AREA' }, e)).toThrow(
      expect.objectContaining({ codigo: 'SIN_ATENCION_VIGENTE' }),
    );
  });

  it('con la atención pendiente de recepción todavía no puede: falta confirmar la recepción', () => {
    const e = estado({ atencionVigente: false, pendienteDeRecepcion: true });
    expect(politica.motivoNoPuede({ rol: 'DIRECCION_GENERAL' }, e)).toBe('SIN_ATENCION_VIGENTE');
  });

  it('un expediente archivado no se responde: 409 (H1-E9)', () => {
    const e = estado({ archivado: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e)).toBe('EXPEDIENTE_ARCHIVADO');
    expect(() => politica.exigirPuedeResponder({ rol: 'USUARIO_AREA' }, e)).toThrow(
      ExpedienteArchivadoError,
    );
  });

  it('un área sin competencia recibe 403 aunque el expediente esté archivado (no se revela)', () => {
    const e = estado({ atencionVigente: false, archivado: true });
    expect(politica.motivoNoPuede({ rol: 'USUARIO_AREA' }, e)).toBe('SIN_ATENCION_VIGENTE');
  });
});

describe('Respuesta.crear (FR-002, FR-004)', () => {
  const base = {
    id: '0192f0c0-0000-7000-8000-000000000001',
    expedienteId: '0192f0c0-0000-7000-8000-00000000e001',
    expedienteCodigo: 'EXP-2026-000001',
    areaId: '0192f0c0-0000-7000-8000-00000000a001',
    areaNombre: 'Secretaría Académica',
    responsableId: '0192f0c0-0000-7000-8000-00000000b001',
    responsableRol: 'USUARIO_AREA',
    corrigeId: null,
    envioId: null,
    claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc01',
    registradaEn: new Date('2026-03-02T15:00:00.000Z'),
  };

  it('guarda el texto sin los espacios de los extremos', () => {
    expect(Respuesta.crear({ ...base, texto: '  Se atendió su solicitud.  ' }).texto).toBe(
      'Se atendió su solicitud.',
    );
  });

  it.each(['', '   ', '\n\t'])('sin texto no se registra: %j', (texto) => {
    expect(() => Respuesta.crear({ ...base, texto })).toThrow(DatosInvalidosError);
  });

  it('el texto admite hasta 5000 caracteres', () => {
    expect(() => Respuesta.crear({ ...base, texto: 'x'.repeat(5000) })).not.toThrow();
    expect(() => Respuesta.crear({ ...base, texto: 'x'.repeat(5001) })).toThrow(
      DatosInvalidosError,
    );
  });

  it('una respuesta no se corrige a sí misma', () => {
    expect(() => Respuesta.crear({ ...base, texto: 'x', corrigeId: base.id })).toThrow(
      DatosInvalidosError,
    );
  });
});
