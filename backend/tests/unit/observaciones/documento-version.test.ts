// T038 — Versiones de documentos (FR-022, FR-023; data-model.md › documento_subsanacion.declaracion,
// reemplaza_documento_id, reemplaza_origen, clase): vigencia, reemplazo de inexistente, de otro
// expediente, ya reemplazado y de una versión de subsanación; AGREGA con documento y REEMPLAZA sin él.
import {
  resolverDeclaraciones,
  versionesVigentes,
  type VersionDeDocumento,
} from '../../../src/modules/observaciones/domain/documento-version.js';
import { DatosInvalidosError, ReemplazoNoVigenteError } from '../../../src/shared/errores.js';

const FECHA = new Date('2026-12-02T15:00:00.000Z');
const presentado = (id: string, clase: VersionDeDocumento['clase'] = 'SOLICITUD') => ({
  id,
  clase,
  nombre: `${id}.pdf`,
  incorporadoEn: FECHA,
});
const deSubsanacion = (id: string, reemplazaDocumentoId: string | null = null) => ({
  ...presentado(id, 'DOCUMENTO'),
  reemplazaDocumentoId,
});

describe('versionesVigentes', () => {
  it('une lo presentado y lo de subsanaciones, y quita lo que alguna fila reemplaza', () => {
    const vigentes = versionesVigentes(
      [presentado('p1'), presentado('p2', 'VOUCHER')],
      [deSubsanacion('s1', 'p1'), deSubsanacion('s2'), deSubsanacion('s3', 's2')],
    );
    expect(vigentes.map((v) => [v.id, v.origen])).toEqual([
      ['p2', 'RECEPCION'],
      ['s1', 'SUBSANACION'],
      ['s3', 'SUBSANACION'],
    ]);
  });

  it('sin subsanaciones, todo lo presentado es vigente', () => {
    expect(versionesVigentes([presentado('p1')], []).map((v) => v.id)).toEqual(['p1']);
  });
});

describe('resolverDeclaraciones', () => {
  const vigentes = versionesVigentes(
    [presentado('p1', 'SOLICITUD'), presentado('p2', 'VOUCHER')],
    [deSubsanacion('s1')],
  );

  it('AGREGA no reemplaza nada y toma la clase DOCUMENTO', () => {
    expect(resolverDeclaraciones([{ accion: 'AGREGA' }], vigentes)).toEqual([
      { accion: 'AGREGA', reemplaza: null, clase: 'DOCUMENTO' },
    ]);
  });

  it('REEMPLAZA un documento presentado: hereda su clase y su origen es RECEPCION', () => {
    expect(
      resolverDeclaraciones([{ accion: 'REEMPLAZA', reemplazaDocumentoId: 'p2' }], vigentes),
    ).toEqual([
      { accion: 'REEMPLAZA', reemplaza: { id: 'p2', origen: 'RECEPCION' }, clase: 'VOUCHER' },
    ]);
  });

  it('REEMPLAZA una versión de una subsanación anterior: su origen es SUBSANACION', () => {
    const [r] = resolverDeclaraciones(
      [{ accion: 'REEMPLAZA', reemplazaDocumentoId: 's1' }],
      vigentes,
    );
    expect(r).toMatchObject({ reemplaza: { id: 's1', origen: 'SUBSANACION' }, clase: 'DOCUMENTO' });
  });

  it('un documento inexistente o de otro expediente no es vigente: REEMPLAZO_NO_VIGENTE', () => {
    expect(() =>
      resolverDeclaraciones([{ accion: 'REEMPLAZA', reemplazaDocumentoId: 'otro' }], vigentes),
    ).toThrow(ReemplazoNoVigenteError);
  });

  it('una versión ya reemplazada deja de ser vigente: REEMPLAZO_NO_VIGENTE', () => {
    const tras = versionesVigentes([presentado('p1')], [deSubsanacion('s1', 'p1')]);
    expect(() =>
      resolverDeclaraciones([{ accion: 'REEMPLAZA', reemplazaDocumentoId: 'p1' }], tras),
    ).toThrow(ReemplazoNoVigenteError);
    expect(
      resolverDeclaraciones([{ accion: 'REEMPLAZA', reemplazaDocumentoId: 's1' }], tras),
    ).toHaveLength(1);
  });

  it('AGREGA con un documento indicado es una entrada inválida', () => {
    expect(() =>
      resolverDeclaraciones([{ accion: 'AGREGA', reemplazaDocumentoId: 'p1' }], vigentes),
    ).toThrow(DatosInvalidosError);
  });

  it('REEMPLAZA sin documento es una entrada inválida', () => {
    expect(() => resolverDeclaraciones([{ accion: 'REEMPLAZA' }], vigentes)).toThrow(
      DatosInvalidosError,
    );
  });

  it('no se reemplaza dos veces la misma versión dentro del mismo envío', () => {
    expect(() =>
      resolverDeclaraciones(
        [
          { accion: 'REEMPLAZA', reemplazaDocumentoId: 'p1' },
          { accion: 'REEMPLAZA', reemplazaDocumentoId: 'p1' },
        ],
        vigentes,
      ),
    ).toThrow(DatosInvalidosError);
  });

  it('mantiene el orden de las declaraciones, una por archivo', () => {
    const r = resolverDeclaraciones(
      [
        { accion: 'AGREGA' },
        { accion: 'REEMPLAZA', reemplazaDocumentoId: 'p1' },
        { accion: 'AGREGA' },
      ],
      vigentes,
    );
    expect(r.map((x) => x.accion)).toEqual(['AGREGA', 'REEMPLAZA', 'AGREGA']);
  });
});
