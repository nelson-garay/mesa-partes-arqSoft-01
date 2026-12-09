/**
 * DescargarDocumentoAreaUseCase (T100; FR-026, H2-E2, research D5). Derivación decide el acceso
 * (ADR-015); Recepción verifica la huella y registra la descarga con origen DERIVACION.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { NoEncontradoError, VoucherSoloAtencionError } from '../../../shared/errores.js';
import type {
  ArchivoDescargado,
  ConsultaExpedientes,
} from '../domain/consulta-expedientes.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import {
  accesoDelArea,
  denegar,
  sinDerivacionVigente,
  type UsuarioEnSesion,
} from './acceso-area.js';
import { expedienteNoEncontrado } from './consultar-expediente-area.use-case.js';

export class DescargarDocumentoAreaUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'vigentesDeArea'>;
      expedientes: Pick<ConsultaExpedientes, 'obtener' | 'documento' | 'descargarDocumento'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(c: {
    expedienteId: string;
    documentoId: string;
    usuario: UsuarioEnSesion;
  }): Promise<ArchivoDescargado> {
    const { expedientes } = this.deps;
    const resumen = await expedientes.obtener(c.expedienteId);
    if (!resumen) throw expedienteNoEncontrado();
    const entidad = { tipo: 'EXPEDIENTE' as const, id: resumen.id, etiqueta: resumen.codigo };
    const { vigentes, acceso } = await accesoDelArea(
      this.deps.repositorio,
      resumen.id,
      c.usuario.areaId,
    );
    if (!acceso.documentos) {
      await denegar(this.deps, entidad, sinDerivacionVigente(), { documentoId: c.documentoId });
    }
    const documento = await expedientes.documento(resumen.id, c.documentoId);
    if (!documento) {
      throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
    }
    if (documento.clase === 'VOUCHER' && !acceso.voucher) {
      await denegar(this.deps, entidad, new VoucherSoloAtencionError(), {
        documentoId: documento.id,
      });
    }
    return expedientes.descargarDocumento({
      expedienteId: resumen.id,
      documentoId: documento.id,
      derivacionIds: vigentes.map((d) => d.id),
    });
  }
}
