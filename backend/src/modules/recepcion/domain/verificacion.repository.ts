/** Puerto RepositorioVerificaciones (T068; data-model.md › verificacion_correo.*). */
import type { VerificacionCorreo } from './verificacion-correo.js';

export interface RepositorioVerificaciones {
  crear(verificacion: VerificacionCorreo): Promise<void>;
  /** La verificación con FOR UPDATE, o null. */
  obtenerParaActualizar(id: string): Promise<VerificacionCorreo | null>;
  /** Persiste intentos, confirmación y token (lo único que cambia al confirmar). */
  guardar(verificacion: VerificacionCorreo): Promise<void>;
  /**
   * Fechas de creación de los códigos de ese correo desde `desde`, de la más antigua a la más
   * reciente. Serializa a los solicitantes del mismo correo hasta el commit (límite exacto).
   */
  fechasDelCorreoDesde(correo: string, desde: Date): Promise<Date[]>;
  /** Sin bloqueo: para validar el token antes de recibir un archivo. */
  buscarPorTokenHash(tokenHash: Buffer): Promise<VerificacionCorreo | null>;
  /** Con FOR UPDATE: dentro de la transacción de la presentación. */
  bloquearPorTokenHash(tokenHash: Buffer): Promise<VerificacionCorreo | null>;
  /** Consume el token (`usada_en`). */
  consumirToken(id: string, usadaEn: Date): Promise<void>;
  /** Anota el expediente registrado con este token (`expediente_id`). */
  anotarExpediente(id: string, expedienteId: string): Promise<void>;
  /** Borra las vencidas antes de `antes` y devuelve cuántas fueron. */
  borrarVencidas(antes: Date): Promise<number>;
}
