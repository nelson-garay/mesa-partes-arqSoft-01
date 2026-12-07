/**
 * VerificarDocumentosUseCase (T103; FR-009, research D2). Recorre los documentos y compara su huella:
 * separa los alterados, los faltantes (hay fila y no hay archivo) y los huérfanos (hay archivo y no
 * hay fila). NUNCA borra nada; deja DOCUMENTOS_VERIFICADOS con las rutas relativas.
 */
import { DocumentoAlteradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import type { RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface ResultadoVerificacion {
  verificados: number;
  alterados: string[];
  faltantes: string[];
  huerfanos: string[];
}

export class VerificarDocumentosUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'todosLosDocumentos'>;
      almacen: Pick<AlmacenDocumentos, 'leerVerificado' | 'recorrerDocumentos'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(): Promise<ResultadoVerificacion> {
    const documentos = await this.deps.expedientes.todosLosDocumentos();
    const alterados: string[] = [];
    const faltantes: string[] = [];
    for (const d of documentos) {
      try {
        await this.deps.almacen.leerVerificado(d.ruta, d.sha256);
      } catch (error) {
        if (!(error instanceof DocumentoAlteradoError)) throw error;
        (error.faltante ? faltantes : alterados).push(d.ruta);
      }
    }
    const conFila = new Set(documentos.map((d) => d.ruta));
    const huerfanos: string[] = [];
    for await (const ruta of this.deps.almacen.recorrerDocumentos()) {
      if (!conFila.has(ruta)) huerfanos.push(ruta);
    }
    const resultado = { verificados: documentos.length, alterados, faltantes, huerfanos };
    await this.deps.uow.ejecutar(() =>
      this.deps.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'DOCUMENTOS_VERIFICADOS',
        entidad: { tipo: 'EXPEDIENTE', etiqueta: 'documentos' },
        detalle: { ...resultado },
      }),
    );
    return resultado;
  }
}
