// Ayuda de las pruebas de la bandeja (US3): presenta un trámite VIRTUAL por la API pública, con el
// recorrido completo (código → token → adjunto → presentar), y devuelve el expediente creado.
import { randomUUID } from 'node:crypto';
import { pdfValido } from '../../fixtures/archivos/fabrica.js';
import {
  administradoDePrueba,
  obtenerToken,
  presentar,
  subirAdjunto,
  type ClienteDelPortal,
} from './portal.js';

export interface IngresoVirtual {
  id: string;
  codigo: string;
  claveConsulta: string;
  correo: string;
  documentoId: string;
  contenido: Buffer;
}

export async function presentarVirtual(
  c: ClienteDelPortal,
  tipoTramiteId: string,
  correo: string,
): Promise<IngresoVirtual> {
  const { tokenEnvio } = await obtenerToken(c, correo);
  const contenido = await pdfValido(`solicitud ${randomUUID()}`);
  const adjunto = await subirAdjunto(c, tokenEnvio, 'SOLICITUD', contenido);
  if (adjunto.status !== 201) throw new Error(`Subir el adjunto respondió ${adjunto.status}`);
  const res = await presentar(c, tokenEnvio, {
    ingreso: { tipoTramiteId },
    administrado: administradoDePrueba(correo),
    adjuntos: [adjunto.body.id],
  });
  if (res.status !== 201) {
    throw new Error(`Presentar respondió ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return {
    id: res.body.id as string,
    codigo: res.body.codigo as string,
    claveConsulta: res.body.claveConsulta as string,
    correo,
    documentoId: (res.body.documentos as Array<{ id: string }>)[0]!.id,
    contenido,
  };
}
