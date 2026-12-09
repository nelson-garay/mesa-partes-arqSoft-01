/**
 * Quién puede derivar y con qué destinos (T064; FR-001, FR-007, FR-023, H1-E6). Por ahora solo la
 * derivación de ingreso. RN-04 (no derivar un expediente archivado) llega con la 005.
 */
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  DerivacionMultipleNoPermitidaError,
  ExpedienteYaDerivadoError,
} from '../../../shared/errores.js';

export type MotivoNoPuedeDerivar = 'SIN_PERMISO_DERIVAR' | 'EXPEDIENTE_YA_DERIVADO';

export const sinPermisoDerivar = () =>
  new AccesoDenegadoError(
    'Su área no está habilitada para derivar este expediente.',
    'SIN_PERMISO_DERIVAR',
  );

export class PoliticaDerivacion {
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
}
