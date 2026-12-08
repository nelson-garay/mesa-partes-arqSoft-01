/**
 * LimpiarTemporalesUseCase (T074; research D10). Borra los adjuntos temporales NO usados y
 * vencidos (primero el archivo, luego la fila) y las verificaciones de correo vencidas hace más
 * de 24 h. Son datos que nunca pertenecieron a un expediente (FR-031 no aplica). No toca
 * documentos/.
 */
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioAdjuntos } from '../domain/adjunto.repository.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';

const HORA = 3_600_000;
const LOTE = 200;

export class LimpiarTemporalesUseCase {
  constructor(
    private readonly deps: {
      adjuntos: RepositorioAdjuntos;
      verificaciones: RepositorioVerificaciones;
      almacen: Pick<AlmacenDocumentos, 'borrarTemporal'>;
      reloj: Reloj;
      uow: UnidadDeTrabajo;
      logger: Pick<Logger, 'error'>;
      /** Horas que una verificación vencida se conserva (24 por defecto). */
      conservarVerificacionesHoras?: number;
    },
  ) {}

  async ejecutar(): Promise<{ adjuntosBorrados: number; verificacionesBorradas: number }> {
    const ahora = this.deps.reloj.ahora();
    let adjuntosBorrados = 0;
    for (;;) {
      const vencidos = await this.deps.uow.ejecutar(() => this.deps.adjuntos.vencidos(ahora, LOTE));
      if (vencidos.length === 0) break;
      let borradosEnLote = 0;
      for (const a of vencidos) {
        try {
          await this.deps.almacen.borrarTemporal(a.id);
          await this.deps.uow.ejecutar(() => this.deps.adjuntos.borrar(a.id));
          borradosEnLote += 1;
        } catch (error) {
          // Un adjunto con problema no detiene la limpieza de los demás.
          this.deps.logger.error(
            { err: error, adjuntoId: a.id },
            'No se pudo borrar un adjunto temporal',
          );
        }
      }
      adjuntosBorrados += borradosEnLote;
      if (borradosEnLote === 0 || vencidos.length < LOTE) break;
    }
    const antes = new Date(ahora.getTime() - (this.deps.conservarVerificacionesHoras ?? 24) * HORA);
    const verificacionesBorradas = await this.deps.uow.ejecutar(() =>
      this.deps.verificaciones.borrarVencidas(antes),
    );
    return { adjuntosBorrados, verificacionesBorradas };
  }
}
