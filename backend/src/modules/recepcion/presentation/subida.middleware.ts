/**
 * Middleware de subida de adjuntos (T075; FR-007, research D10). `multer` escribe el archivo en
 * `<raíz>/temporal/<uuid>` mientras calcula su SHA-256, con los límites: `fileSize` =
 * ADJUNTO_MAXIMO_MB, un archivo y dos campos. Pasarse del tamaño es ARCHIVO_MUY_GRANDE (413).
 * Al terminar deja el archivo en `req.file` y su id (el nombre en temporal/) en `res.locals`.
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream';
import type { Request, RequestHandler } from 'express';
import multer, { MulterError, type StorageEngine } from 'multer';
import { CargaMuyGrandeError, DatosInvalidosError } from '../../../shared/errores.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';

const MB = 1024 * 1024;

/** Lo que el almacenamiento agrega a `req.file`. */
export interface ArchivoSubido {
  id: string;
  path: string;
  size: number;
  originalname: string;
  /** Calculado mientras se escribía. */
  sha256: string;
}

class AlmacenamientoConHuella implements StorageEngine {
  constructor(private readonly almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>) {}

  _handleFile(
    _req: Request,
    file: Express.Multer.File,
    cb: (error?: unknown, info?: Partial<Express.Multer.File> & Partial<ArchivoSubido>) => void,
  ): void {
    const id = uuidv7();
    const destino = this.almacen.rutaTemporal(id);
    const huella = createHash('sha256');
    let tamano = 0;
    file.stream.on('data', (trozo: Buffer) => {
      huella.update(trozo);
      tamano += trozo.length;
    });
    pipeline(file.stream, createWriteStream(destino, { flags: 'wx', mode: 0o640 }), (error) => {
      if (error) {
        void unlink(destino).catch(() => undefined);
        cb(error);
        return;
      }
      cb(null, { id, path: destino, size: tamano, sha256: huella.digest('hex') });
    });
  }

  _removeFile(_req: Request, file: Express.Multer.File, cb: (error: Error | null) => void): void {
    unlink(file.path).then(
      () => cb(null),
      (error: NodeJS.ErrnoException) => cb(error.code === 'ENOENT' ? null : error),
    );
  }
}

export function crearSubida(deps: {
  almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>;
  adjuntoMaximoMb: number;
}): RequestHandler {
  const subir = multer({
    storage: new AlmacenamientoConHuella(deps.almacen),
    limits: { fileSize: deps.adjuntoMaximoMb * MB, files: 1, fields: 2 },
  }).single('archivo');

  return (req, res, next) => {
    subir(req, res, (error: unknown) => {
      if (error instanceof MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(
            new CargaMuyGrandeError(
              'ARCHIVO_MUY_GRANDE',
              deps.adjuntoMaximoMb,
              `El archivo supera el máximo de ${deps.adjuntoMaximoMb} MB.`,
            ),
          );
        } else {
          next(new DatosInvalidosError('archivo', 'Envíe un solo archivo en el campo "archivo".'));
        }
        return;
      }
      if (error) {
        next(error);
        return;
      }
      // Los campos `id` y `sha256` los agregó AlmacenamientoConHuella.
      const archivo = req.file as unknown as Partial<ArchivoSubido> | undefined;
      if (!archivo?.id) {
        next(new DatosInvalidosError('archivo', 'Adjunte un archivo.'));
        return;
      }
      res.locals.archivoSubido = {
        id: archivo.id,
        path: archivo.path ?? '',
        size: archivo.size ?? 0,
        originalname: archivo.originalname ?? 'documento',
        sha256: archivo.sha256 ?? '',
      } satisfies ArchivoSubido;
      next();
    });
  };
}
