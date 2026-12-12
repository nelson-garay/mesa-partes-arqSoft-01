// T075 — SituacionExpediente.archivado (005; research D5; RN-04): derivar, confirmar y devolver
// (003) responden EXPEDIENTE_ARCHIVADO según la situación leída bajo el bloqueo del expediente.
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import { SituacionExpediente } from '../../../src/modules/derivacion/domain/situacion-expediente.js';
import { SECRETARIA } from './dobles.js';

const fila = {
  id: 'd1',
  areaDestinoId: SECRETARIA,
  finalidad: 'ATENCION' as const,
  estado: 'RECIBIDA' as const,
};

describe('SituacionExpediente.archivado', () => {
  it('por omisión el expediente no está archivado (los casos de 003 no cambian)', () => {
    expect(new SituacionExpediente([fila]).archivado).toBe(false);
    expect(new SituacionExpediente([]).archivado).toBe(false);
  });

  it('refleja lo que se leyó bajo el bloqueo', () => {
    expect(new SituacionExpediente([fila], true).archivado).toBe(true);
  });

  it('no habilita derivar un expediente archivado, ni siquiera sin derivaciones', () => {
    const archivado = new SituacionExpediente([], true);
    expect(archivado.habilitaDerivar(SECRETARIA, 'OPERADOR_MESA_PARTES')).toBe(false);
  });

  it('el archivado conserva sus derivaciones vigentes: el acceso de lectura sigue (FR-025)', () => {
    const s = new SituacionExpediente([fila], true);
    expect(s.vigentesDe(SECRETARIA)).toHaveLength(1);
    expect(s.atencionesVigentes()).toHaveLength(1);
  });
});

describe('PoliticaDerivacion.exigirNoArchivado', () => {
  const politica = new PoliticaDerivacion();

  it('lanza 409 EXPEDIENTE_ARCHIVADO si la situación está archivada', () => {
    expect(() => politica.exigirNoArchivado(new SituacionExpediente([fila], true))).toThrow(
      expect.objectContaining({ codigo: 'EXPEDIENTE_ARCHIVADO' }),
    );
  });

  it('no hace nada si no lo está', () => {
    expect(() => politica.exigirNoArchivado(new SituacionExpediente([fila]))).not.toThrow();
  });
});
