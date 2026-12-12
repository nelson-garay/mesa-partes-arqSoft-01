/**
 * Puerto del consumidor (T087; ADR-015): ¿el área ya respondió este expediente? Solo se consulta con
 * `ARCHIVO_EXIGE_RESPUESTA=true` (FR-020). Lo cumple `crearRespuestasDelArea(pool)` de Respuestas;
 * Derivación no importa el módulo.
 */
export interface RespuestasDelArea {
  haRespondido(expedienteId: string, areaId: string): Promise<boolean>;
}
