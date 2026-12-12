/** La vista del acto de archivo para el personal (contracts/openapi.yaml › ArchivoDelExpediente). */
import type { ArchivoExpediente } from '../domain/archivo-expediente.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';

export interface ArchivoVista {
  expedienteId: string;
  archivadoEn: Date;
  /** Nombre del área que archivó. */
  area: string;
  archivadoPor: string;
  titulo: ArchivoExpediente['titulo'];
  motivo: string;
}

export async function vistaDeArchivo(
  deps: {
    areas: Pick<ConsultaAreas, 'obtener'>;
    personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
  },
  a: ArchivoExpediente,
): Promise<ArchivoVista> {
  const [area, nombres] = await Promise.all([
    deps.areas.obtener(a.areaId),
    deps.personal.nombresDeUsuario([a.archivadoPor]),
  ]);
  return {
    expedienteId: a.expedienteId,
    archivadoEn: a.archivadoEn,
    area: area?.nombre ?? '(área eliminada)',
    archivadoPor: nombres.get(a.archivadoPor) ?? '(usuario desconocido)',
    titulo: a.titulo,
    motivo: a.motivo,
  };
}
