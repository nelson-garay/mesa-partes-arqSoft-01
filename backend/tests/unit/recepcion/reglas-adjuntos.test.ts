// T030 — Reglas de adjuntos y del objeto del ingreso (FR-005, FR-011, FR-012; research D10;
// data-model.md › expediente.sin_voucher, expediente.clase_documento, expediente.asunto,
// documento.clase).
import { validarObjetoDelIngreso } from '../../../src/modules/recepcion/domain/expediente.js';
import {
  evaluarAdjuntos,
  type AdjuntoParaReglas,
} from '../../../src/modules/recepcion/domain/reglas-adjuntos.js';

const MB = 1024 * 1024;
let n = 0;
const adjunto = (
  clase: AdjuntoParaReglas['clase'],
  megas = 1,
  huella?: string,
): AdjuntoParaReglas => {
  n += 1;
  return {
    id: `a${n}`,
    clase,
    tamanoBytes: megas * MB,
    sha256: Buffer.from(huella ?? `huella-${n}`.padEnd(32, '-')),
  };
};
const evaluar = (cambios: Partial<Parameters<typeof evaluarAdjuntos>[0]>) =>
  evaluarAdjuntos({
    canal: 'VIRTUAL',
    conCosto: false,
    fueraDelCatalogo: false,
    adjuntos: [adjunto('SOLICITUD')],
    envioMaximoBytes: 30 * MB,
    ...cambios,
  });

describe('evaluarAdjuntos', () => {
  test('canal virtual con costo sin VOUCHER → VOUCHER_OBLIGATORIO (FR-005)', () => {
    expect(() => evaluar({ conCosto: true })).toThrow(
      expect.objectContaining({ codigo: 'VOUCHER_OBLIGATORIO' }),
    );
    expect(
      evaluar({ conCosto: true, adjuntos: [adjunto('SOLICITUD'), adjunto('VOUCHER')] }).sinVoucher,
    ).toBe(false);
  });

  test('presencial con costo sin voucher → se acepta con sin_voucher (FR-012)', () => {
    expect(
      evaluar({ canal: 'PRESENCIAL', conCosto: true, adjuntos: [adjunto('DIGITALIZADO')] })
        .sinVoucher,
    ).toBe(true);
    expect(
      evaluar({ canal: 'PRESENCIAL', conCosto: false, adjuntos: [adjunto('DIGITALIZADO')] })
        .sinVoucher,
    ).toBe(false);
  });

  test('al menos un documento que no sea el voucher', () => {
    expect(() => evaluar({ adjuntos: [] })).toThrow(
      expect.objectContaining({ codigo: 'SIN_DOCUMENTOS' }),
    );
    expect(() => evaluar({ conCosto: true, adjuntos: [adjunto('VOUCHER')] })).toThrow(
      expect.objectContaining({ codigo: 'SIN_DOCUMENTOS' }),
    );
  });

  test('total sobre ENVIO_MAXIMO_MB → ENVIO_MUY_GRANDE', () => {
    expect(() =>
      evaluar({
        adjuntos: [adjunto('SOLICITUD', 10), adjunto('DOCUMENTO', 10), adjunto('DOCUMENTO', 11)],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'ENVIO_MUY_GRANDE' }));
  });

  test('dos adjuntos con la misma huella cuentan una vez (y no suman tamaño)', () => {
    const r = evaluar({
      adjuntos: [
        adjunto('SOLICITUD', 10),
        adjunto('DOCUMENTO', 10, 'igual'),
        adjunto('DOCUMENTO', 10, 'igual'),
        adjunto('DOCUMENTO', 10, 'igual'),
      ],
    });
    expect(r.unicos).toHaveLength(2);
    expect(r.duplicados).toHaveLength(2);
  });

  test('fuera del catálogo no exige voucher', () => {
    expect(evaluar({ fueraDelCatalogo: true, conCosto: false }).sinVoucher).toBe(false);
  });
});

describe('validarObjetoDelIngreso (FR-011)', () => {
  test('del catálogo: solo el tipo', () => {
    expect(() => validarObjetoDelIngreso({ tipoTramiteId: 't1' })).not.toThrow();
  });
  test('fuera del catálogo: exige clase válida y asunto de 3 a 300 caracteres', () => {
    expect(() =>
      validarObjetoDelIngreso({
        fueraDelCatalogo: { clase: 'DENUNCIA', asunto: 'Queja por atención' },
      }),
    ).not.toThrow();
    expect(() =>
      validarObjetoDelIngreso({ fueraDelCatalogo: { clase: 'DENUNCIA', asunto: 'ab' } }),
    ).toThrow(/asunto/);
    expect(() =>
      validarObjetoDelIngreso({
        fueraDelCatalogo: { clase: 'CARTA' as never, asunto: 'Una carta' },
      }),
    ).toThrow(/clase/);
  });
  test('o del catálogo o fuera de él, no ambos ni ninguno', () => {
    expect(() => validarObjetoDelIngreso({})).toThrow();
    expect(() =>
      validarObjetoDelIngreso({
        tipoTramiteId: 't1',
        fueraDelCatalogo: { clase: 'OFICIO', asunto: 'Oficio múltiple' },
      }),
    ).toThrow();
  });
});
