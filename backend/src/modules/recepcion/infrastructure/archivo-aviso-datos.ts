/**
 * Aviso de finalidad del tratamiento de los datos (T119; FR-019, Ley N.° 29733, research D12).
 * El texto NO está en el código: sale de un archivo que el instituto edita sin cambiar el sistema.
 * Se carga al arrancar; si falta, el backend no arranca. Las líneas que empiezan con `#` son
 * comentarios para TI y no se muestran. Esta funcionalidad no redacta el texto legal definitivo.
 */
import { readFile } from 'node:fs/promises';

import type { AvisoDatos } from '../domain/aviso-datos.js';

export async function cargarAvisoDatos(ruta: string, validado: boolean): Promise<AvisoDatos> {
  let contenido: string;
  try {
    contenido = await readFile(ruta, 'utf8');
  } catch (error) {
    throw new Error(
      `No se pudo leer el aviso de finalidad de los datos (AVISO_DATOS_RUTA=${ruta}): ` +
        `${(error as Error).message}. El formulario no puede pedir datos sin ese aviso (FR-019).`,
      { cause: error },
    );
  }
  const texto = contenido
    .split(/\r?\n/)
    .filter((linea) => !linea.startsWith('#'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (texto.length === 0) {
    throw new Error(`El aviso de finalidad de los datos (${ruta}) está vacío.`);
  }
  return { texto, pendienteValidacion: !validado };
}
