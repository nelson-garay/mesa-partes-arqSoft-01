/**
 * Líneas del informe PDF (T059; data-model › DatosDelInforme; FR-017, FR-018). Función pura: el
 * contenido del informe en orden, sin dibujar. Lleva quién lo generó, cuándo (hora de Lima), el
 * periodo, el alcance y los filtros, los conteos, el aviso de estado actual y la leyenda de que NO es un
 * documento firmado digitalmente. No lleva ningún dato de un expediente ni del administrado (FR-013).
 */
import { ESTADOS_DEL_REPORTE, type EstadoReporte } from './estado-reporte.js';
import type { TipoPeriodo } from './periodo.js';
import type { Reporte } from './reporte.js';

/** FR-018: el informe es un reporte de apoyo, no un acto administrativo firmado. */
export const LEYENDA_NO_FIRMADO = 'Este informe no es un documento firmado digitalmente.';

export interface DatosDelInforme {
  institucion: string;
  generadoPor: { nombreCompleto: string; rol: string };
  reporte: Reporte;
}

export interface LineaInforme {
  texto: string;
  estilo: 'titulo' | 'seccion' | 'normal' | 'destacado';
}

const NOMBRES_DE_ROL: Record<string, string> = {
  OPERADOR_MESA_PARTES: 'Operador de Mesa de Partes',
  USUARIO_AREA: 'Usuario de área',
  DIRECCION_GENERAL: 'Dirección General',
  ADMINISTRADOR_SISTEMA: 'Administrador del sistema',
};

const NOMBRES_DE_PERIODO: Record<TipoPeriodo, string> = { DIA: 'Día', MES: 'Mes', ANIO: 'Año' };

const NOMBRES_DE_ESTADO: Record<EstadoReporte, string> = {
  RECIBIDO: 'Recibido',
  EN_TRAMITE: 'En trámite',
  RESPONDIDO: 'Respondido',
  ARCHIVADO: 'Archivado',
};

const fechaHoraLima = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function nombreDeRol(rol: string): string {
  return NOMBRES_DE_ROL[rol] ?? rol;
}

export function lineasDelInforme(d: DatosDelInforme): LineaInforme[] {
  const { reporte: r } = d;
  const l: LineaInforme[] = [];
  const agregar = (texto: string, estilo: LineaInforme['estilo'] = 'normal') =>
    l.push({ texto, estilo });

  agregar(d.institucion, 'titulo');
  agregar('Informe de expedientes por periodo y estado', 'titulo');

  agregar('Generación', 'seccion');
  agregar(`Generado por: ${d.generadoPor.nombreCompleto} (${nombreDeRol(d.generadoPor.rol)})`);
  agregar(
    `Fecha y hora de generación (Lima): ${fechaHoraLima.format(r.generadoEn).replace(',', '')}`,
  );

  agregar('Filtros aplicados', 'seccion');
  agregar(`Periodo: ${NOMBRES_DE_PERIODO[r.periodo.tipo]} ${r.periodo.valor}`);
  agregar(
    r.alcance.tipo === 'GLOBAL'
      ? 'Alcance: Todo el sistema'
      : `Alcance: ${r.alcance.areaNombre ?? 'Área indicada'}`,
  );
  agregar(
    `Estado destacado: ${r.estadoDestacado === null ? 'Todos' : NOMBRES_DE_ESTADO[r.estadoDestacado]}`,
  );

  agregar('Resultado', 'seccion');
  agregar(`Total: ${r.total}`, 'destacado');
  for (const estado of ESTADOS_DEL_REPORTE) {
    agregar(`${NOMBRES_DE_ESTADO[estado]}: ${r.porEstado[estado]}`);
  }
  agregar(`Pendientes: ${r.pendientes}`, 'destacado');

  agregar('Aviso', 'seccion');
  agregar(r.avisoEstadoActual);
  agregar(LEYENDA_NO_FIRMADO, 'destacado');
  return l;
}
