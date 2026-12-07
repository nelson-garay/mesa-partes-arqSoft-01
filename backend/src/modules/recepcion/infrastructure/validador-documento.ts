/**
 * Validador de documentos (T051; FR-007, research D1). Pasos, en orden; se detiene en el primer
 * fallo:
 *   1. tamaño ≤ ADJUNTO_MAXIMO_MB                                   → ARCHIVO_MUY_GRANDE
 *   2. tipo REAL por la firma (file-type): solo PDF o ZIP           → TIPO_NO_PERMITIDO
 *   3–5. PDF legible, sin /Encrypt y sin contenido activo           → PDF_ILEGIBLE · PDF_PROTEGIDO · PDF_CONTENIDO_ACTIVO
 *   6–9. ZIP íntegro, sin cifrar, solo PDF (cada uno con 3–5), sin comprimidos dentro y dentro de
 *        los límites, contando los bytes REALES al descomprimir (zip bombs) → ZIP_*
 * Nada se ejecuta ni se extrae al disco. Una excepción inesperada de la biblioteca es
 * PDF_ILEGIBLE (o ZIP_DANADO), nunca un error sin capturar.
 */
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  EncryptedPDFError,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  type PDFObject,
} from '@cantoo/pdf-lib';
import { fileTypeFromBuffer } from 'file-type';
import yauzl from 'yauzl';
import type { MotivoRechazoArchivo } from '../../../shared/errores.js';
import type {
  ResultadoValidacion,
  ValidadorDocumento,
} from '../domain/validador-documento.port.js';

export interface LimitesValidacion {
  maximoBytes: number;
  zipDescomprimidoMaximoBytes: number;
  zipArchivosMaximo: number;
  /** Razón máxima de compresión de una entrada (por defecto 100:1). */
  razonMaximaCompresion?: number;
}

/** Tipos comprimidos que no se aceptan dentro de un ZIP (ZIP_ANIDADO). */
const COMPRIMIDOS = new Set([
  'application/zip',
  'application/x-7z-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/gzip',
  'application/x-bzip2',
  'application/x-xz',
  'application/x-tar',
  'application/zstd',
  'application/x-lzip',
  'application/x-compress',
  'application/x-cpio',
  'application/java-archive',
]);

/** Claves y valores que delatan contenido activo (research D1, paso 5). Nombres YA decodificados. */
const CLAVES_ACTIVAS = new Set(['JS', 'JavaScript', 'EmbeddedFiles', 'EF', 'Launch']);
const ACCIONES_ACTIVAS = new Set(['JavaScript', 'Launch']);

const rechazo = (
  motivo: MotivoRechazoArchivo,
  extra: { entrada?: string; bytesDescomprimidosLeidos?: number } = {},
): ResultadoValidacion => ({ aceptado: false, motivo, ...extra });

function nombre(o: PDFObject | undefined): string | undefined {
  return o instanceof PDFName ? o.decodeText() : undefined;
}

/** Recorre un diccionario (y sus diccionarios y arreglos internos) buscando contenido activo. */
function tieneContenidoActivo(raiz: PDFDict): boolean {
  const pendientes: PDFObject[] = [raiz];
  const vistos = new Set<PDFObject>();
  while (pendientes.length > 0) {
    const actual = pendientes.pop()!;
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    if (actual instanceof PDFArray) {
      pendientes.push(...actual.asArray());
      continue;
    }
    if (!(actual instanceof PDFDict)) continue;
    const tipo = nombre(actual.get(PDFName.of('Type')));
    if (tipo === 'EmbeddedFile') return true;
    const accion = nombre(actual.get(PDFName.of('S')));
    if (accion && ACCIONES_ACTIVAS.has(accion)) return true;
    for (const [clave, valor] of actual.entries()) {
      if (CLAVES_ACTIVAS.has(clave.decodeText())) return true;
      pendientes.push(valor);
    }
  }
  return false;
}

async function validarPdf(contenido: Buffer): Promise<MotivoRechazoArchivo | null> {
  let documento: PDFDocument;
  try {
    documento = await PDFDocument.load(contenido, { updateMetadata: false });
  } catch (error) {
    return error instanceof EncryptedPDFError ? 'PDF_PROTEGIDO' : 'PDF_ILEGIBLE';
  }
  try {
    if (documento.getPageCount() < 1) return 'PDF_ILEGIBLE';
    // Todos los objetos indirectos, incluidos los que estaban dentro de object streams.
    for (const [, objeto] of documento.context.enumerateIndirectObjects()) {
      const dict =
        objeto instanceof PDFDict ? objeto : objeto instanceof PDFStream ? objeto.dict : null;
      if (dict && tieneContenidoActivo(dict)) return 'PDF_CONTENIDO_ACTIVO';
    }
  } catch {
    return 'PDF_ILEGIBLE';
  }
  return null;
}

function abrirZip(contenido: Buffer): Promise<yauzl.ZipFile> {
  return new Promise((resolver, rechazar) =>
    yauzl.fromBuffer(
      contenido,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: false, decodeStrings: true },
      (error, zip) =>
        error || !zip ? rechazar(error ?? new Error('ZIP ilegible')) : resolver(zip),
    ),
  );
}

