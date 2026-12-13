/**
 * Descarga del informe PDF del reporte (007, historia 3; ADR-022; contracts/openapi.yaml). Solo el
 * Operador. Si el servidor no pudo dejar el evento de auditoría responde 503 AUDITORIA_NO_DISPONIBLE y
 * no hay PDF: aquí se lanza el error y no se guarda ningún archivo.
 */
import { guardarArchivo, pedirArchivo } from './archivos';
import type { FiltrosReporte } from './reportes';

export const NOMBRE_DEL_INFORME = 'reporte-expedientes.pdf';

export const apiInforme = {
  async descargar(filtros: FiltrosReporte): Promise<void> {
    const consulta = new URLSearchParams({ periodo: filtros.periodo, valor: filtros.valor });
    if (filtros.estado) consulta.set('estado', filtros.estado);
    if (filtros.areaId) consulta.set('areaId', filtros.areaId);
    const pdf = await pedirArchivo(
      'GET',
      `/api/v1/reportes/expedientes/informe?${consulta.toString()}`,
    );
    guardarArchivo(pdf, NOMBRE_DEL_INFORME);
  },
};
