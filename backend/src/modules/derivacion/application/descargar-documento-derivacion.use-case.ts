/**
 * DescargarDocumentoDerivacionUseCase (T101; FR-005, FR-026). Lo descarga un área que participa en
 * la operación (origen o destino) mientras tenga una derivación vigente sobre el expediente. La
 * huella se verifica antes de entregar un solo byte (Principio II).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { DocumentoAlteradoError, NoEncontradoError } from '../../../shared/errores.js';
import type { ArchivosDerivacion } from '../domain/archivos.port.js';
import type { ArchivoDescargado } from '../domain/consulta-expedientes.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import {
  accesoDelArea,
  denegar,
  entidadDe,
  sinDerivacionVigente,
  type UsuarioEnSesion,
} from './acceso-area.js';
import { areaNoParticipa } from './consultar-derivacion.use-case.js';

export class DescargarDocumentoDerivacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<
        RepositorioDerivaciones,
        'deOperacion' | 'documentoDeOperacion' | 'vigentesDeArea'
      >;
      archivos: Pick<ArchivosDerivacion, 'leerVerificado'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(c: { operacionId: string; usuario: UsuarioEnSesion }): Promise<ArchivoDescargado> {
    const { repositorio, historial, uow } = this.deps;
    const documento = await repositorio.documentoDeOperacion(c.operacionId);
    const derivaciones = documento ? await repositorio.deOperacion(c.operacionId) : [];
    const primera = derivaciones[0];
    if (!documento || !primera) {
      throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
    }
    const entidad = entidadDe(primera);
    const area = c.usuario.areaId;
    if (!derivaciones.some((d) => d.areaOrigenId === area || d.areaDestinoId === area)) {
      await denegar(this.deps, entidad, areaNoParticipa(), { operacionId: c.operacionId });
    }
    const { vigentes, acceso } = await accesoDelArea(repositorio, primera.expedienteId, area);
    if (!acceso.documentos) {
      await denegar(this.deps, entidad, sinDerivacionVigente(), { operacionId: c.operacionId });
    }

    let contenido: Buffer;
    try {
      contenido = await this.deps.archivos.leerVerificado(documento.ruta, documento.sha256);
    } catch (error) {
      if (error instanceof DocumentoAlteradoError) {
        await uow.ejecutar(() =>
          historial.registrar({
            accion: 'DOCUMENTO_ALTERADO',
            entidad,
            detalle: {
              operacionId: c.operacionId,
              documentoId: documento.id,
              ruta: documento.ruta,
              faltante: error.faltante,
            },
          }),
        );
      }
      throw error;
    }
    await uow.ejecutar(() =>
      historial.registrar({
        accion: 'DOCUMENTO_DESCARGADO',
        entidad,
        detalle: {
          origen: 'DERIVACION',
          operacionId: c.operacionId,
          documentoId: documento.id,
          huella: documento.sha256.toString('hex'),
          derivacionIds: vigentes.map((d) => d.id),
        },
      }),
    );
    return {
      contenido,
      nombre: documento.nombreOriginal,
      tipoMime: documento.tipoMime,
      sha256: documento.sha256,
    };
  }
}
