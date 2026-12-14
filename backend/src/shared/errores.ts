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

/**
 * 007 · Reportes (ADR-021): un rol que no es Operador envió `areaId` → 400 FILTRO_NO_PERMITIDO. Código
 * propio y no `ENTRADA_INVALIDA`: la forma de la entrada es válida, lo que no se permite es el filtro,
 * y un intento de manipulación debe verse y poder probarse (FR-011, SC-003).
 */
export class FiltroNoPermitidoError extends ErrorDelSistema {
  readonly codigo = 'FILTRO_NO_PERMITIDO';
  constructor(
    mensaje = 'Su rol no puede filtrar el reporte por área: se muestran los expedientes que le corresponden.',
  ) {
    super(mensaje);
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

// --------------------------------------------------------------------------- 002: Recepción

/** Motivos de rechazo de un archivo (FR-007, research D1; contracts/openapi.yaml › ProblemaArchivo). */
export type MotivoRechazoArchivo =
  | 'ARCHIVO_MUY_GRANDE'
  | 'TIPO_NO_PERMITIDO'
  | 'PDF_ILEGIBLE'
  | 'PDF_PROTEGIDO'
  | 'PDF_CONTENIDO_ACTIVO'
  | 'ZIP_DANADO'
  | 'ZIP_CIFRADO'
  | 'ZIP_ANIDADO'
  | 'ZIP_CONTENIDO_NO_PERMITIDO'
  | 'ZIP_DEMASIADO_GRANDE';

/** El archivo no pasó la validación → 422 con su motivo (y la entrada del ZIP, si aplica). */
export class ArchivoRechazadoError extends ErrorDelSistema {
  readonly codigo = 'ARCHIVO_RECHAZADO';
  constructor(
    readonly motivo: MotivoRechazoArchivo,
    mensaje: string,
    readonly entrada?: string,
  ) {
    super(mensaje);
  }
}

/**
 * Falta un requisito del formulario (p. ej., el voucher en un trámite con costo, FR-005) → 422.
 * No es un rechazo del ingreso: el trámite todavía no se presentó.
 */
export class RequisitoFaltanteError extends ErrorDelSistema {
  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** El archivo o el envío supera su tamaño máximo (ARCHIVO_MUY_GRANDE | ENVIO_MUY_GRANDE) → 413. */
export class CargaMuyGrandeError extends ErrorDelSistema {
  constructor(
    readonly codigo: 'ARCHIVO_MUY_GRANDE' | 'ENVIO_MUY_GRANDE',
    readonly maximoMb: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Un documento no coincide con su huella o falta (FR-009, research D2) → 500 y alerta a TI. */
export class DocumentoAlteradoError extends ErrorDelSistema {
  readonly codigo = 'DOCUMENTO_ALTERADO';
  constructor(
    readonly ruta: string,
    readonly faltante: boolean,
  ) {
    super(
      faltante
        ? 'El documento no se encuentra en el almacenamiento. Avise al personal de TI.'
        : 'El documento no coincide con su huella registrada. Avise al personal de TI.',
    );
  }
}

/** Un límite de uso del formulario público se superó (FR-022, research D8) → 429. */
export class DemasiadasPeticionesError extends ErrorDelSistema {
  readonly codigo = 'DEMASIADAS_PETICIONES';
  constructor(
    mensaje: string,
    /** Cuándo vuelve a poder intentarlo. */
    readonly reintentarEn: Date,
  ) {
    super(mensaje);
  }
}

export type MotivoCodigoVerificacion = 'CODIGO_INCORRECTO' | 'CODIGO_VENCIDO' | 'INTENTOS_AGOTADOS';

/** El código de verificación no se aceptó (research D6) → 422 con los intentos restantes. */
export class CodigoVerificacionError extends ErrorDelSistema {
  constructor(
    readonly codigo: MotivoCodigoVerificacion,
    readonly intentosRestantes: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Falta la cabecera Idempotency-Key en una presentación (research D8) → 428. */
export class FaltaIdempotencyKeyError extends ErrorDelSistema {
  readonly codigo = 'FALTA_IDEMPOTENCY_KEY';
  constructor(mensaje = 'Falta la cabecera Idempotency-Key con la clave del formulario.') {
    super(mensaje);
  }
}

// --------------------------------------------------------------------------- 003: Derivación

/** Mesa de Partes ya no descarga los documentos de un expediente derivado (FR-026) → 403. */
export class DocumentosNoDisponiblesError extends AccesoDenegadoError {
  constructor(
    mensaje = 'El expediente ya fue derivado: sus documentos los descarga el área que lo tiene.',
  ) {
    super(mensaje, 'DOCUMENTOS_NO_DISPONIBLES');
  }
}

/** El voucher solo se descarga con una derivación vigente de atención (research D5) → 403. */
export class VoucherSoloAtencionError extends AccesoDenegadoError {
  constructor(mensaje = 'El voucher solo lo ve el área que atiende el expediente.') {
    super(mensaje, 'VOUCHER_SOLO_ATENCION');
  }
}

export class ExpedienteYaDerivadoError extends ReglaNegocioError {
  constructor(mensaje = 'El expediente ya fue derivado.') {
    super(mensaje, 'EXPEDIENTE_YA_DERIVADO');
  }
}

export class AreaInactivaError extends ReglaNegocioError {
  constructor(mensaje = 'El área de destino está desactivada.') {
    super(mensaje, 'AREA_INACTIVA');
  }
}

export class AreaDestinoIgualOrigenError extends ReglaNegocioError {
  constructor(mensaje = 'El área de destino debe ser distinta del área de origen.') {
    super(mensaje, 'AREA_DESTINO_IGUAL_ORIGEN');
  }
}

export class RecepcionNoConfirmadaError extends ReglaNegocioError {
  constructor(mensaje = 'Confirme la recepción antes de derivar el expediente.') {
    super(mensaje, 'RECEPCION_NO_CONFIRMADA');
  }
}

export class DerivacionMultipleNoPermitidaError extends ReglaNegocioError {
  constructor(mensaje = 'Este documento no admite varias áreas de destino.') {
    super(mensaje, 'DERIVACION_MULTIPLE_NO_PERMITIDA');
  }
}

export class AtencionYaVigenteError extends ReglaNegocioError {
  constructor(mensaje = 'El expediente ya tiene un área encargada de atenderlo.') {
    super(mensaje, 'ATENCION_YA_VIGENTE');
  }
}

export class MesaPartesNoDevuelveError extends ReglaNegocioError {
  constructor(mensaje = 'Mesa de Partes no devuelve: puede volver a derivar el expediente.') {
    super(mensaje, 'MESA_PARTES_NO_DEVUELVE');
  }
}

/** Otra persona actuó antes sobre la derivación (research D2) → 409 con el estado actual. */
export class DerivacionCambioEstadoError extends ReglaNegocioError {
  constructor(
    readonly estadoActual: string,
    mensaje = 'Otra persona ya actuó sobre esta derivación. Vuelva a cargarla.',
  ) {
    super(mensaje, 'DERIVACION_CAMBIO_ESTADO');
  }
}

// --------------------------------------------------------------------------- 005: Respuestas

/** El área no puede responder el expediente (FR-001; research D1) → 403. */
export class SinCompetenciaRespuestaError extends AccesoDenegadoError {
  constructor(
    codigo: 'ROL_SIN_PERMISO' | 'SOLO_CONOCIMIENTO' | 'SIN_ATENCION_VIGENTE',
    mensaje: string,
  ) {
    super(mensaje, codigo);
  }
}

/** El expediente está archivado: es de solo lectura (RN-04; FR-021) → 409. */
export class ExpedienteArchivadoError extends ReglaNegocioError {
  constructor(mensaje = 'El expediente está archivado: ya no admite más actuaciones.') {
    super(mensaje, 'EXPEDIENTE_ARCHIVADO');
  }
}

/** El área debe haber respondido antes de archivar (`ARCHIVO_EXIGE_RESPUESTA`, FR-020) → 409. */
export class ArchivoExigeRespuestaError extends ReglaNegocioError {
  constructor(mensaje = 'Para archivar este expediente, el área debe haber respondido antes.') {
    super(mensaje, 'ARCHIVO_EXIGE_RESPUESTA');
  }
}

/** Una respuesta solo corrige otra del mismo expediente (FR-004) → 409. */
export class CorreccionInvalidaError extends ReglaNegocioError {
  constructor(mensaje = 'Solo puede corregir una respuesta de este mismo expediente.') {
    super(mensaje, 'CORRECCION_INVALIDA');
  }
}

// --------------------------------------------------------------------------- 007: Reportes

/**
 * No se pudo dejar el evento del informe en el historial → 503 (ADR-022, FR-020). El informe no se
 * genera ni se entrega sin su evento. El mensaje es fijo: la causa (`cause`) queda en el error para el
 * registro del servidor y nunca llega a la respuesta.
 */
export class AuditoriaNoDisponibleError extends ErrorDelSistema {
  readonly codigo = 'AUDITORIA_NO_DISPONIBLE';
  constructor(opciones?: { cause?: unknown }) {
    super(
      'No se pudo registrar la auditoría del informe, por eso no se generó. Intente nuevamente en unos minutos.',
    );
    if (opciones?.cause !== undefined) this.cause = opciones.cause;
  }
}

// --------------------------------------------------------------------------- 004: Observaciones

/** El área no puede observar el expediente (FR-001, FR-003; ADR-027) → 403. */
export class SinCompetenciaObservacionError extends AccesoDenegadoError {
  constructor(
    codigo: 'ROL_SIN_PERMISO' | 'SOLO_CONOCIMIENTO' | 'SIN_ATENCION_VIGENTE',
    mensaje: string,
  ) {
    super(mensaje, codigo);
  }
}

/** El expediente ya tiene una observación sin subsanar (FR-005) → 409. */
export class ObservacionYaVigenteError extends ReglaNegocioError {
  constructor(
    mensaje = 'Este expediente ya tiene una observación vigente: espere su subsanación.',
  ) {
    super(mensaje, 'OBSERVACION_YA_VIGENTE');
  }
}

/** No hay una observación vigente que subsanar (FR-025) → 409. */
export class SinObservacionVigenteError extends ReglaNegocioError {
  constructor(mensaje = 'Este expediente no tiene una observación pendiente de subsanar.') {
    super(mensaje, 'SIN_OBSERVACION_VIGENTE');
  }
}

/** El documento a reemplazar no existe, es de otro expediente o ya fue reemplazado (FR-023) → 409. */
export class ReemplazoNoVigenteError extends ReglaNegocioError {
  constructor(
    mensaje = 'Uno de los documentos que quiere reemplazar ya no es la versión vigente. Revise la lista y vuelva a intentarlo.',
  ) {
    super(mensaje, 'REEMPLAZO_NO_VIGENTE');
  }
}

/**
 * Error de forma de la subsanación, con código propio para poder probarlo (ADR-025) → 400:
 * `ORDEN_DE_CAMPOS_INVALIDO` (un archivo antes de `codigo` o `clave`) o `ARCHIVO_REPETIDO`.
 */
export class EnvioInvalidoError extends ErrorDelSistema {
  constructor(
    readonly codigo: 'ORDEN_DE_CAMPOS_INVALIDO' | 'ARCHIVO_REPETIDO',
    mensaje: string,
  ) {
    super(mensaje);
  }
}
