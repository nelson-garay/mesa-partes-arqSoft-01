/**
 * Adaptador de Notificaciones para el aviso de observación (ADR-013, ADR-029). Arma el correo con la
 * plantilla `AVISO_OBSERVACION` y lo programa dentro de la unidad de trabajo vigente. El correo del
 * administrado lo obtiene de Recepción solo aquí; nunca sale hacia otras capas.
 */
import type { ModuloNotificaciones } from '../../notificaciones/index.js';
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type { EstadoDeAviso, Notificador } from '../domain/notificador.port.js';
import { mensajeAvisoObservacion } from './plantilla-aviso-observacion.js';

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
    // Sin correo no hay aviso ni error: la observación se ve en la consulta (FR-012).
    if (!datos?.correo) return;
    const contenido = mensajeAvisoObservacion({
      codigo: aviso.expedienteCodigo,
      url: this.deps.avisoUrl,
      institucion: this.deps.institucion,
    });
    await this.deps.notificaciones.programar(
      {
        plantilla: 'AVISO_OBSERVACION',
        destinatario: datos.correo,
        referencia: {
          tipo: 'EXPEDIENTE',
          id: aviso.expedienteId,
          etiqueta: aviso.expedienteCodigo,
        },
        ...contenido,
        // El aviso nunca lleva la clave de consulta (FR-011, FR-036).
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
