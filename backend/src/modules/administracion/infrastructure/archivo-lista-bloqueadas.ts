/**
 * ArchivoListaBloqueadas (T057, research D1): carga al arrancar `config/contrasenas-comunes.txt`
 * y `config/terminos-institucionales.txt`, y normaliza cada entrada a su forma comparable.
 * Las listas se amplían editando los archivos, sin cambiar código.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ListaBloqueadas } from '../domain/lista-bloqueadas.port.js';
import { formaComparable } from '../domain/politica-contrasena.js';

async function leerEntradas(ruta: string): Promise<string[]> {
  const contenido = await readFile(ruta, 'utf8');
  return contenido
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter((linea) => linea !== '' && !linea.startsWith('#'))
    .map(formaComparable)
    .filter((entrada) => entrada !== '');
}

export class ArchivoListaBloqueadas implements ListaBloqueadas {
  private constructor(
    private readonly comunes: ReadonlySet<string>,
    private readonly terminos: readonly string[],
  ) {}

  /** `directorio` por defecto: `config/` del directorio de trabajo (/app/config en el contenedor). */
  static async cargar(directorio = path.resolve('config')): Promise<ArchivoListaBloqueadas> {
    const [comunes, terminos] = await Promise.all([
      leerEntradas(path.join(directorio, 'contrasenas-comunes.txt')),
      leerEntradas(path.join(directorio, 'terminos-institucionales.txt')),
    ]);
    return new ArchivoListaBloqueadas(new Set(comunes), [...new Set(terminos)]);
  }

  esComun(clave: string): boolean {
    return this.comunes.has(clave);
  }

  terminosInstitucionales(): readonly string[] {
    return this.terminos;
  }
}
