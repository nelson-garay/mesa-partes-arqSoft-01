/**
 * Versiones de los documentos de un expediente (HU12, FR-022, FR-023; ADR-024). Dominio puro: calcula
 * cuáles versiones están vigentes y valida lo que declara el administrado al subsanar. Nada se
 * sobrescribe ni se borra: reemplazar agrega una versión nueva y la anterior deja de ser vigente.
 *
 * Citas de data-model.md: `documento_subsanacion.declaracion` (en el dominio y la API, `accion`:
 * AGREGA | REEMPLAZA), `documento_subsanacion.reemplaza_documento_id`,
 * `documento_subsanacion.reemplaza_origen` y `documento_subsanacion.clase`.
 */
import { DatosInvalidosError, ReemplazoNoVigenteError } from '../../../shared/errores.js';

export type AccionDeDocumento = 'AGREGA' | 'REEMPLAZA';
export type OrigenDeVersion = 'RECEPCION' | 'SUBSANACION';
export type ClaseDeDocumento = 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';

/** Una versión de un documento del expediente, de donde venga. */
export interface VersionDeDocumento {
  id: string;
  origen: OrigenDeVersion;
  clase: ClaseDeDocumento;
  nombre: string;
  incorporadoEn: Date;
}

/** Lo que el administrado declara por cada archivo (una entrada por archivo y en su orden). */
export interface DeclaracionDeDocumento {
  accion: AccionDeDocumento;
  reemplazaDocumentoId?: string;
}

/** La declaración ya comprobada contra las versiones vigentes. */
export interface DeclaracionResuelta {
  accion: AccionDeDocumento;
  /** La versión que reemplaza (nulo si agrega). */
  reemplaza: { id: string; origen: OrigenDeVersion } | null;
  /** La del documento reemplazado, o `DOCUMENTO` si agrega [PROPUESTA]. */
  clase: ClaseDeDocumento;
}

/** Los documentos de Recepción y de subsanaciones anteriores, sin los que alguna fila reemplaza. */
export function versionesVigentes(
  presentados: ReadonlyArray<Omit<VersionDeDocumento, 'origen'>>,
  deSubsanaciones: ReadonlyArray<
    Omit<VersionDeDocumento, 'origen'> & { reemplazaDocumentoId: string | null }
  >,
): VersionDeDocumento[] {
  const reemplazados = new Set(
    deSubsanaciones.flatMap((d) => (d.reemplazaDocumentoId ? [d.reemplazaDocumentoId] : [])),
  );
  return [
    ...presentados.map((d): VersionDeDocumento => ({ ...d, origen: 'RECEPCION' })),
    ...deSubsanaciones.map((d): VersionDeDocumento => ({
      id: d.id,
      clase: d.clase,
      nombre: d.nombre,
      incorporadoEn: d.incorporadoEn,
      origen: 'SUBSANACION',
    })),
  ].filter((v) => !reemplazados.has(v.id));
}

/**
 * Comprueba una declaración por archivo contra las versiones vigentes:
 * - `AGREGA` no indica documento; `REEMPLAZA` sí (400 ENTRADA_INVALIDA);
 * - un reemplazo apunta a una versión vigente del mismo expediente: si no existe, es de otro
 *   expediente o ya fue reemplazada → 409 REEMPLAZO_NO_VIGENTE (se rechaza todo el envío);
 * - no se reemplaza dos veces la misma versión dentro del mismo envío (400).
 */
export function resolverDeclaraciones(
  declaraciones: readonly DeclaracionDeDocumento[],
  vigentes: readonly VersionDeDocumento[],
): DeclaracionResuelta[] {
  const porId = new Map(vigentes.map((v) => [v.id, v]));
  const yaReemplazadas = new Set<string>();
  return declaraciones.map((d, i) => {
    const campo = `declaraciones[${i}]`;
    if (d.accion === 'AGREGA') {
      if (d.reemplazaDocumentoId !== undefined) {
        throw new DatosInvalidosError(
          campo,
          'Un documento que se agrega no indica a cuál reemplaza.',
        );
      }
      return { accion: 'AGREGA', reemplaza: null, clase: 'DOCUMENTO' };
    }
    if (d.reemplazaDocumentoId === undefined) {
      throw new DatosInvalidosError(campo, 'Indique qué documento reemplaza este archivo.');
    }
    const destino = porId.get(d.reemplazaDocumentoId);
    if (!destino) throw new ReemplazoNoVigenteError();
    if (yaReemplazadas.has(destino.id)) {
      throw new DatosInvalidosError(campo, 'No puede reemplazar dos veces el mismo documento.');
    }
    yaReemplazadas.add(destino.id);
    return {
      accion: 'REEMPLAZA',
      reemplaza: { id: destino.id, origen: destino.origen },
      clase: destino.clase,
    };
  });
}
