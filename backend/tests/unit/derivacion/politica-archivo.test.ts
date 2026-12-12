// T074 — PoliticaArchivo (005; research D5; FR-020 a FR-022; H4-E1 a E5 y E9): quién puede archivar,
// con qué motivo y en qué situación. La regla «haber respondido antes» es configurable.
import { PoliticaArchivo } from '../../../src/modules/derivacion/domain/politica-archivo.js';
import {
  SituacionExpediente,
  type DerivacionDelExpediente,
} from '../../../src/modules/derivacion/domain/situacion-expediente.js';
import { DIRECCION, MESA, SECRETARIA, UNIDAD } from './dobles.js';

const AREA = { rol: 'USUARIO_AREA', areaId: SECRETARIA };
const OPERADOR = { rol: 'OPERADOR_MESA_PARTES', areaId: MESA };

const fila = (extra: Partial<DerivacionDelExpediente> = {}): DerivacionDelExpediente => ({
  id: `d-${Math.random()}`,
  areaDestinoId: SECRETARIA,
  finalidad: 'ATENCION',
  estado: 'RECIBIDA',
  esDevolucion: false,
  ...extra,
});

const situacion = (filas: DerivacionDelExpediente[], archivado = false) =>
  new SituacionExpediente(filas, archivado);

const entrada = (extra: Partial<{ motivo: string; haRespondido: boolean }> = {}) => ({
  motivo: 'Trámite concluido.',
  haRespondido: false,
  ...extra,
});

/** El código del error que lanza `accion`, o null si no lanza. */
function codigoDe(accion: () => unknown): string | null {
  try {
    accion();
    return null;
  } catch (e) {
    return (e as { codigo?: string }).codigo ?? 'SIN_CODIGO';
  }
}

describe('PoliticaArchivo — un área', () => {
  const politica = new PoliticaArchivo();

  it('archiva con atención vigente recibida y sin pendientes (H4-E1)', () => {
    expect(politica.exigirArchivar(AREA, situacion([fila()]), entrada())).toEqual({
      titulo: 'AREA',
      motivo: 'Trámite concluido.',
    });
  });

  it('la Dirección General archiva igual que un usuario de área', () => {
    const director = { rol: 'DIRECCION_GENERAL', areaId: DIRECCION };
    const s = situacion([fila({ areaDestinoId: DIRECCION })]);
    expect(politica.exigirArchivar(director, s, entrada()).titulo).toBe('AREA');
  });

  it('con solo conocimiento no archiva (H4-E2): 403 SOLO_CONOCIMIENTO', () => {
    const s = situacion([fila({ finalidad: 'CONOCIMIENTO' })]);
    expect(codigoDe(() => politica.exigirArchivar(AREA, s, entrada()))).toBe('SOLO_CONOCIMIENTO');
  });

  it('con la derivación cerrada o sin ninguna no archiva (H4-E2): 403 SIN_ATENCION_VIGENTE', () => {
    const cerrada = situacion([fila({ estado: 'DERIVADA' })]);
    const ninguna = situacion([fila({ areaDestinoId: UNIDAD })]);
    expect(codigoDe(() => politica.exigirArchivar(AREA, cerrada, entrada()))).toBe(
      'SIN_ATENCION_VIGENTE',
    );
    expect(codigoDe(() => politica.exigirArchivar(AREA, ninguna, entrada()))).toBe(
      'SIN_ATENCION_VIGENTE',
    );
  });

  it('con la recepción pendiente pide confirmarla (409 RECEPCION_NO_CONFIRMADA)', () => {
    const s = situacion([fila({ estado: 'PENDIENTE_RECEPCION' })]);
    expect(codigoDe(() => politica.exigirArchivar(AREA, s, entrada()))).toBe(
      'DERIVACION_PENDIENTE_DE_RECEPCION',
    );
  });

  it('una derivación pendiente cualquiera del área también lo impide (FR-022)', () => {
    const s = situacion([
      fila(),
      fila({ finalidad: 'CONOCIMIENTO', estado: 'PENDIENTE_RECEPCION' }),
    ]);
    expect(codigoDe(() => politica.exigirArchivar(AREA, s, entrada()))).toBe(
      'DERIVACION_PENDIENTE_DE_RECEPCION',
    );
  });

  it('un expediente archivado responde 409 EXPEDIENTE_ARCHIVADO (H4-E6)', () => {
    expect(
      codigoDe(() => politica.exigirArchivar(AREA, situacion([fila()], true), entrada())),
    ).toBe('EXPEDIENTE_ARCHIVADO');
  });

  it('el motivo es obligatorio y de hasta 2000 caracteres (H4-E9)', () => {
    const s = situacion([fila()]);
    for (const motivo of ['', '   ', 'x'.repeat(2001)]) {
      expect(codigoDe(() => politica.exigirArchivar(AREA, s, entrada({ motivo })))).toBe(
        'ENTRADA_INVALIDA',
      );
    }
    expect(
      politica.exigirArchivar(AREA, s, entrada({ motivo: `  ${'x'.repeat(2000)}  ` })).motivo,
    ).toBe('x'.repeat(2000));
  });

  it('los demás roles no archivan desde un área', () => {
    for (const rol of ['ADMINISTRADOR', 'AUDITOR']) {
      expect(
        codigoDe(() =>
          politica.exigirArchivar({ rol, areaId: SECRETARIA }, situacion([fila()]), entrada()),
        ),
      ).toBe('SIN_PERMISO_ARCHIVAR');
    }
  });
});

