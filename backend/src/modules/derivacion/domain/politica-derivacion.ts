/**
 * Quién puede derivar y con qué destinos (T064, T118; FR-001, FR-007, FR-016, FR-017, FR-018,
 * FR-023, H1-E6, H3-E1 a H3-E3). La derivación de ingreso es de Mesa de Partes; la de un área,
 * del personal del área que recibió el expediente (Dirección General incluida, sin permiso
 * aparte). Derivar una devolución recibida llega con la historia 4. RN-04 (no derivar un
 * expediente archivado) llega con la 005.
 */
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  AtencionYaVigenteError,
  DerivacionCambioEstadoError,
  DerivacionMultipleNoPermitidaError,
  ExpedienteYaDerivadoError,
  RecepcionNoConfirmadaError,
} from '../../../shared/errores.js';
import type { EstadoDerivacion } from './estado-derivacion.js';
import type { Finalidad } from './finalidad.js';
import type { SituacionExpediente } from './situacion-expediente.js';

export type MotivoNoPuedeDerivar =
  'SIN_PERMISO_DERIVAR' | 'EXPEDIENTE_YA_DERIVADO' | 'RECEPCION_NO_CONFIRMADA';

export const sinPermisoDerivar = () =>
  new AccesoDenegadoError(
    'Su área no está habilitada para derivar este expediente.',
    'SIN_PERMISO_DERIVAR',
  );

/** Reglas configurables que afectan a quién deriva (research D8; FR-016 y FR-017). */
export interface ReglasDerivacion {
  /** FR-016: una derivación de conocimiento recibida habilita derivar. */
  conocimientoDeriva: boolean;
  /** FR-017: más de un área de atención a la vez. */
  atencionSimultanea: boolean;
}

/** Lo que la política necesita saber de la derivación desde la que se deriva. */
export interface DerivacionDeOrigen {
  id: string;
  areaDestinoId: string;
  finalidad: Finalidad;
  estado: EstadoDerivacion;
}

const ROLES_DE_AREA = ['USUARIO_AREA', 'DIRECCION_GENERAL'];

export class PoliticaDerivacion {
  constructor(
    private readonly reglas: ReglasDerivacion = {
      conocimientoDeriva: false,
      atencionSimultanea: false,
    },
  ) {}

  motivoNoPuedeDerivar(
    usuario: { rol: string },
    expediente: { derivadoEn: Date | null },
  ): MotivoNoPuedeDerivar | null {
    if (usuario.rol !== 'OPERADOR_MESA_PARTES') return 'SIN_PERMISO_DERIVAR';
    return expediente.derivadoEn ? 'EXPEDIENTE_YA_DERIVADO' : null;
  }

  exigirDerivarIngreso(
    usuario: { rol: string; areaId: string },
    expediente: { derivadoEn: Date | null },
    areasDestino: readonly string[],
  ): void {
    const motivo = this.motivoNoPuedeDerivar(usuario, expediente);
    if (motivo === 'SIN_PERMISO_DERIVAR') throw sinPermisoDerivar();
    if (motivo === 'EXPEDIENTE_YA_DERIVADO') throw new ExpedienteYaDerivadoError();
    // La historia 5 admitirá varios destinos en los documentos de comunicación (FR-024).
    if (areasDestino.length > 1) throw new DerivacionMultipleNoPermitidaError();
    if (areasDestino.includes(usuario.areaId)) throw new AreaDestinoIgualOrigenError();
  }

  /**
   * Para preparar el diálogo: si el área del usuario puede derivar y desde cuál de sus
   * derivaciones vigentes (FR-001). Con una de atención y otra de conocimiento, se usa la de
   * atención: es la que se cierra (FR-018).
   */
  motivoNoPuedeDerivarDesdeArea(
    usuario: { rol: string; areaId: string },
    vigentes: ReadonlyArray<Pick<DerivacionDeOrigen, 'id' | 'finalidad' | 'estado'>>,
  ): { motivo: MotivoNoPuedeDerivar | null; desdeId: string | null } {
    const sinPermiso = { motivo: 'SIN_PERMISO_DERIVAR' as const, desdeId: null };
    if (!ROLES_DE_AREA.includes(usuario.rol)) return sinPermiso;
    const habilitantes = vigentes.filter((d) => this.habilita(d.finalidad));
    if (habilitantes.length === 0) return sinPermiso;
    const recibidas = habilitantes.filter((d) => d.estado === 'RECIBIDA');
    if (recibidas.length === 0) {
      return { motivo: 'RECEPCION_NO_CONFIRMADA', desdeId: null };
    }
    const elegida = recibidas.find((d) => d.finalidad === 'ATENCION') ?? recibidas[0]!;
    return { motivo: null, desdeId: elegida.id };
  }

  /**
   * Valida derivar desde una derivación del área (H3-E1 a H3-E4). La ajena o la de un rol sin
   * permiso es 403 sin revelar su estado; la de otro estado es 409 (D2).
   */
  exigirDerivarDesdeArea(
    usuario: { rol: string; areaId: string },
    desde: DerivacionDeOrigen,
    areasDestino: readonly string[],
  ): void {
    if (!ROLES_DE_AREA.includes(usuario.rol) || desde.areaDestinoId !== usuario.areaId) {
      throw sinPermisoDerivar();
    }
    if (desde.estado === 'DEVUELTA' || desde.estado === 'DERIVADA') {
      throw new DerivacionCambioEstadoError(desde.estado);
    }
    if (!this.habilita(desde.finalidad)) throw sinPermisoDerivar();
    if (desde.estado === 'PENDIENTE_RECEPCION') throw new RecepcionNoConfirmadaError();
    // La historia 5 admitirá varios destinos en los documentos de comunicación (FR-024).
    if (areasDestino.length > 1) throw new DerivacionMultipleNoPermitidaError();
    if (areasDestino.includes(usuario.areaId)) throw new AreaDestinoIgualOrigenError();
  }

  /**
   * FR-018: derivar para atención lo que se recibió para atención cierra la derivación del área.
   * Derivar solo para conocimiento no la cierra, ni tampoco derivar desde una de conocimiento.
   */
  cierraAlDerivar(desde: { finalidad: Finalidad }, destino: Finalidad): boolean {
    return desde.finalidad === 'ATENCION' && destino === 'ATENCION';
  }

  /** FR-017: con la regla en no, el expediente no tiene dos áreas de atención vigentes. */
  exigirAtencionUnica(
    situacion: SituacionExpediente,
    cierraId: string | null,
    destino: Finalidad,
  ): void {
    if (this.reglas.atencionSimultanea || destino !== 'ATENCION') return;
    if (situacion.atencionesVigentes().some((d) => d.id !== cierraId)) {
      throw new AtencionYaVigenteError();
    }
  }

  private habilita(finalidad: Finalidad): boolean {
    return finalidad === 'ATENCION' || this.reglas.conocimientoDeriva;
  }
}
