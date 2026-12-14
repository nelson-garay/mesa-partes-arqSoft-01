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
import type { Request, RequestHandler, Response } from 'express';
import multer, { MulterError, type StorageEngine } from 'multer';
import type { Logger } from 'pino';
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

/** Opciones comunes de los almacenamientos de subida. */
interface OpcionesAlmacenamiento {
  /** Aviso cuando falla el borrado de un archivo parcial. Sin él, el fallo no se registra. */
  logger?: Pick<Logger, 'warn'>;
  /** Borrado de un archivo parcial (por defecto `unlink`); permite probar un borrado lento o fallido. */
  borrarParcial?: (ruta: string) => Promise<void>;
}

class AlmacenamientoConHuella implements StorageEngine {
  /**
   * Por petición, una promesa por archivo que termina cuando su escritura terminó y, si falló, cuando
   * su archivo parcial ya se borró. Nunca rechaza.
   */
  private readonly cierres = new WeakMap<Request, Array<Promise<void>>>();

  constructor(
    private readonly almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>,
    private readonly opciones: OpcionesAlmacenamiento = {},
  ) {}

  _handleFile(
    req: Request,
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
    const cierre = new Promise<void>((cerrar) => {
      pipeline(file.stream, createWriteStream(destino, { flags: 'wx', mode: 0o640 }), (error) => {
        if (error) {
          void this.borrarParcial(destino).then(cerrar);
          cb(error);
          return;
        }
        cerrar();
        cb(null, { id, path: destino, size: tamano, sha256: huella.digest('hex') });
      });
    });
    const lista = this.cierres.get(req) ?? [];
    lista.push(cierre);
    this.cierres.set(req, lista);
  }

  /**
   * Espera a que ningún archivo de esta petición siga escribiéndose y a que se hayan borrado los
   * parciales. Se usa antes de responder un rechazo, para que no quede nada en disco al responder.
   */
  async esperarCierres(req: Request): Promise<void> {
    await Promise.allSettled(this.cierres.get(req) ?? []);
  }

  /** Borra un archivo parcial. Un fallo se avisa sin nombres de archivo ni datos de la persona. */
  private async borrarParcial(ruta: string): Promise<void> {
    try {
      await (this.opciones.borrarParcial ?? unlink)(ruta);
    } catch (error) {
      const codigo = (error as NodeJS.ErrnoException | undefined)?.code;
      if (codigo === 'ENOENT') return; // nunca llegó a crearse: no hay nada que borrar
      // No se registra `err`: su mensaje incluye la ruta del archivo.
      this.opciones.logger?.warn(
        { codigo },
        'No se pudo borrar un archivo parcial de una subida rechazada',
      );
    }
  }

  _removeFile(_req: Request, file: Express.Multer.File, cb: (error: Error | null) => void): void {
    unlink(file.path).then(
      () => cb(null),
      (error: NodeJS.ErrnoException) => cb(error.code === 'ENOENT' ? null : error),
    );
  }
}

export function crearSubida(
  deps: {
    almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>;
    adjuntoMaximoMb: number;
  } & OpcionesAlmacenamiento,
): RequestHandler {
  const almacenamiento = new AlmacenamientoConHuella(deps.almacen, deps);
  const subir = multer({
    storage: almacenamiento,
    limits: { fileSize: deps.adjuntoMaximoMb * MB, files: 1, fields: 2 },
  }).single('archivo');

  return (req, res, next) => {
    const alTerminar = (error: unknown): void => {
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
    };
    subir(req, res, (error: unknown) => {
      if (!error) {
        alTerminar(error);
        return;
      }
      // Un rechazo se responde solo cuando ya no queda ningún archivo parcial en disco.
      void almacenamiento.esperarCierres(req).then(() => alTerminar(error));
    });
  };
}

// ---------------------------------------------------------------------------------------------
// 004 (ADR-025, ADR-026): subida de VARIOS archivos para la subsanación pública.
// ---------------------------------------------------------------------------------------------

/**
 * Gancho que corre antes de escribir el primer archivo (o al terminar de leer si no hay archivos).
 * Si lanza, no se escribe nada y el error sigue su camino. `conArchivo` indica cuál de los dos casos es.
 */
export type AntesDelPrimerArchivo = (
  req: Request,
  res: Response,
  contexto: { conArchivo: boolean },
) => Promise<void>;

const MARGEN_MULTIPART_BYTES = 1024 * 1024;

/** Cuenta los bytes de todos los archivos de UNA petición y aborta al pasar el máximo del envío. */
class AlmacenamientoDeEnvio extends AlmacenamientoConHuella {
  private readonly acumulado = new WeakMap<Request, number>();
  constructor(
    almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>,
    private readonly envioMaximoBytes: number,
    private readonly alExcederEnvio: () => Error,
    opciones: OpcionesAlmacenamiento = {},
  ) {
    super(almacen, opciones);
  }

  override _handleFile(
    req: Request,
    file: Express.Multer.File,
    cb: (error?: unknown, info?: Partial<Express.Multer.File> & Partial<ArchivoSubido>) => void,
  ): void {
    file.stream.on('data', (trozo: Buffer) => {
      const total = (this.acumulado.get(req) ?? 0) + trozo.length;
      this.acumulado.set(req, total);
      if (total > this.envioMaximoBytes) file.stream.destroy(this.alExcederEnvio());
    });
    super._handleFile(req, file, cb);
  }
}

