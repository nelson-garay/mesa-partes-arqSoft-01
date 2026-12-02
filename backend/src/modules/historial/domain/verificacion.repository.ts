/**
 * Puerto RepositorioVerificaciones (T075): verificaciones de integridad, sus alertas y la lectura
 * del historial por lotes para recorrerlo (research D3).
 */
import type { AlertaIntegridad } from './alerta-integridad.js';
import type {
  DetalleVerificacion,
  EventoAlmacenado,
  OrigenVerificacion,
  ResultadoVerificacion,
  VerificacionIntegridad,
} from './verificacion-integridad.js';

/** Lo que se guarda al terminar una verificación. */
export interface FinVerificacion {
  estado: ResultadoVerificacion;
  eventosVerificados: number;
  ultimaSecuencia: bigint | null;
  primeraSecuenciaAfectada: bigint | null;
  detalle: DetalleVerificacion;
}

export type ResultadoRevisionAlerta =
  | { resultado: 'REVISADA'; alerta: AlertaIntegridad }
  | { resultado: 'YA_REVISADA' }
  | { resultado: 'NO_EXISTE' };

export interface RepositorioVerificaciones {
  /**
   * Crea una verificación PENDIENTE. Lanza ReglaNegocioError `VERIFICACION_EN_CURSO` si ya hay
   * una pendiente o en curso (solo puede haber una a la vez).
   */
  crear(datos: {
    id?: string;
    origen: OrigenVerificacion;
    solicitadaPor: string | null;
  }): Promise<VerificacionIntegridad>;
  obtener(id: string): Promise<VerificacionIntegridad | null>;
  /** PENDIENTE → EN_CURSO. Devuelve false si no estaba PENDIENTE (ya se ejecutó o no existe). */
  iniciar(id: string, ahora: Date): Promise<boolean>;
  finalizar(id: string, fin: FinVerificacion, ahora: Date): Promise<void>;
  /** Ids de las verificaciones EN_CURSO (al arrancar, son las que se interrumpieron). */
  enCurso(): Promise<string[]>;

  crearAlerta(verificacionId: string): Promise<string>;
  alertasPendientes(): Promise<AlertaIntegridad[]>;
  /** Marca la alerta como revisada si aún no lo estaba (data-model.md › alerta_integridad.revisada_por, revisada_en). */
  revisarAlerta(id: string, usuarioId: string, ahora: Date): Promise<ResultadoRevisionAlerta>;

  /** Secuencia del último evento del historial, o null si está vacío. */
  ultimaSecuencia(): Promise<bigint | null>;
  /** Hasta `limite` eventos con `despuesDe < secuencia <= hasta`, ordenados por secuencia. */
  leerEventos(despuesDe: bigint, hasta: bigint, limite: number): Promise<EventoAlmacenado[]>;
  /** De las secuencias dadas, las que existen en el historial. */
  secuenciasExistentes(secuencias: bigint[]): Promise<Set<bigint>>;
}
