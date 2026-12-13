/**
 * Puerto del consumidor (ADR-015): la regla de acceso del personal a un expediente. La decide
 * Derivación (`crearConsultaAcceso(pool)`), que lo cumple por estructura; Observaciones declara solo
 * lo que usa y no importa el tipo `ConsultaAcceso`.
 */
export interface AccesoDeAreaResultado {
  datos: boolean;
  documentos: boolean;
  archivado?: boolean;
}

export interface AccesoDeArea {
  accesoDeArea(expedienteId: string, areaId: string): Promise<AccesoDeAreaResultado>;
}
