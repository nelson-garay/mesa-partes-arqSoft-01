/**
 * La entrega de un documento, común a las dos descargas (T100 de la 002; FR-009, FR-020, research
 * D2). La huella se comprueba ANTES de devolver un solo byte: si no coincide o el archivo falta, se
 * registra DOCUMENTO_ALTERADO (en su propia transacción, para que quede aunque se lance el error) y
 * no se entrega nada. El evento de descarga se registra antes de devolver el contenido.
 *
 * Aquí NO se decide quién puede descargar: lo decide cada caso de uso antes de llamar.
 */
import { DocumentoAlteradoError, NoEncontradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { DocumentoGuardado, RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface DependenciasEntrega {
  expedientes: Pick<RepositorioExpedientes, 'obtenerDocumento'>;
  almacen: Pick<AlmacenDocumentos, 'leerVerificado'>;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

export const entidadDelDocumento = (d: DocumentoGuardado) => ({
  tipo: 'EXPEDIENTE' as const,
  id: d.expedienteId,
  etiqueta: d.expedienteCodigo,
});

export async function buscarDocumento(
  expedientes: DependenciasEntrega['expedientes'],
  expedienteId: string,
  documentoId: string,
): Promise<DocumentoGuardado> {
  const d = await expedientes.obtenerDocumento(expedienteId, documentoId);
  if (!d) throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
  return d;
}

/** `detalle` se agrega al evento DOCUMENTO_DESCARGADO. */
export async function entregarDocumento(
  deps: DependenciasEntrega,
  d: DocumentoGuardado,
  detalle: Record<string, unknown> = {},
) {
  const entidad = entidadDelDocumento(d);
  let contenido: Buffer;
  try {
    contenido = await deps.almacen.leerVerificado(d.ruta, d.sha256);
  } catch (error) {
    if (error instanceof DocumentoAlteradoError) {
      await deps.uow.ejecutar(() =>
        deps.historial.registrar({
          accion: 'DOCUMENTO_ALTERADO',
          entidad,
          detalle: { documentoId: d.id, ruta: d.ruta, faltante: error.faltante },
        }),
      );
    }
    throw error;
  }
  await deps.uow.ejecutar(() =>
    deps.historial.registrar({
      accion: 'DOCUMENTO_DESCARGADO',
      entidad,
      detalle: { documentoId: d.id, huella: d.sha256.toString('hex'), ...detalle },
    }),
  );
  return { contenido, nombre: d.nombreOriginal, tipoMime: d.tipoMime, sha256: d.sha256 };
}