/**
 * Como `crearSubida`, pero acepta de 0 a `maximoArchivos` archivos en el campo `archivos`. Deja la lista
 * en `res.locals.archivosSubidos` (en el orden recibido). El gancho `antesDelPrimerArchivo` se ejecuta
 * UNA vez por petición (se memoiza): antes de escribir el primer archivo o, si no hay ninguno, al
 * terminar de leer el cuerpo. Los límites: `fileSize` por archivo, `envioMaximoMb` en total (también
 * por `Content-Length`, antes de leer) y `maximoArchivos`. Un rechazo se responde solo cuando ya se
 * borraron los archivos de ese envío que se alcanzaron a escribir (FR-038, SC-006).
 */
export function crearSubidaMultiple(
  deps: {
    almacen: Pick<AlmacenDocumentos, 'rutaTemporal'>;
    adjuntoMaximoMb: number;
    envioMaximoMb: number;
    maximoArchivos: number;
    antesDelPrimerArchivo: AntesDelPrimerArchivo;
  } & OpcionesAlmacenamiento,
): RequestHandler {
  const envioMuyGrande = () =>
    new CargaMuyGrandeError(
      'ENVIO_MUY_GRANDE',
      deps.envioMaximoMb,
      `El envío supera el máximo de ${deps.envioMaximoMb} MB o de ${deps.maximoArchivos} archivos.`,
    );
  const almacenamiento = new AlmacenamientoDeEnvio(
    deps.almacen,
    deps.envioMaximoMb * MB,
    envioMuyGrande,
    deps,
  );
  const subir = multer({
    storage: almacenamiento,
    limits: {
      fileSize: deps.adjuntoMaximoMb * MB,
      files: deps.maximoArchivos,
      fields: 8,
      fieldSize: 64 * 1024,
    },
    fileFilter: (req, _file, cb) => {
      const res = req.res;
      if (!res) {
        cb(new Error('Sin respuesta asociada a la petición'));
        return;
      }
      memoizar(req, res, deps.antesDelPrimerArchivo, true).then(
        () => cb(null, true),
        (error: unknown) => cb(error as Error),
      );
    },
  }).array('archivos', deps.maximoArchivos);

  return (req, res, next) => {
    const declarado = Number(req.headers['content-length']);
    if (
      Number.isFinite(declarado) &&
      declarado > deps.envioMaximoMb * MB + MARGEN_MULTIPART_BYTES
    ) {
      // Responder con el cuerpo sin leer hace que el cliente que aún escribe reciba un reset (ECONNRESET)
      // y no vea el 413. Hasta el doble del umbral se descarta el cuerpo y se responde al terminar (el
      // analizador HTTP no deja pasar más bytes que el Content-Length declarado); por encima no se lee
      // nada y se responde de inmediato con `Connection: close`.
      if (declarado > 2 * (deps.envioMaximoMb * MB + MARGEN_MULTIPART_BYTES)) {
        res.setHeader('Connection', 'close');
        next(envioMuyGrande());
        return;
      }
      let respondido = false;
      const responder = () => {
        if (respondido) return;
        respondido = true;
        next(envioMuyGrande());
      };
      req.once('end', responder);
      req.once('close', responder);
      req.once('error', responder);
      req.resume();
      return;
    }
    const alTerminar = (error: unknown): void => {
      if (error instanceof MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(
            new CargaMuyGrandeError(
              'ARCHIVO_MUY_GRANDE',
              deps.adjuntoMaximoMb,
              `El archivo supera el máximo de ${deps.adjuntoMaximoMb} MB.`,
            ),
          );
        } else if (error.code === 'LIMIT_FILE_COUNT') {
          next(envioMuyGrande());
        } else {
          next(new DatosInvalidosError('archivos', 'El envío no tiene la forma esperada.'));
        }
        return;
      }
      if (error) {
        next(error);
        return;
      }
      // Sin archivos, el gancho no corrió en el filtro: corre ahora, con el cuerpo ya leído.
      memoizar(req, res, deps.antesDelPrimerArchivo, false).then(
        () => {
          const archivos = (req.files ?? []) as unknown as Array<Partial<ArchivoSubido>>;
          res.locals.archivosSubidos = archivos.map((a): ArchivoSubido => ({
            id: a.id ?? '',
            path: a.path ?? '',
            size: a.size ?? 0,
            originalname: a.originalname ?? 'documento',
            sha256: a.sha256 ?? '',
          }));
          next();
        },
        (e: unknown) => next(e),
      );
    };
    subir(req, res, (error: unknown) => {
      if (!error) {
        alTerminar(error);
        return;
      }
      // Un rechazo se responde solo cuando ya no queda ningún archivo de este envío en disco: el
      // borrado de los parciales corre por su cuenta y, sin esta espera, el 413 podría salir antes.
      void almacenamiento.esperarCierres(req).then(() => alTerminar(error));
    });
  };
}

const CLAVE_GANCHO = 'antesDelPrimerArchivoMemoizado';

function memoizar(
  req: Request,
  res: Response,
  gancho: AntesDelPrimerArchivo,
  conArchivo: boolean,
): Promise<void> {
  const locals = res.locals as Record<string, Promise<void> | undefined>;
  locals[CLAVE_GANCHO] ??= gancho(req, res, { conArchivo });
  return locals[CLAVE_GANCHO];
}
