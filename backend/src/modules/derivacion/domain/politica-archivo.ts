/**
 * Quién puede archivar un expediente y con qué motivo (T086; 005 research D5; FR-020 a FR-022;
 * H4-E1 a E5 y E9). Pura: la situación del expediente se lee bajo su bloqueo y llega aquí.
 *
 * - Un área (Usuario de área o Dirección General): con una derivación de ATENCIÓN recibida y sin
 *   ninguna derivación del área pendiente de recepción. «Haber respondido antes» es configurable.
 * - Mesa de Partes (Operador): solo un expediente por derivar (sin derivaciones) o cuya única
 *   derivación vigente es una devolución recibida por Mesa de Partes.
 * - El motivo es obligatorio (1 a 2000 caracteres).
 */
import {
  AccesoDenegadoError,
  ArchivoExigeRespuestaError,
  DatosInvalidosError,
  ExpedienteArchivadoError,
  ReglaNegocioError,
} from '../../../shared/errores.js';
import type { SituacionExpediente } from './situacion-expediente.js';

export type TituloArchivo = 'AREA' | 'MESA_DE_PARTES';

export type MotivoNoPuedeArchivar =
  | 'SIN_PERMISO_ARCHIVAR'
  | 'SIN_ATENCION_VIGENTE'
  | 'SOLO_CONOCIMIENTO'
  | 'MESA_DE_PARTES_NO_ARCHIVA'
  | 'DERIVACION_PENDIENTE_DE_RECEPCION'
  | 'EXPEDIENTE_ARCHIVADO'
  | 'ARCHIVO_EXIGE_RESPUESTA';

export const MOTIVO_MAXIMO = 2000;
const ROLES_DE_AREA = ['USUARIO_AREA', 'DIRECCION_GENERAL'];
const OPERADOR = 'OPERADOR_MESA_PARTES';

const DENEGADOS: Record<string, string> = {
  SIN_PERMISO_ARCHIVAR: 'Su rol no puede archivar expedientes.',
  SIN_ATENCION_VIGENTE: 'Su área no tiene la atención vigente de este expediente.',
  SOLO_CONOCIMIENTO: 'Su área recibió este expediente solo para conocimiento: no puede archivarlo.',
  MESA_DE_PARTES_NO_ARCHIVA:
    'Mesa de Partes solo archiva un expediente por derivar o una devolución recibida.',
};

export interface ReglasArchivo {
  /** FR-020 (`ARCHIVO_EXIGE_RESPUESTA`, valor inicial no): el área debe haber respondido antes. */
  exigeRespuesta: boolean;
}

export class PoliticaArchivo {
  constructor(private readonly reglas: ReglasArchivo = { exigeRespuesta: false }) {}

  /** Si hay que consultar las respuestas del área antes de decidir. */
  get exigeRespuesta(): boolean {
    return this.reglas.exigeRespuesta;
  }

  titulo(rol: string): TituloArchivo | null {
    if (ROLES_DE_AREA.includes(rol)) return 'AREA';
    return rol === OPERADOR ? 'MESA_DE_PARTES' : null;
  }

  /**
   * Para preparar el diálogo y para decidir: null si puede archivar; si no, el motivo. El orden es
   * el de las respuestas: permiso y competencia (403), archivado y pendientes (409).
   */
  motivoNoPuedeArchivar(
    usuario: { rol: string; areaId: string },
    situacion: SituacionExpediente,
    haRespondido: boolean,
  ): MotivoNoPuedeArchivar | null {
    const titulo = this.titulo(usuario.rol);
    if (!titulo) return 'SIN_PERMISO_ARCHIVAR';
    const vigentes = situacion.vigentesDe(usuario.areaId);
    if (titulo === 'AREA') {
      if (vigentes.length === 0) return 'SIN_ATENCION_VIGENTE';
      if (!vigentes.some((d) => d.finalidad === 'ATENCION')) return 'SOLO_CONOCIMIENTO';
    } else if (!this.mesaPuede(usuario.areaId, situacion)) {
      return 'MESA_DE_PARTES_NO_ARCHIVA';
    }
    if (situacion.archivado) return 'EXPEDIENTE_ARCHIVADO';
    if (vigentes.some((d) => d.estado === 'PENDIENTE_RECEPCION'))
      return 'DERIVACION_PENDIENTE_DE_RECEPCION';
    if (titulo === 'AREA' && this.reglas.exigeRespuesta && !haRespondido) {
      return 'ARCHIVO_EXIGE_RESPUESTA';
    }
    return null;
  }

  /** Valida y devuelve el título y el motivo normalizado; si no se puede, lanza el error. */
  exigirArchivar(
    usuario: { rol: string; areaId: string },
    situacion: SituacionExpediente,
    entrada: { motivo: string; haRespondido: boolean },
  ): { titulo: TituloArchivo; motivo: string } {
    const motivoNo = this.motivoNoPuedeArchivar(usuario, situacion, entrada.haRespondido);
    if (motivoNo) throw errorDe(motivoNo);
    const motivo = entrada.motivo.trim();
    if (motivo.length < 1 || motivo.length > MOTIVO_MAXIMO) {
      throw new DatosInvalidosError(
        'motivo',
        `El motivo es obligatorio y admite hasta ${MOTIVO_MAXIMO} caracteres.`,
      );
    }
    return { titulo: this.titulo(usuario.rol)!, motivo };
  }

  /** Por derivar (sin derivaciones), o su única vigente es una devolución dirigida a Mesa de Partes. */
  private mesaPuede(areaId: string, situacion: SituacionExpediente): boolean {
    const todas = situacion.todas();
    if (todas.length === 0) return true;
    const vigentes = todas.filter(
      (d) => d.estado === 'PENDIENTE_RECEPCION' || d.estado === 'RECIBIDA',
    );
    return (
      vigentes.length === 1 &&
      vigentes[0]!.esDevolucion === true &&
      vigentes[0]!.areaDestinoId === areaId
    );
  }
}

function errorDe(motivo: MotivoNoPuedeArchivar): Error {
  if (motivo === 'EXPEDIENTE_ARCHIVADO') return new ExpedienteArchivadoError();
  if (motivo === 'DERIVACION_PENDIENTE_DE_RECEPCION') {
    return new ReglaNegocioError(
      'Confirme o devuelva la derivación pendiente antes de archivar el expediente.',
      motivo,
    );
  }
  if (motivo === 'ARCHIVO_EXIGE_RESPUESTA') return new ArchivoExigeRespuestaError();
  return new AccesoDenegadoError(DENEGADOS[motivo], motivo);
}
