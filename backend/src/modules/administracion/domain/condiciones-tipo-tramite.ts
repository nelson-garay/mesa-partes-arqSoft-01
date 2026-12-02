/**
 * CondicionesTipoTramite (T118; data-model.md › condicion_tipo_tramite.tipo_tramite_id,
 * condicion_tipo_tramite.registrada_por, condicion_tipo_tramite.requisitos,
 * condicion_tipo_tramite.costo, condicion_tipo_tramite.plazo_dias_habiles,
 * condicion_tipo_tramite.area_destino_id, condicion_tipo_tramite.numero_version,
 * condicion_tipo_tramite.vigente_desde, condicion_tipo_tramite.vigente_hasta).
 * Cada versión es inmutable (FR-023): cambiar una condición cierra la vigente y abre otra. El
 * expediente guardará el id de la versión vigente al presentarse (FR-024).
 */
import {
  DatosInvalidosError,
  ReglaNegocioError,
  type ErrorDeCampo,
} from '../../../shared/errores.js';
import type { Area } from './area.js';

export const MAXIMO_REQUISITOS = 50;
export const PLAZO_MAXIMO = 365;
/** Soles con hasta dos decimales; `numeric(10,2)` admite hasta 8 dígitos enteros. */
const FORMATO_COSTO = /^\d{1,8}(\.\d{1,2})?$/;

export const MENSAJE_COSTO =
  'El costo debe ser un monto en soles mayor o igual a cero, con hasta dos decimales (0 = gratuito).';
export const MENSAJE_PLAZO = `El plazo debe ser un número entero de días hábiles, de 1 a ${PLAZO_MAXIMO}.`;

/** Lo que el administrador indica para una versión de condiciones. */
export interface DatosCondiciones {
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  /** El área destino leída del repositorio (null si no existe). */
  area: Area | null;
}

/** Condiciones validadas y normalizadas, aún sin número de versión ni vigencia. */
export interface NuevasCondiciones {
  requisitos: string[];
  /** Con dos decimales: "0.00" es gratuito. */
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
  areaDestinoNombre: string;
}

/** Una versión nueva, lista para guardarse. */
export interface NuevaVersionCondiciones extends NuevasCondiciones {
  numeroVersion: number;
  vigenteDesde: Date;
  registradaPor: string;
}

function normalizarCosto(costo: string): string | null {
  const limpio = costo.trim();
  if (!FORMATO_COSTO.test(limpio)) return null;
  const [enteros, decimales = ''] = limpio.split('.');
  return `${Number(enteros)}.${decimales.padEnd(2, '0')}`;
}

/**
 * Valida las condiciones (FR-022) y devuelve TODOS los errores de forma a la vez, para indicar
 * qué falta (H5-E2). Un área destino desactivada es una regla de negocio (409).
 */
export function validarCondiciones(datos: DatosCondiciones): NuevasCondiciones {
  const errores: ErrorDeCampo[] = [];
  const requisitos = datos.requisitos.map((r) => r.trim());
  if (requisitos.length > MAXIMO_REQUISITOS) {
    errores.push({ campo: 'requisitos', mensaje: `Como máximo ${MAXIMO_REQUISITOS} requisitos.` });
  }
  requisitos.forEach((r, i) => {
    const largo = [...r].length;
    if (largo < 1 || largo > 500) {
      errores.push({
        campo: `requisitos.${i}`,
        mensaje: 'Cada requisito debe tener de 1 a 500 caracteres.',
      });
    }
  });
  const costo = normalizarCosto(datos.costo);
  if (costo === null) errores.push({ campo: 'costo', mensaje: MENSAJE_COSTO });
  const plazo = datos.plazoDiasHabiles;
  if (!Number.isInteger(plazo) || plazo < 1 || plazo > PLAZO_MAXIMO) {
    errores.push({ campo: 'plazoDiasHabiles', mensaje: MENSAJE_PLAZO });
  }
  if (!datos.area) {
    errores.push({
      campo: 'areaDestinoId',
      mensaje: 'El área destino es obligatoria y debe existir.',
    });
  }
  if (errores.length > 0) throw new DatosInvalidosError(errores);

  const area = datos.area!;
  if (!area.activa) {
    throw new ReglaNegocioError(
      'El área destino está desactivada: elija un área activa.',
      'AREA_DESACTIVADA',
    );
  }
  return {
    requisitos,
    costo: costo!,
    plazoDiasHabiles: plazo,
    areaDestinoId: area.id,
    areaDestinoNombre: area.nombre,
  };
}

export interface DatosVersion extends NuevaVersionCondiciones {
  id: string;
  tipoTramiteId: string;
  vigenteHasta: Date | null;
}

export class CondicionesTipoTramite {
  readonly id: string;
  readonly tipoTramiteId: string;
  readonly numeroVersion: number;
  readonly requisitos: string[];
  readonly costo: string;
  readonly plazoDiasHabiles: number;
  readonly areaDestinoId: string;
  readonly areaDestinoNombre: string;
  readonly vigenteDesde: Date;
  readonly vigenteHasta: Date | null;
  readonly registradaPor: string;

  constructor(datos: DatosVersion) {
    this.id = datos.id;
    this.tipoTramiteId = datos.tipoTramiteId;
    this.numeroVersion = datos.numeroVersion;
    this.requisitos = [...datos.requisitos];
    this.costo = datos.costo;
    this.plazoDiasHabiles = datos.plazoDiasHabiles;
    this.areaDestinoId = datos.areaDestinoId;
    this.areaDestinoNombre = datos.areaDestinoNombre;
    this.vigenteDesde = datos.vigenteDesde;
    this.vigenteHasta = datos.vigenteHasta;
    this.registradaPor = datos.registradaPor;
  }

  /** Costo 0 = gratuito (FR-022). */
  get gratuito(): boolean {
    return Number(this.costo) === 0;
  }

  get vigente(): boolean {
    return this.vigenteHasta === null;
  }

  /** ¿Regía en esa fecha? El periodo es [vigenteDesde, vigenteHasta). */
  vigenteEn(fecha: Date): boolean {
    const t = fecha.getTime();
    return (
      this.vigenteDesde.getTime() <= t &&
      (this.vigenteHasta === null || t < this.vigenteHasta.getTime())
    );
  }

  /** La misma versión, cerrada en `hasta` (cuando empieza la siguiente). */
  cerrar(hasta: Date): CondicionesTipoTramite {
    if (hasta.getTime() <= this.vigenteDesde.getTime()) {
      throw new ReglaNegocioError(
        'Las condiciones no pueden terminar antes de haber empezado.',
        'CONDICIONES_PERIODO_INVALIDO',
      );
    }
    return new CondicionesTipoTramite({ ...this, vigenteHasta: hasta });
  }

  mismasQue(otras: NuevasCondiciones): boolean {
    return (
      this.costo === otras.costo &&
      this.plazoDiasHabiles === otras.plazoDiasHabiles &&
      this.areaDestinoId === otras.areaDestinoId &&
      this.requisitos.length === otras.requisitos.length &&
      this.requisitos.every((r, i) => r === otras.requisitos[i])
    );
  }

  /** Resumen para el detalle de los eventos (sin ids internos de la versión). */
  resumen() {
    return {
      numeroVersion: this.numeroVersion,
      requisitos: [...this.requisitos],
      costo: this.costo,
      plazoDiasHabiles: this.plazoDiasHabiles,
      areaDestinoId: this.areaDestinoId,
      areaDestinoNombre: this.areaDestinoNombre,
    };
  }
}
