/**
 * ConfirmarAdjuntoUseCase (003, research D9; ADR-012): pasa un adjunto temporal PROPIO y vigente a
 * documentos/ con `link`. Debe llamarse dentro de la transacción de quien guarda los metadatos; si
 * esa transacción se revierte, quien llama quita el enlace.
 */
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { RepositorioAdjuntos } from '../domain/adjunto.repository.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import { rutaDocumento } from '../domain/documento.js';

export class ConfirmarAdjuntoUseCase {
  constructor(
    private readonly deps: {
      adjuntos: Pick<RepositorioAdjuntos, 'bloquearDeDueno' | 'marcarUsados'>;
      almacen: Pick<AlmacenDocumentos, 'enlazar' | 'confirmar'>;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  ejecutar(temporalId: string, usuarioId: string) {
    return this.deps.uow.ejecutar(async () => {
      const ahora = this.deps.reloj.ahora();
      const [adjunto] = await this.deps.adjuntos.bloquearDeDueno(
        { tipo: 'USUARIO', id: usuarioId },
        [temporalId],
      );
      if (!adjunto || adjunto.usadoEn !== null || adjunto.expiraEn <= ahora) {
        throw new ReglaNegocioError(
          'El documento ya no está disponible (venció, ya se usó o no es suyo). Vuelva a adjuntarlo.',
          'ADJUNTO_NO_DISPONIBLE',
        );
      }
      const ruta = rutaDocumento(uuidv7(), ahora);
      await this.deps.almacen.enlazar(adjunto.id, ruta);
      await this.deps.adjuntos.marcarUsados([adjunto.id], ahora);
      this.deps.uow.despuesDeConfirmar(() => this.deps.almacen.confirmar(adjunto.id, ruta));
      return {
        ruta,
        sha256: adjunto.sha256,
        nombreOriginal: adjunto.nombreOriginal,
        tipoMime: adjunto.tipoMime,
        tamanoBytes: adjunto.tamanoBytes,
      };
    });
  }
}
