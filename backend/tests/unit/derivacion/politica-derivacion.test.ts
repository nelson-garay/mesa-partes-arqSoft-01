// T032: quién puede derivar el ingreso y con qué destinos (FR-001, FR-007, H1-E6). Incluye la
// situación del expediente (T063). US5 relajará la regla de un solo destino. RN-04 (no derivar un
// expediente archivado) no se prueba: se pospone a la 005 (FR-007).
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import { SituacionExpediente } from '../../../src/modules/derivacion/domain/situacion-expediente.js';
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  DerivacionMultipleNoPermitidaError,
  ExpedienteYaDerivadoError,
} from '../../../src/shared/errores.js';

const MESA = '0192f0c0-0000-7000-8000-0000000000c1';
const SECRETARIA = '0192f0c0-0000-7000-8000-0000000000c2';
const UNIDAD = '0192f0c0-0000-7000-8000-0000000000c3';
const operador = { rol: 'OPERADOR_MESA_PARTES', areaId: MESA };

const politica = new PoliticaDerivacion();
const sinDerivar = { derivadoEn: null };
const derivado = { derivadoEn: new Date('2026-03-02T15:00:00Z') };

describe('PoliticaDerivacion en el ingreso', () => {
  it('el Operador de Mesa de Partes puede derivar un ingreso sin derivar', () => {
    expect(politica.motivoNoPuedeDerivar(operador, sinDerivar)).toBeNull();
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [SECRETARIA])).not.toThrow();
  });

  it.each(['ADMINISTRADOR_SISTEMA', 'USUARIO_AREA', 'DIRECCION_GENERAL'])(
    'el rol %s no deriva el ingreso',
    (rol) => {
      const usuario = { rol, areaId: SECRETARIA };
      expect(politica.motivoNoPuedeDerivar(usuario, sinDerivar)).toBe('SIN_PERMISO_DERIVAR');
      let error: unknown;
      try {
        politica.exigirDerivarIngreso(usuario, sinDerivar, [UNIDAD]);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(AccesoDenegadoError);
      expect(error).toMatchObject({ codigo: 'SIN_PERMISO_DERIVAR' });
    },
  );

  it('un ingreso ya derivado responde EXPEDIENTE_YA_DERIVADO', () => {
    expect(politica.motivoNoPuedeDerivar(operador, derivado)).toBe('EXPEDIENTE_YA_DERIVADO');
    expect(() => politica.exigirDerivarIngreso(operador, derivado, [SECRETARIA])).toThrow(
      ExpedienteYaDerivadoError,
    );
  });

  it('más de un destino se rechaza siempre', () => {
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [SECRETARIA, UNIDAD])).toThrow(
      DerivacionMultipleNoPermitidaError,
    );
  });

  it('el destino no puede ser el área de origen (RN-03)', () => {
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [MESA])).toThrow(
      AreaDestinoIgualOrigenError,
    );
  });
});

describe('SituacionExpediente', () => {
  const fila = (areaDestinoId: string, finalidad: 'ATENCION' | 'CONOCIMIENTO', estado: string) => ({
    id: `${areaDestinoId}-${estado}`,
    areaDestinoId,
    finalidad,
    estado: estado as 'RECIBIDA',
  });
  const situacion = new SituacionExpediente([
    fila(SECRETARIA, 'ATENCION', 'PENDIENTE_RECEPCION'),
    fila(UNIDAD, 'CONOCIMIENTO', 'RECIBIDA'),
    fila(MESA, 'ATENCION', 'DEVUELTA'),
  ]);

  it('solo cuentan como vigentes las pendientes y las recibidas', () => {
    expect(situacion.vigentesDe(SECRETARIA)).toHaveLength(1);
    expect(situacion.vigentesDe(MESA)).toHaveLength(0);
    expect(situacion.atencionesVigentes().map((d) => d.areaDestinoId)).toEqual([SECRETARIA]);
  });

  it('en un ingreso sin derivaciones solo el operador queda habilitado para derivar', () => {
    const vacia = new SituacionExpediente([]);
    expect(vacia.habilitaDerivar(MESA, 'OPERADOR_MESA_PARTES')).toBe(true);
    expect(vacia.habilitaDerivar(SECRETARIA, 'USUARIO_AREA')).toBe(false);
    expect(situacion.habilitaDerivar(MESA, 'OPERADOR_MESA_PARTES')).toBe(false);
  });
});
