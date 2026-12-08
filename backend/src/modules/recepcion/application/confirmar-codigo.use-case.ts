/**
 * ConfirmarCodigoUseCase (T071; FR-004; research D6). No registra evento: la confirmación queda en
 * la fila de la verificación y, al enviar el trámite, en el detalle de EXPEDIENTE_REGISTRADO.
 * Un código incorrecto SÍ debe contar el intento: por eso el estado se guarda y se confirma la
 * transacción ANTES de informar el error.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  CodigoVerificacionError,
  NoEncontradoError,
  type MotivoCodigoVerificacion,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import type { ConfigVerificacion, ResultadoConfirmacion } from '../domain/verificacion-correo.js';

const MENSAJES: Record<MotivoCodigoVerificacion, string> = {
  CODIGO_INCORRECTO: 'El código no es correcto.',
  CODIGO_VENCIDO: 'El código venció o ya se usó. Pida un código nuevo.',
  INTENTOS_AGOTADOS: 'Se agotaron los intentos de este código. Pida un código nuevo.',
};

export class ConfirmarCodigoUseCase {
  constructor(
    private readonly deps: {
      verificaciones: RepositorioVerificaciones;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
      config: ConfigVerificacion;
    },
  ) {}

  async ejecutar(entrada: {
    id: string;
    codigo: string;
  }): Promise<{ tokenEnvio: string; tokenExpiraEn: Date }> {
    const resultado: ResultadoConfirmacion = await this.deps.uow.ejecutar(async () => {
      const verificacion = await this.deps.verificaciones.obtenerParaActualizar(entrada.id);
      if (!verificacion) {
        throw new NoEncontradoError(
          'No se encontró la verificación.',
          'VERIFICACION_NO_ENCONTRADA',
        );
      }
      const r = verificacion.confirmar(entrada.codigo, this.deps.reloj.ahora(), this.deps.config);
      await this.deps.verificaciones.guardar(verificacion);
      return r;
    });
    if (!resultado.confirmada) {
      throw new CodigoVerificacionError(
        resultado.motivo,
        resultado.intentosRestantes,
        resultado.motivo === 'CODIGO_INCORRECTO'
          ? `${MENSAJES.CODIGO_INCORRECTO} Le quedan ${resultado.intentosRestantes} intentos.`
          : MENSAJES[resultado.motivo],
      );
    }
    return { tokenEnvio: resultado.tokenEnvio, tokenExpiraEn: resultado.tokenExpiraEn };
  }
}
