/**
 * ArchivoExpediente (T086; 005 data-model.md §3.1, §5.3): el acto de archivar un expediente. Objeto
 * de valor inmutable creado por `ArchivarExpedienteUseCase`; se inserta una sola vez y nunca se
 * modifica ni se borra (Principio II). No hay reapertura.
 */
import type { TituloArchivo } from './politica-archivo.js';

export interface ArchivoExpediente {
  readonly id: string;
  readonly expedienteId: string;
  /** Copia no personal, para buscar y mostrar. */
  readonly expedienteCodigo: string;
  readonly titulo: TituloArchivo;
  /** Área que archivó (Mesa de Partes es un área). */
  readonly areaId: string;
  readonly archivadoPor: string;
  readonly archivadorRol: string;
  readonly motivo: string;
  readonly archivadoEn: Date;
}

export function crearArchivo(n: {
  id: string;
  expediente: { id: string; codigo: string };
  titulo: TituloArchivo;
  usuario: { id: string; rol: string; areaId: string };
  motivo: string;
  en: Date;
}): ArchivoExpediente {
  return Object.freeze({
    id: n.id,
    expedienteId: n.expediente.id,
    expedienteCodigo: n.expediente.codigo,
    titulo: n.titulo,
    areaId: n.usuario.areaId,
    archivadoPor: n.usuario.id,
    archivadorRol: n.usuario.rol,
    motivo: n.motivo,
    archivadoEn: n.en,
  });
}

/** Una fila de la vista de archivados (FR-025). */
export interface ArchivadoRegistrado {
  archivo: ArchivoExpediente;
  /** El área conserva el acceso a datos (derivación vigente) o es Mesa de Partes (FR-026 de 003). */
  conAcceso: boolean;
}

export interface FiltrosArchivados {
  /** Mesa de Partes ve todos; un área, solo donde participó como origen o destino. */
  areaId: string;
  todos: boolean;
  /** Fechas AAAA-MM-DD del archivo, en la hora de Lima. */
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina: number;
  tamano: number;
}
