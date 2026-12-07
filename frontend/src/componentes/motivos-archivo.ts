/**
 * Mensajes sencillos de cada motivo de rechazo de un archivo (FR-007; research D1;
 * contracts/openapi.yaml › ProblemaArchivo). Para quien presenta un trámite y no es técnico.
 */
import { ErrorApi } from '../api/cliente';

const MENSAJES: Record<string, string> = {
  ARCHIVO_MUY_GRANDE:
    'El archivo es demasiado grande. Reduzca su tamaño (máximo 10 MB) e inténtelo de nuevo.',
  ENVIO_MUY_GRANDE: 'Los archivos suman demasiado. Quite alguno o redúzcalos.',
  TIPO_NO_PERMITIDO: 'Solo se aceptan archivos PDF o ZIP.',
  PDF_ILEGIBLE: 'El PDF está dañado o no se puede leer. Genérelo de nuevo.',
  PDF_PROTEGIDO: 'El PDF tiene contraseña o protección. Quítela y vuelva a subirlo.',
  PDF_CONTENIDO_ACTIVO:
    'El PDF contiene elementos activos (código o archivos incrustados) que no se aceptan. Ábralo en su lector de PDF y use «Imprimir como PDF» para guardar una copia limpia.',
  ZIP_DANADO: 'El ZIP está dañado o no se puede leer. Créelo de nuevo.',
  ZIP_CIFRADO: 'El ZIP tiene contraseña. Quítela y vuelva a subirlo.',
  ZIP_ANIDADO: 'El ZIP contiene otros archivos comprimidos, que no se aceptan.',
  ZIP_CONTENIDO_NO_PERMITIDO: 'El ZIP solo puede contener archivos PDF.',
  ZIP_DEMASIADO_GRANDE: 'El contenido del ZIP es demasiado grande o tiene demasiados archivos.',
};

export const TEXTO_VERIFICACION_VENCIDA =
  'La verificación venció. Verifique su correo de nuevo para continuar.';

/** El mensaje para el usuario ante un error al subir un archivo. */
export function mensajeDeRechazo(error: unknown): string {
  if (!(error instanceof ErrorApi)) return 'No se pudo subir el archivo. Intente nuevamente.';
  const { problema } = error;
  // 413 sin cuerpo JSON: lo respondió Caddy, no el backend (research D10).
  if (error.status === 413)
    return MENSAJES[problema.motivo as string] ?? MENSAJES.ARCHIVO_MUY_GRANDE!;
  if (error.status === 401) return TEXTO_VERIFICACION_VENCIDA;
  if (error.status === 429) return error.message;
  if (error.status === 0) return error.message;
  const base = MENSAJES[problema.motivo as string];
  if (base) {
    const entrada = problema.entrada as string | undefined;
    return entrada ? `${base} (archivo dentro del ZIP: ${entrada})` : base;
  }
  return 'No se pudo subir el archivo. Intente nuevamente.';
}
