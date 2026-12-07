/**
 * SubirAdjuntoUseCase (T072; FR-007; research D1, D10). El archivo ya está escrito en
 * temporal/<id> (lo hizo `multer`): se valida por su contenido; si pasa, se crea el adjunto
 * temporal con su dueño (el token, o el operador en US2) y vence a las ADJUNTO_TEMPORAL_HORAS; si
 * no, se borra el archivo y se informa el motivo.
 */
import { ArchivoRechazadoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type {
  AdjuntoTemporal,
  DuenoAdjunto,
  RepositorioAdjuntos,
} from '../domain/adjunto.repository.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { ClaseAdjunto } from '../domain/reglas-adjuntos.js';
import type { ValidadorDocumento } from '../domain/validador-documento.port.js';

const HORA = 3_600_000;

const MENSAJES: Record<string, string> = {
  TIPO_NO_PERMITIDO: 'Solo se aceptan archivos PDF o ZIP.',
  PDF_ILEGIBLE: 'El PDF está dañado o no se puede leer.',
  PDF_PROTEGIDO: 'El PDF tiene contraseña o protección: quítela y vuelva a subirlo.',
  PDF_CONTENIDO_ACTIVO:
    'El PDF contiene código o archivos incrustados que no se aceptan. Imprímalo como PDF e inténtelo de nuevo.',
  ZIP_DANADO: 'El ZIP está dañado o no se puede leer.',
  ZIP_CIFRADO: 'El ZIP tiene contraseña: quítela y vuelva a subirlo.',
  ZIP_ANIDADO: 'El ZIP contiene otros archivos comprimidos, que no se aceptan.',
  ZIP_CONTENIDO_NO_PERMITIDO: 'El ZIP solo puede contener archivos PDF.',
  ZIP_DEMASIADO_GRANDE: 'El contenido del ZIP es demasiado grande o tiene demasiados archivos.',
  ARCHIVO_MUY_GRANDE: 'El archivo es demasiado grande.',
};

/** Sin carpetas, sin caracteres de control; de 1 a 255 caracteres (data-model.md › documento). */
export function limpiarNombre(nombre: string): string {
  const sinControl = Array.from(nombre)
    .filter((c) => {
      const codigo = c.charCodeAt(0);
      return codigo > 0x1f && codigo !== 0x7f;
    })
    .join('');
  const base = sinControl.split(/[\\/]/).pop()!.trim();
  const limpio = base.length > 0 ? base : 'documento';
  return limpio.length > 255 ? limpio.slice(-255) : limpio;
}

export class SubirAdjuntoUseCase {
  constructor(
    private readonly deps: {
      adjuntos: RepositorioAdjuntos;
      almacen: Pick<AlmacenDocumentos, 'leerTemporal' | 'borrarTemporal'>;
      validador: ValidadorDocumento;
      reloj: Reloj;
      adjuntoTemporalHoras: number;
    },
  ) {}

  async ejecutar(entrada: {
    /** El nombre del archivo ya escrito en temporal/. */
    id: string;
    dueno: DuenoAdjunto;
    clase: ClaseAdjunto;
    nombreOriginal: string;
  }): Promise<AdjuntoTemporal> {
    try {
      const contenido = await this.deps.almacen.leerTemporal(entrada.id);
      const resultado = await this.deps.validador.validar(contenido);
      if (!resultado.aceptado) {
        throw new ArchivoRechazadoError(
          resultado.motivo,
          MENSAJES[resultado.motivo] ?? 'El archivo no se aceptó.',
          resultado.entrada,
        );
      }
      return await this.deps.adjuntos.crear({
        id: entrada.id,
        dueno: entrada.dueno,
        clase: entrada.clase,
        nombreOriginal: limpiarNombre(entrada.nombreOriginal),
        tipoMime: resultado.tipoMime,
        tamanoBytes: resultado.tamanoBytes,
        sha256: resultado.sha256,
        expiraEn: new Date(
          this.deps.reloj.ahora().getTime() + this.deps.adjuntoTemporalHoras * HORA,
        ),
      });
    } catch (error) {
      // Rechazado o fallido: no queda nada del archivo (si ya no está, no importa).
      await this.deps.almacen.borrarTemporal(entrada.id).catch(() => undefined);
      throw error;
    }
  }
}