class ZipDemasiadoGrande extends Error {}

export class ValidadorDocumentoArchivos implements ValidadorDocumento {
  constructor(private readonly limites: LimitesValidacion) {}

  async validar(contenido: Buffer): Promise<ResultadoValidacion> {
    if (contenido.length > this.limites.maximoBytes) return rechazo('ARCHIVO_MUY_GRANDE');
    const tipo = (await fileTypeFromBuffer(contenido).catch(() => undefined))?.mime;
    const aceptado = (tipoMime: 'application/pdf' | 'application/zip'): ResultadoValidacion => ({
      aceptado: true,
      tipoMime,
      tamanoBytes: contenido.length,
      sha256: createHash('sha256').update(contenido).digest(),
    });

    if (tipo === 'application/pdf') {
      const motivo = await validarPdf(contenido);
      return motivo ? rechazo(motivo) : aceptado('application/pdf');
    }
    if (tipo === 'application/zip') {
      const r = await this.validarZip(contenido);
      return r ?? aceptado('application/zip');
    }
    return rechazo('TIPO_NO_PERMITIDO');
  }

  /** null si el ZIP es aceptable; si no, el rechazo. */
  private async validarZip(contenido: Buffer): Promise<ResultadoValidacion | null> {
    let zip: yauzl.ZipFile;
    try {
      zip = await abrirZip(contenido);
    } catch {
      return rechazo('ZIP_DANADO');
    }
    const razonMaxima = this.limites.razonMaximaCompresion ?? 100;
    let leidos = 0;
    let entradas = 0;

    const siguiente = () =>
      new Promise<yauzl.Entry | null>((resolver, rechazar) => {
        const alEntrar = (e: yauzl.Entry) => (limpiar(), resolver(e));
        const alTerminar = () => (limpiar(), resolver(null));
        const alFallar = (e: Error) => (limpiar(), rechazar(e));
        const limpiar = () => {
          zip.off('entry', alEntrar).off('end', alTerminar).off('error', alFallar);
        };
        zip.on('entry', alEntrar).once('end', alTerminar).once('error', alFallar);
        zip.readEntry();
      });

    const leerEntrada = (entrada: yauzl.Entry) =>
      new Promise<Buffer>((resolver, rechazar) => {
        zip.openReadStream(entrada, (error, flujo?: Readable) => {
          if (error || !flujo) return rechazar(error ?? new Error('sin flujo'));
          const trozos: Buffer[] = [];
          let deEstaEntrada = 0;
          flujo.on('data', (t: Buffer) => {
            leidos += t.length;
            deEstaEntrada += t.length;
            const razon = entrada.compressedSize > 0 ? deEstaEntrada / entrada.compressedSize : 0;
            if (leidos > this.limites.zipDescomprimidoMaximoBytes || razon > razonMaxima) {
              flujo.destroy();
              rechazar(new ZipDemasiadoGrande());
              return;
            }
            trozos.push(t);
          });
          flujo.once('error', rechazar);
          flujo.once('end', () => resolver(Buffer.concat(trozos)));
        });
      });

    try {
      for (let entrada = await siguiente(); entrada; entrada = await siguiente()) {
        if (entrada.fileName.endsWith('/')) continue; // carpeta
        entradas += 1;
        if (entradas > this.limites.zipArchivosMaximo) {
          return rechazo('ZIP_DEMASIADO_GRANDE', { bytesDescomprimidosLeidos: leidos });
        }
        if ((entrada.generalPurposeBitFlag & 0x1) !== 0) return rechazo('ZIP_CIFRADO');
        // Los tamaños declarados pueden mentir: se rechaza lo evidente y se cuenta lo real.
        const razonDeclarada =
          entrada.compressedSize > 0 ? entrada.uncompressedSize / entrada.compressedSize : 0;
        if (
          razonDeclarada > razonMaxima ||
          leidos + entrada.uncompressedSize > this.limites.zipDescomprimidoMaximoBytes
        ) {
          return rechazo('ZIP_DEMASIADO_GRANDE', { bytesDescomprimidosLeidos: leidos });
        }
        let datos: Buffer;
        try {
          datos = await leerEntrada(entrada);
        } catch (error) {
          // yauzl también corta cuando la entrada descomprime más de lo que declara.
          if (
            error instanceof ZipDemasiadoGrande ||
            /too many bytes|bytes in the stream/i.test(String(error))
          ) {
            return rechazo('ZIP_DEMASIADO_GRANDE', { bytesDescomprimidosLeidos: leidos });
          }
          return rechazo('ZIP_DANADO');
        }
        const tipo = (await fileTypeFromBuffer(datos).catch(() => undefined))?.mime;
        if (tipo && COMPRIMIDOS.has(tipo))
          return rechazo('ZIP_ANIDADO', { entrada: entrada.fileName });
        if (tipo !== 'application/pdf') {
          return rechazo('ZIP_CONTENIDO_NO_PERMITIDO', { entrada: entrada.fileName });
        }
        const motivo = await validarPdf(datos);
        if (motivo) return rechazo(motivo, { entrada: entrada.fileName });
      }
    } catch {
      return rechazo('ZIP_DANADO');
    } finally {
      zip.close();
    }
    return null;
  }
}
