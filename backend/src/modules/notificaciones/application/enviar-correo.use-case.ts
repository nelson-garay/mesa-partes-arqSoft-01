/**
 * EnviarCorreoUseCase (T045; research D7, D13). Lo ejecuta el worker de pg-boss por cada intento:
 * 1. lee el envío y descifra su contenido con su id como AAD (fuera de toda transacción);
 * 2. envía por SMTP, sin tener filas bloqueadas mientras espera al servidor;
 * 3. en una transacción, registra el resultado y su evento, y borra el contenido al terminar.
 * Devuelve REINTENTAR cuando pg-boss debe volver a intentarlo.
 */
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { Cifrador } from '../domain/cifrador.port.js';
import { clasificarErrorSmtp } from '../domain/clasificar-error-smtp.js';
import type { CausaFallo } from '../domain/envio.js';
import type { EnvioCorreo } from '../domain/envio-correo.port.js';
import type { RepositorioEnvios } from '../domain/envio.repository.js';
import { deserializarContenido, type ContenidoCorreo } from '../domain/mensaje-correo.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export type ResultadoIntento =
  | { resultado: 'ENVIADO' }
  | { resultado: 'REINTENTAR'; causa: CausaFallo }
  | { resultado: 'FALLIDO'; causa: CausaFallo }
  | { resultado: 'NADA' };

const SISTEMA = { tipo: 'SISTEMA' as const };

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class EnviarCorreoUseCase {
  constructor(
    private readonly deps: {
      envios: RepositorioEnvios;
      cifrador: Cifrador;
      correo: EnvioCorreo;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
      logger: Pick<Logger, 'error' | 'warn'>;
    },
  ) {}

  async ejecutar(
    envioId: string,
    intento: { intento: number; ultimoIntento: boolean },
  ): Promise<ResultadoIntento> {
    const envio = await this.deps.envios.obtener(envioId);
    if (!envio || envio.estado !== 'PENDIENTE' || !envio.contenidoCifrado)
      return { resultado: 'NADA' };

    let contenido: ContenidoCorreo;
    try {
      contenido = deserializarContenido(
        this.deps.cifrador.descifrar(envio.contenidoCifrado, envio.id),
      );
    } catch {
      return this.registrarContenidoInvalido(envioId, intento.intento);
    }

    try {
      await this.deps.correo.enviar({
        destinatario: envio.destinatario,
        asunto: contenido.asunto,
        texto: contenido.texto,
        html: contenido.html,
        adjuntos: contenido.adjuntos,
      });
    } catch (error) {
      return this.registrarFallo(envioId, intento, error);
    }
    return this.registrarEnviado(envioId, intento.intento);
  }

  private async registrarEnviado(envioId: string, intento: number): Promise<ResultadoIntento> {
    return this.deps.uow.ejecutar(async () => {
      const envio = await this.deps.envios.obtener(envioId, { bloquear: true });
      if (!envio || envio.estado !== 'PENDIENTE') return { resultado: 'NADA' as const };
      envio.registrarEnviado(this.deps.reloj.ahora());
      await this.deps.envios.guardar(envio);
      await this.deps.historial.registrar({
        actor: SISTEMA,
        accion: 'NOTIFICACION_ENVIADA',
        entidad: { tipo: 'NOTIFICACION', id: envio.id, etiqueta: envio.referencia.etiqueta },
        detalle: { intento, plantilla: envio.plantilla },
      });
      return { resultado: 'ENVIADO' as const };
    });
  }

  private async registrarFallo(
    envioId: string,
    intento: { intento: number; ultimoIntento: boolean },
    error: unknown,
  ): Promise<ResultadoIntento> {
    const causa = clasificarErrorSmtp(error);
    const codigoSmtp = (error as { responseCode?: unknown }).responseCode;
    if (causa === 'CONFIGURACION') {
      // Afecta a TODOS los envíos: alerta para TI (research D7).
      this.deps.logger.error(
        {
          alerta: 'SMTP_CONFIGURACION',
          envioId,
          codigo: (error as { code?: unknown }).code,
          codigoSmtp,
        },
        'El servidor de correo rechazó la conexión o la autenticación: revise la cuenta SMTP',
      );
    }
    return this.deps.uow.ejecutar(async () => {
      const envio = await this.deps.envios.obtener(envioId, { bloquear: true });
      if (!envio || envio.estado !== 'PENDIENTE') return { resultado: 'NADA' as const };
      const { definitivo } = envio.registrarFallo({
        causa,
        mensaje: mensajeDeError(error),
        ultimoIntento: intento.ultimoIntento,
        ahora: this.deps.reloj.ahora(),
      });
      await this.deps.envios.guardar(envio);
      await this.deps.historial.registrar({
        actor: SISTEMA,
        accion: 'NOTIFICACION_FALLIDA',
        entidad: { tipo: 'NOTIFICACION', id: envio.id, etiqueta: envio.referencia.etiqueta },
        detalle: {
          intento: intento.intento,
          definitivo,
          causa,
          ...(typeof codigoSmtp === 'number' ? { codigoSmtp } : {}),
        },
      });
      return definitivo
        ? { resultado: 'FALLIDO' as const, causa }
        : { resultado: 'REINTENTAR' as const, causa };
    });
  }

  private async registrarContenidoInvalido(
    envioId: string,
    intento: number,
  ): Promise<ResultadoIntento> {
    this.deps.logger.error({ envioId }, 'El contenido cifrado del envío no corresponde a su id');
    return this.deps.uow.ejecutar(async () => {
      const envio = await this.deps.envios.obtener(envioId, { bloquear: true });
      if (!envio || envio.estado !== 'PENDIENTE') return { resultado: 'NADA' as const };
      envio.registrarContenidoInvalido(this.deps.reloj.ahora());
      await this.deps.envios.guardar(envio);
      await this.deps.historial.registrar({
        actor: SISTEMA,
        accion: 'NOTIFICACION_FALLIDA',
        entidad: { tipo: 'NOTIFICACION', id: envio.id, etiqueta: envio.referencia.etiqueta },
        detalle: { intento, definitivo: true, causa: 'CONTENIDO_INVALIDO' },
      });
      return { resultado: 'FALLIDO' as const, causa: 'CONTENIDO_INVALIDO' as const };
    });
  }
}
