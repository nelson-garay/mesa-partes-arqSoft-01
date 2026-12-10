/**
 * DescargarDocumentoUseCase (T100): la descarga de Mesa de Partes. Desde la 003, antes de leer el
 * archivo se comprueba que Mesa de Partes todavía pueda verlo (research D6). La huella y los eventos
 * están en `entregarDocumento`.
 */
import { DocumentosNoDisponiblesError } from '../../../shared/errores.js';
import { documentosDisponibles, type AccesoDocumentos } from '../domain/acceso-documentos.port.js';
import {
  buscarDocumento,
  entidadDelDocumento,
  entregarDocumento,
  type DependenciasEntrega,
} from './entregar-documento.js';

export class DescargarDocumentoUseCase {
  constructor(
    private readonly deps: DependenciasEntrega & { accesoDocumentos: AccesoDocumentos },
  ) {}

  async ejecutar(entrada: { expedienteId: string; documentoId: string; areaId?: string | null }) {
    const d = await buscarDocumento(
      this.deps.expedientes,
      entrada.expedienteId,
      entrada.documentoId,
    );
    const expediente = { id: d.expedienteId, derivadoEn: d.derivadoEn ?? null };
    if (!(await documentosDisponibles(this.deps.accesoDocumentos, expediente, entrada.areaId))) {
      // En su propia transacción: queda registrado aunque se responda con el error.
      await this.deps.uow.ejecutar(() =>
        this.deps.historial.registrar({
          accion: 'ACCESO_DENEGADO',
          entidad: entidadDelDocumento(d),
          detalle: { motivo: 'DOCUMENTOS_NO_DISPONIBLES', documentoId: d.id },
        }),
      );
      throw new DocumentosNoDisponiblesError();
    }
    return entregarDocumento(this.deps, d);
  }
}
