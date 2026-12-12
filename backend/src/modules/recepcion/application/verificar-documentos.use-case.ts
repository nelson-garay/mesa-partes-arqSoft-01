/**
 * VerificarDocumentosUseCase (T103; FR-009, research D2). Recorre los documentos y compara su huella:
 * separa los alterados, los faltantes (hay fila y no hay archivo) y los huérfanos (hay archivo y no
 * hay fila). NUNCA borra nada; deja DOCUMENTOS_VERIFICADOS con las rutas relativas.
 * Desde la 003 (T179; FR-033) también comprueba los documentos de otros módulos, que le llegan por
 * el puerto `DocumentosExternos`: tienen fila (no son huérfanos) y su huella se verifica igual.
 */
import { DocumentoAlteradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { AlmacenDocumentos } from '../domain/almacen-documentos.port.js';
import {
  comoListaDeFuentes,
  type FuentesDocumentosExternos,
} from '../domain/documentos-externos.port.js';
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
      documentosExternos: FuentesDocumentosExternos;
      almacen: Pick<AlmacenDocumentos, 'leerVerificado' | 'recorrerDocumentos'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(): Promise<ResultadoVerificacion> {
    const documentos: Array<{ ruta: string; sha256: Buffer }> = [
      ...(await this.deps.expedientes.todosLosDocumentos()),
    ];
    // Cada fuente externa (derivación, respuestas) aporta sus documentos: no son huérfanos.
    for (const fuente of comoListaDeFuentes(this.deps.documentosExternos)) {
      documentos.push(...(await fuente.todosLosDocumentos()));
    }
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
