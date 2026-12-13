/**
 * Alcance del reporte (T020; data-model › Alcance): qué expedientes cuenta. Aquí solo el tipo; la
 * función `alcanceDe(usuario, filtros)`, que lo decide según el rol, es de la Fase 2 (T028).
 * El `areaId` sale de la sesión o del filtro validado del Operador, nunca de otro lugar (ADR-021).
 */
export type Alcance = { tipo: 'GLOBAL' } | { tipo: 'AREA'; areaId: string };
