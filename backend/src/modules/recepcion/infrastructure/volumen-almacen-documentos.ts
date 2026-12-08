/**
 * Almacén de documentos en el volumen `archivos` (T053; research D2, ADR-012):
 *   <raíz>/temporal/<id>             adjuntos aún no confirmados (research D10)
 *   <raíz>/documentos/AAAA/MM/<id>   documentos de los expedientes, de solo lectura
 * El paso del temporal al definitivo es `fs.link`, que FALLA si el destino existe: nunca se
 * sobrescribe. La huella se verifica sobre el archivo completo ANTES de entregar un byte (FR-009).
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, link, mkdir, opendir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { DocumentoAlteradoError } from '../../../shared/errores.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';

const RUTA_DOCUMENTO = /^documentos\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/;
const ID = /^[0-9a-f-]{36}$/;
const SOLO_LECTURA = 0o440;

export class VolumenAlmacenDocumentos implements AlmacenDocumentos {
  constructor(private readonly raiz: string) {}

  async prepararDirectorios(): Promise<void> {
    await mkdir(path.join(this.raiz, 'temporal'), { recursive: true });
    await mkdir(path.join(this.raiz, 'documentos'), { recursive: true });
  }

  rutaTemporal(idTemporal: string): string {
    if (!ID.test(idTemporal)) throw new Error(`Id de adjunto temporal inválido: ${idTemporal}`);
    return path.join(this.raiz, 'temporal', idTemporal);
  }

  async leerTemporal(idTemporal: string): Promise<Buffer> {
    return readFile(this.rutaTemporal(idTemporal));
  }

  private absoluta(ruta: string): string {
    if (!RUTA_DOCUMENTO.test(ruta)) throw new Error(`La ruta del documento no es válida: ${ruta}`);
    return path.join(this.raiz, ...ruta.split('/'));
  }

  async enlazar(idTemporal: string, ruta: string): Promise<void> {
    const destino = this.absoluta(ruta);
    await mkdir(path.dirname(destino), { recursive: true });
    await link(this.rutaTemporal(idTemporal), destino);
    await chmod(destino, SOLO_LECTURA);
  }

  /**
   * Borra un archivo de solo lectura. En Linux basta con el permiso del directorio; en Windows
   * (desarrollo) hay que quitar antes el atributo de solo lectura.
   */
  private async borrar(archivo: string): Promise<void> {
    try {
      await unlink(archivo);
    } catch (error) {
      const codigo = (error as NodeJS.ErrnoException).code;
      if (codigo === 'ENOENT') return;
      if (codigo !== 'EPERM' && codigo !== 'EACCES') throw error;
      await chmod(archivo, 0o640);
      await unlink(archivo);
    }
  }

  async quitarEnlace(ruta: string): Promise<void> {
    await this.borrar(this.absoluta(ruta));
  }

  async confirmar(idTemporal: string, ruta: string): Promise<void> {
    await this.borrar(this.rutaTemporal(idTemporal));
    // En Windows el temporal y el documento comparten atributos: se vuelve a fijar.
    await chmod(this.absoluta(ruta), SOLO_LECTURA);
  }

  async borrarTemporal(idTemporal: string): Promise<void> {
    await this.borrar(this.rutaTemporal(idTemporal));
  }

  async huellaDe(ruta: string): Promise<Buffer> {
    const hash = createHash('sha256');
    for await (const trozo of createReadStream(this.absoluta(ruta))) hash.update(trozo as Buffer);
    return hash.digest();
  }

  async leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer> {
    const archivo = this.absoluta(ruta);
    let contenido: Buffer;
    try {
      // Como máximo ADJUNTO_MAXIMO_MB: se lee completo, se verifica y se entregan ESOS bytes.
      contenido = await readFile(archivo);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new DocumentoAlteradoError(ruta, true);
      throw error;
    }
    if (!createHash('sha256').update(contenido).digest().equals(sha256)) {
      throw new DocumentoAlteradoError(ruta, false);
    }
    return contenido;
  }

  async *recorrerDocumentos(): AsyncIterable<string> {
    const base = path.join(this.raiz, 'documentos');
    async function* recorrer(dir: string, relativa: string): AsyncIterable<string> {
      let entradas;
      try {
        entradas = await opendir(dir);
      } catch {
        return;
      }
      for await (const e of entradas) {
        const rel = relativa ? `${relativa}/${e.name}` : e.name;
        if (e.isDirectory()) yield* recorrer(path.join(dir, e.name), rel);
        else if (e.isFile()) yield `documentos/${rel}`;
      }
    }
    yield* recorrer(base, '');
  }
}
