/**
 * Adaptador de Notificaciones para el aviso de respuesta (T027; ADR-013, research D12). Arma el
 * correo con la plantilla `AVISO_RESPUESTA` y lo programa dentro de la unidad de trabajo vigente.
 * El correo del administrado lo obtiene de Recepción solo aquí; nunca sale hacia otras capas.
 */
import type { ModuloNotificaciones } from '../../notificaciones/index.js';
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type { EstadoDeAviso, Notificador } from '../domain/notificador.port.js';
import { mensajeAvisoRespuesta } from './plantilla-aviso-respuesta.js';

export class NotificacionesAdapter implements Notificador {
  constructor(
    private readonly deps: {
      notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe'>;
      expedientes: Pick<ModuloRecepcion['expedientes'], 'datosParaRespuesta'>;
      /** RESPUESTA_AVISO_URL. */
      avisoUrl: string;
      institucion: string;
    },
  ) {}

  async programarAviso(
    aviso: { expedienteId: string; expedienteCodigo: string },
    opciones: { envioId: string },
  ): Promise<void> {
    const datos = await this.deps.expedientes.datosParaRespuesta(aviso.expedienteId);
    // Sin correo no hay aviso ni error: la respuesta se ve en la consulta (D12).
    if (!datos?.correo) return;
    const contenido = mensajeAvisoRespuesta({
      codigo: aviso.expedienteCodigo,
      url: this.deps.avisoUrl,
      institucion: this.deps.institucion,
    });
    await this.deps.notificaciones.programar(
      {
        plantilla: 'AVISO_RESPUESTA',
        destinatario: datos.correo,
        referencia: {
          tipo: 'EXPEDIENTE',
          id: aviso.expedienteId,
          etiqueta: aviso.expedienteCodigo,
        },
        ...contenido,
        // El aviso nunca lleva la clave de consulta (FR-006).
        incluyeClave: false,
      },
      { envioId: opciones.envioId },
    );
  }

  async estadosDe(expedienteId: string): Promise<Map<string, EstadoDeAviso>> {
    const envios = await this.deps.notificaciones.enviosDe({
      tipo: 'EXPEDIENTE',
      id: expedienteId,
    });
    return new Map(
      envios.map((e) => [e.id, { estado: e.estado, intentos: e.intentos, enviadoEn: e.enviadoEn }]),
    );
  }
}
