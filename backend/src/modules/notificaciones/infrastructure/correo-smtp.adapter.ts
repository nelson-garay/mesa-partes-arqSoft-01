/**
 * Adaptador SMTP con nodemailer (T042; ADR-005, ADR-013). Devuelve el error del servidor tal
 * cual (code, responseCode, command, rejected) para que lo clasifique el dominio. Sin servidor
 * configurado (cuenta institucional pendiente) falla con `ECONFIG`, que es CONFIGURACION.
 */
import nodemailer from 'nodemailer';
import type { CorreoSaliente, EnvioCorreo } from '../domain/envio-correo.port.js';

export interface ConfigSmtp {
  servidor?: string;
  puerto: number;
  seguro: boolean;
  usuario?: string;
  clave?: string;
  remitente: string;
}

export class CorreoSmtpAdapter implements EnvioCorreo {
  private transporte: ReturnType<typeof nodemailer.createTransport> | null = null;

  constructor(private readonly config: ConfigSmtp) {}

  private obtenerTransporte() {
    if (!this.config.servidor) {
      throw Object.assign(new Error('No hay servidor SMTP configurado (SMTP_SERVIDOR)'), {
        code: 'ECONFIG',
      });
    }
    this.transporte ??= nodemailer.createTransport({
      host: this.config.servidor,
      port: this.config.puerto,
      secure: this.config.seguro,
      ...(this.config.usuario
        ? { auth: { user: this.config.usuario, pass: this.config.clave ?? '' } }
        : {}),
      connectionTimeout: 30_000,
      greetingTimeout: 30_000,
      socketTimeout: 60_000,
    });
    return this.transporte;
  }

  async enviar(correo: CorreoSaliente): Promise<void> {
    await this.obtenerTransporte().sendMail({
      from: this.config.remitente,
      to: correo.destinatario,
      subject: correo.asunto,
      text: correo.texto,
      html: correo.html,
      attachments: correo.adjuntos.map((a) => ({
        filename: a.nombre,
        content: a.contenido,
        contentType: a.tipo,
      })),
    });
  }
}
