// T026 — Compuerta por expediente: el estado del área según sus derivaciones vigentes, y el
// rechazo de `adquirir` fuera de una unidad de trabajo (ADR-011).
import { estadoDeArea } from '../../../src/modules/derivacion/domain/compuerta-expediente.js';
import { crearCompuertaExpediente } from '../../../src/modules/derivacion/infrastructure/postgres-compuerta-expediente.js';

describe('estadoDeArea', () => {
  it('sin derivaciones vigentes no hay nada que hacer', () => {
    expect(estadoDeArea([], false)).toEqual({
      atencionVigente: false,
      pendienteDeRecepcion: false,
      soloConocimiento: false,
      archivado: false,
    });
  });

  it('atención recibida', () => {
    expect(estadoDeArea([{ finalidad: 'ATENCION', estado: 'RECIBIDA' }], false)).toMatchObject({
      atencionVigente: true,
      pendienteDeRecepcion: false,
      soloConocimiento: false,
    });
  });

  it('atención pendiente de recepción', () => {
    expect(
      estadoDeArea([{ finalidad: 'ATENCION', estado: 'PENDIENTE_RECEPCION' }], false),
    ).toMatchObject({ atencionVigente: false, pendienteDeRecepcion: true });
  });

  it('solo conocimiento', () => {
    expect(estadoDeArea([{ finalidad: 'CONOCIMIENTO', estado: 'RECIBIDA' }], false)).toMatchObject({
      atencionVigente: false,
      soloConocimiento: true,
    });
  });

  it('atención recibida más conocimiento sigue siendo atención', () => {
    expect(
      estadoDeArea(
        [
          { finalidad: 'CONOCIMIENTO', estado: 'RECIBIDA' },
          { finalidad: 'ATENCION', estado: 'RECIBIDA' },
        ],
        false,
      ),
    ).toMatchObject({ atencionVigente: true, soloConocimiento: false });
  });

  it('refleja el archivado', () => {
    expect(estadoDeArea([], true).archivado).toBe(true);
  });
});

describe('crearCompuertaExpediente', () => {
  it('adquirir falla fuera de una unidad de trabajo, sin tocar la base', async () => {
    const pool = { query: () => Promise.reject(new Error('no debe consultar')) };
    const compuerta = crearCompuertaExpediente(pool as never);
    await expect(compuerta.adquirir('e', 'a')).rejects.toThrow(/unidad de trabajo/);
  });
});
