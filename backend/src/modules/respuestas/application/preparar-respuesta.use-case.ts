/**
 * PrepararRespuestaUseCase (T024; FR-001, FR-005): ¿puede este usuario responder el expediente?
 * Solo lee: no registra eventos ni toma el bloqueo. No muestra datos del administrado; solo si
 * habrá aviso, y únicamente a quien puede responder.
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { CompuertaExpediente } from '../domain/compuerta-expediente.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { MotivoNoPuedeResponder, PoliticaRespuesta } from '../domain/politica-respuesta.js';

export interface PreparacionRespuesta {
  puedeResponder: boolean;
  motivoNoPuede?: MotivoNoPuedeResponder;
  tieneCorreo?: boolean;
}

export class PrepararRespuestaUseCase {
  constructor(
    private readonly deps: {
      compuerta: Pick<CompuertaExpediente, 'consultar'>;
      expedientes: ConsultaExpedientes;
      politica: PoliticaRespuesta;
    },
  ) {}

  async ejecutar(
    expedienteId: string,
    usuario: { rol: string; areaId: string },
  ): Promise<PreparacionRespuesta> {
    const expediente = await this.deps.expedientes.obtener(expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const estado = await this.deps.compuerta.consultar(expedienteId, usuario.areaId);
    const motivo = this.deps.politica.motivoNoPuede(usuario, estado);
    return motivo === null
      ? { puedeResponder: true, tieneCorreo: expediente.tieneCorreo }
      : { puedeResponder: false, motivoNoPuede: motivo };
  }
}
