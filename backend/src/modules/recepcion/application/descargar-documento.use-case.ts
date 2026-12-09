/**
 * DescargarDocumentoUseCase (T100; FR-009, FR-020, research D2). La huella se comprueba ANTES de
 * devolver un solo byte: si no coincide o el archivo falta, se registra DOCUMENTO_ALTERADO (en su
 * propia transacción, para que quede aunque se lance el error) y no se entrega nada. El evento de
 * descarga se registra antes de devolver el contenido. Desde la 003, antes de leer el archivo se
 * comprueba que Mesa de Partes todavía pueda verlo (research D6).
 */
import {
  DocumentoAlteradoError,
  DocumentosNoDisponiblesError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { documentosDisponibles, type AccesoDocumentos } from '../domain/acceso-documentos.port.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export class DescargarDocumentoUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerDocumento'>;
      almacen: Pick<AlmacenDocumentos, 'leerVerificado'>;
      accesoDocumentos: AccesoDocumentos;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(entrada: { expedienteId: string; documentoId: string; areaId?: string | null }) {
    const d = await this.deps.expedientes.obtenerDocumento(
      entrada.expedienteId,
      entrada.documentoId,
    );
    if (!d) {
      throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
    }
    const entidad = {
      tipo: 'EXPEDIENTE' as const,
      id: d.expedienteId,
      etiqueta: d.expedienteCodigo,
    };
    const expediente = { id: d.expedienteId, derivadoEn: d.derivadoEn ?? null };
    if (!(await documentosDisponibles(this.deps.accesoDocumentos, expediente, entrada.areaId))) {
      // En su propia transacción: queda registrado aunque se responda con el error.
      await this.deps.uow.ejecutar(() =>
        this.deps.historial.registrar({
          accion: 'ACCESO_DENEGADO',
          entidad,
          detalle: { motivo: 'DOCUMENTOS_NO_DISPONIBLES', documentoId: d.id },
        }),
      );
      throw new DocumentosNoDisponiblesError();
    }
    let contenido: Buffer;
    try {
      contenido = await this.deps.almacen.leerVerificado(d.ruta, d.sha256);
    } catch (error) {
      if (error instanceof DocumentoAlteradoError) {
        await this.deps.uow.ejecutar(() =>
          this.deps.historial.registrar({
            accion: 'DOCUMENTO_ALTERADO',
            entidad,
            detalle: { documentoId: d.id, ruta: d.ruta, faltante: error.faltante },
          }),
        );
      }
      throw error;
    }
    await this.deps.uow.ejecutar(() =>
      this.deps.historial.registrar({
        accion: 'DOCUMENTO_DESCARGADO',
        entidad,
        detalle: { documentoId: d.id, huella: d.sha256.toString('hex') },
      }),
    );
    return { contenido, nombre: d.nombreOriginal, tipoMime: d.tipoMime, sha256: d.sha256 };
  }
}
