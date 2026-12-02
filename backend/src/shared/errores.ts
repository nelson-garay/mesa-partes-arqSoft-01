/**
 * Errores comunes (T023). No conocen HTTP: `errores.middleware.ts` los traduce a problem+json.
 * Cada error lleva un `codigo` estable que usa la interfaz (contracts/openapi.yaml › Problema).
 */

export abstract class ErrorDelSistema extends Error {
  abstract readonly codigo: string;
  constructor(mensaje: string) {
    super(mensaje);
    this.name = new.target.name;
  }
}

/** Se viola una regla de negocio (nombre duplicado, área desactivada, último administrador…) → 409. */
export class ReglaNegocioError extends ErrorDelSistema {
  constructor(
    mensaje: string,
    readonly codigo: string = 'REGLA_DE_NEGOCIO',
    readonly detalle?: Record<string, unknown>,
  ) {
    super(mensaje);
  }
}

/** El recurso no existe → 404. */
export class NoEncontradoError extends ErrorDelSistema {
  constructor(
    mensaje: string,
    readonly codigo: string = 'NO_ENCONTRADO',
  ) {
    super(mensaje);
  }
}

/** Bloqueo optimista: otro administrador cambió el registro (research D6) → 412. */
export class ConflictoVersionError extends ErrorDelSistema {
  readonly codigo = 'REGISTRO_MODIFICADO';
  constructor(mensaje = 'Otro administrador modificó este registro. Vuelva a cargarlo.') {
    super(mensaje);
  }
}

/** Falta la cabecera If-Match en una modificación con bloqueo optimista → 428. */
export class FaltaIfMatchError extends ErrorDelSistema {
  readonly codigo = 'FALTA_IF_MATCH';
  constructor(mensaje = 'Falta la cabecera If-Match con la versión del registro.') {
    super(mensaje);
  }
}

export interface ErrorDeCampo {
  campo: string;
  mensaje: string;
}

/** La entrada no cumple las reglas de forma (longitud, formato…) → 400. */
export class DatosInvalidosError extends ErrorDelSistema {
  readonly codigo = 'ENTRADA_INVALIDA';
  readonly errores: ErrorDeCampo[];
  constructor(campoOErrores: string | ErrorDeCampo[], mensaje = 'El valor no es válido') {
    const errores =
      typeof campoOErrores === 'string' ? [{ campo: campoOErrores, mensaje }] : campoOErrores;
    super(errores.map((e) => `${e.campo}: ${e.mensaje}`).join('; '));
    this.errores = errores;
  }
}

/** Motivos de rechazo de una contraseña (FR-033; contracts/openapi.yaml › ProblemaContrasena). */
export type MotivoRechazoContrasena =
  | 'MUY_CORTA'
  | 'MUY_LARGA'
  | 'BLOQUEADA'
  | 'IGUAL_AL_USUARIO'
  | 'IGUAL_A_LA_ASIGNADA'
  | 'CONTRASENA_ACTUAL_INCORRECTA';

/** La contraseña no cumple la política (FR-033) → 422. */
export class ContrasenaRechazadaError extends ErrorDelSistema {
  readonly codigo = 'CONTRASENA_RECHAZADA';
  constructor(
    readonly motivos: MotivoRechazoContrasena[],
    readonly minimo: number,
  ) {
    super(`La contraseña no cumple la política: ${motivos.join(', ')}`);
  }
}

/** No hay una sesión válida → 401. */
export class NoAutenticadoError extends ErrorDelSistema {
  constructor(
    mensaje = 'Debe iniciar sesión.',
    readonly codigo: string = 'NO_AUTENTICADO',
  ) {
    super(mensaje);
  }
}

/** El rol no permite la operación, o falta la protección CSRF → 403. */
export class AccesoDenegadoError extends ErrorDelSistema {
  constructor(
    mensaje = 'No tiene permiso para realizar esta operación.',
    readonly codigo: string = 'ACCESO_DENEGADO',
  ) {
    super(mensaje);
  }
}