describe('PoliticaArchivo — «haber respondido antes» (ARCHIVO_EXIGE_RESPUESTA)', () => {
  const s = situacion([fila()]);

  it('desactivada (valor inicial) no pregunta por respuestas', () => {
    const politica = new PoliticaArchivo();
    expect(politica.exigeRespuesta).toBe(false);
    expect(() => politica.exigirArchivar(AREA, s, entrada({ haRespondido: false }))).not.toThrow();
  });

  it('activada, sin respuesta previa responde 409 ARCHIVO_EXIGE_RESPUESTA', () => {
    const politica = new PoliticaArchivo({ exigeRespuesta: true });
    expect(politica.exigeRespuesta).toBe(true);
    expect(codigoDe(() => politica.exigirArchivar(AREA, s, entrada({ haRespondido: false })))).toBe(
      'ARCHIVO_EXIGE_RESPUESTA',
    );
    expect(() => politica.exigirArchivar(AREA, s, entrada({ haRespondido: true }))).not.toThrow();
  });

  it('no se aplica a Mesa de Partes (no responde)', () => {
    const politica = new PoliticaArchivo({ exigeRespuesta: true });
    expect(politica.exigirArchivar(OPERADOR, situacion([]), entrada()).titulo).toBe(
      'MESA_DE_PARTES',
    );
  });
});

describe('PoliticaArchivo — Mesa de Partes', () => {
  const politica = new PoliticaArchivo();

  it('archiva un expediente por derivar (sin derivaciones) (H4-E3)', () => {
    expect(politica.exigirArchivar(OPERADOR, situacion([]), entrada()).titulo).toBe(
      'MESA_DE_PARTES',
    );
  });

  it('archiva cuando su única vigente es una devolución recibida por Mesa de Partes', () => {
    const devuelta = fila({ areaDestinoId: MESA, esDevolucion: true });
    const cerrada = fila({ estado: 'DEVUELTA' });
    expect(
      politica.exigirArchivar(OPERADOR, situacion([cerrada, devuelta]), entrada()).titulo,
    ).toBe('MESA_DE_PARTES');
  });

  it('con la devolución pendiente de recepción pide confirmarla (409)', () => {
    const s = situacion([
      fila({ areaDestinoId: MESA, esDevolucion: true, estado: 'PENDIENTE_RECEPCION' }),
    ]);
    expect(codigoDe(() => politica.exigirArchivar(OPERADOR, s, entrada()))).toBe(
      'DERIVACION_PENDIENTE_DE_RECEPCION',
    );
  });

  it('con el expediente en otra área se niega (H4-E4): 403 MESA_DE_PARTES_NO_ARCHIVA', () => {
    const s = situacion([fila()]);
    expect(codigoDe(() => politica.exigirArchivar(OPERADOR, s, entrada()))).toBe(
      'MESA_DE_PARTES_NO_ARCHIVA',
    );
  });

  it('exige motivo y respeta el archivado', () => {
    expect(
      codigoDe(() => politica.exigirArchivar(OPERADOR, situacion([]), entrada({ motivo: ' ' }))),
    ).toBe('ENTRADA_INVALIDA');
    expect(codigoDe(() => politica.exigirArchivar(OPERADOR, situacion([], true), entrada()))).toBe(
      'EXPEDIENTE_ARCHIVADO',
    );
  });
});

describe('PoliticaArchivo.motivoNoPuedeArchivar (preparación del diálogo)', () => {
  const politica = new PoliticaArchivo();

  it('devuelve null si puede y el código del motivo si no', () => {
    expect(politica.motivoNoPuedeArchivar(AREA, situacion([fila()]), true)).toBeNull();
    expect(
      politica.motivoNoPuedeArchivar(AREA, situacion([fila({ finalidad: 'CONOCIMIENTO' })]), true),
    ).toBe('SOLO_CONOCIMIENTO');
    expect(politica.motivoNoPuedeArchivar(OPERADOR, situacion([fila()]), true)).toBe(
      'MESA_DE_PARTES_NO_ARCHIVA',
    );
    expect(politica.motivoNoPuedeArchivar(AREA, situacion([fila()], true), true)).toBe(
      'EXPEDIENTE_ARCHIVADO',
    );
  });

  it('con la regla activa y sin respuesta, el motivo es ARCHIVO_EXIGE_RESPUESTA', () => {
    const exige = new PoliticaArchivo({ exigeRespuesta: true });
    expect(exige.motivoNoPuedeArchivar(AREA, situacion([fila()]), false)).toBe(
      'ARCHIVO_EXIGE_RESPUESTA',
    );
  });
});
