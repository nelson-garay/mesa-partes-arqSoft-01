/**
 * Mensaje de correo que entrega quien notifica (contracts/api-publica-modulos.md › MensajeCorreo).
 * Notificaciones no lo arma: solo lo guarda cifrado y lo envía (research D13).
 */
export type PlantillaCorreo =
  'CODIGO_VERIFICACION' | 'CARGO_RECEPCION' | 'AVISO_RESPUESTA' | 'AVISO_OBSERVACION';
export type TipoReferencia = 'EXPEDIENTE' | 'VERIFICACION_CORREO';

export interface AdjuntoCorreo {
  nombre: string;
  tipo: 'application/pdf';
  contenido: Buffer;
}

export interface MensajeCorreo {
  plantilla: PlantillaCorreo;
  destinatario: string;
  referencia: { tipo: TipoReferencia; id: string; etiqueta: string };
  asunto: string;
  texto: string;
  html: string;
  /** Vacío si el PDF del cargo no se pudo generar (research D3). */
  adjuntos?: AdjuntoCorreo[];
  /** Solo el primer cargo lleva la clave de consulta (FR-017). */
  incluyeClave: boolean;
}

/** Lo que se cifra: el asunto, los textos y los adjuntos (research D13). */
interface ContenidoSerializado {
  asunto: string;
  texto: string;
  html: string;
  adjuntos: Array<{ nombre: string; tipo: 'application/pdf'; contenido: string }>;
}

export interface ContenidoCorreo {
  asunto: string;
  texto: string;
  html: string;
  adjuntos: AdjuntoCorreo[];
}

export function serializarContenido(m: MensajeCorreo): Buffer {
  const datos: ContenidoSerializado = {
    asunto: m.asunto,
    texto: m.texto,
    html: m.html,
    adjuntos: (m.adjuntos ?? []).map((a) => ({
      nombre: a.nombre,
      tipo: a.tipo,
      contenido: a.contenido.toString('base64'),
    })),
  };
  return Buffer.from(JSON.stringify(datos), 'utf8');
}

export function deserializarContenido(datos: Buffer): ContenidoCorreo {
  const c = JSON.parse(datos.toString('utf8')) as ContenidoSerializado;
  return {
    asunto: c.asunto,
    texto: c.texto,
    html: c.html,
    adjuntos: c.adjuntos.map((a) => ({
      nombre: a.nombre,
      tipo: a.tipo,
      contenido: Buffer.from(a.contenido, 'base64'),
    })),
  };
}

/** j***@dominio: el correo enmascarado que pueden mostrar los eventos (minimización, Ley 29733). */
export function enmascararCorreo(correo: string): string {
  const [usuario = '', dominio = ''] = correo.split('@');
  return `${usuario.slice(0, 1)}***@${dominio}`;
}
