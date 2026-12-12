/**
 * Puerto del consumidor (T021; ADR-015): la regla de acceso del personal a un expediente. La
 * decide Derivación (`crearConsultaAcceso(pool)`), que lo cumple por estructura; Respuestas declara
 * solo lo que usa y no importa el tipo `ConsultaAcceso`.
 */
export interface AccesoDeAreaResultado {
  datos: boolean;
  documentos: boolean;
  /** Solo con una derivación vigente de ATENCIÓN (fase 5). */
  voucher: boolean;
  archivado?: boolean;
}

export interface AccesoDeArea {
  accesoDeArea(expedienteId: string, areaId: string): Promise<AccesoDeAreaResultado>;
}
