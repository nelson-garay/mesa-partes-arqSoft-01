# API pública de los módulos (`index.ts`): Recepción y Notificaciones

Complementa [001/contracts/api-publica-modulos.md](../../001-base-administracion/contracts/api-publica-modulos.md).
Un módulo usa a otro **solo** por su `index.ts` (C4 nivel 3, regla 2; dependency-cruiser
`modulos-por-index`).

## Dependencias entre módulos en esta funcionalidad

```text
Recepción ──▶ Administración   (catálogo: tipos ofrecibles y condición ofrecible vigente;
                                nombres de usuario por id, solo lectura, para mostrar quién revisó un ingreso)
Recepción ──▶ Notificaciones   (programar envíos y consultar su estado)
Recepción ──▶ Historial        (registrar eventos)
Notificaciones ──▶ Historial   (resultado de cada envío)
```

Notificaciones **no** depende de Recepción (research D13). No hay ciclos.

## Módulo Notificaciones — `src/modules/notificaciones/index.ts` _(nuevo)_

```ts
export function crearModuloNotificaciones(deps: {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  logger: Logger;
  reloj?: Reloj;
  tareas?: PgBoss; // sin pg-boss, programar() falla (no hay envío posible)
  correo: {
    servidor: string;
    puerto: number;
    seguro: boolean;
    usuario?: string;
    clave?: string;
    remitente: string;
  };
  claveCifrado: Buffer; // CLAVE_CIFRADO_NOTIFICACIONES (32 bytes); AAD = id del envío (research D13)
  reintentos?: { limite: number; esperaSegundos: number; esperaMaximaSegundos: number }; // 7, 360, 21600 (research D7)
}): ModuloNotificaciones;

export interface ModuloNotificaciones {
  /**
   * Programa un correo. Se llama DENTRO de la unidad de trabajo de quien notifica: la fila
   * `envio` y el trabajo de pg-boss se confirman o se revierten junto con su operación
   * (research D7). El contenido se guarda cifrado y se borra al terminar (research D13).
   * Registra NOTIFICACION_PROGRAMADA.
   */
  programar(mensaje: MensajeCorreo, opciones?: { envioId?: string }): Promise<{ envioId: string }>;
  // `envioId` permite que quien notifica genere el id antes de abrir la transacción (research D4).

  /** Envíos de una referencia (p. ej., un expediente), del más reciente al más antiguo (FR-024). */
  enviosDe(referencia: { tipo: string; id: string }): Promise<EstadoEnvio[]>;

  /**
   * Nuevo envío de uno FALLIDO, con el contenido nuevo que entrega quien lo pide (sin la clave,
   * FR-017). Registra NOTIFICACION_REENVIO_SOLICITADO. Lanza ReglaNegocioError si no está FALLIDO.
   */
  reenviar(envioId: string, mensaje: MensajeCorreo): Promise<{ envioId: string }>;

  /** Registra el consumidor de la cola `notificaciones.enviar-correo` (main.ts, como Historial). */
  registrarTareas(): Promise<void>;
}

export interface MensajeCorreo {
  plantilla: 'CODIGO_VERIFICACION' | 'CARGO_RECEPCION';
  destinatario: string;
  referencia: { tipo: 'EXPEDIENTE' | 'VERIFICACION_CORREO'; id: string; etiqueta: string };
  asunto: string;
  texto: string;
  html: string;
  adjuntos?: Array<{ nombre: string; tipo: 'application/pdf'; contenido: Buffer }>; // vacío si el PDF del cargo no se pudo generar (research D3)
  incluyeClave: boolean; // solo el primer cargo (FR-017)
}

export interface EstadoEnvio {
  id: string;
  estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO';
  intentos: number;
  ultimoError: string | null;
  causa: 'DESTINATARIO' | 'CONFIGURACION' | 'TEMPORAL' | 'CONTENIDO_INVALIDO' | null; // research D7
  creadoEn: Date;
  enviadoEn: Date | null;
  fallidoEn: Date | null;
  incluyeClave: boolean;
  reenvioDe: string | null;
}
```

Notificaciones **no** publica rutas HTTP: Recepción expone el estado y el reenvío en sus propias
rutas.

## Módulo Recepción — `src/modules/recepcion/index.ts` _(nuevo)_

```ts
export function crearModuloRecepcion(deps: {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  catalogo: ConsultaCatalogo; // de administracion/index.ts
  usuarios: ConsultaUsuarios; // de administracion/index.ts: nombresDeUsuario(ids)
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe' | 'reenviar'>;
  config: ConfigRecepcion; // límites, formato del código, modo de la fecha, horario, secretos
  logger: Logger;
  reloj?: Reloj;
  requerirRol?: RequerirRol; // sin él, las rutas del personal quedan vacías
  tareas?: PgBoss; // limpieza de temporales y verificación de documentos
}): Promise<ModuloRecepcion>;

export interface ModuloRecepcion {
  /** Rutas /publico/* : se montan ANTES de `autenticacion` (como POST /sesion). */
  rutasPublicas: Router;
  /** Rutas /recepcion/* : después de `autenticacion` y `cambioContrasenaObligatorio`. */
  rutas: Router;
  /** Tareas pg-boss: limpieza de temporales (30 min) y verificación de documentos (semanal). */
  registrarTareas(): Promise<void>;
  /** Comando `verificar-documentos` (FR-009). */
  verificarDocumentos(): Promise<{
    verificados: number;
    alterados: string[]; // id de documento: el archivo no coincide con su huella
    faltantes: string[]; // id de documento: la fila existe y el archivo no
    huerfanos: string[]; // ruta relativa: el archivo existe y la fila no; se reporta y NO se borra
  }>;

  /** Lo usarán Derivación (003), Observaciones (004) y Respuestas y Consulta (005). */
  expedientes: {
    obtenerResumen(codigo: string): Promise<ResumenExpediente | null>;
  };
}

export interface ResumenExpediente {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  fechaPresentacion: string; // AAAA-MM-DD
  tipoTramiteId: string | null;
  condicionTipoTramiteId: string | null;
  areaDestinoId: string | null; // de las condiciones congeladas, para Derivación
  claseDocumento: 'OFICIO' | 'DOCUMENTO_EXTERNO' | 'DENUNCIA' | 'OTRO' | null;
}
```

`obtenerResumen` responde la pregunta de `diseño-interno-de-modulos.md`
(`RecepcionExpedientesAdapter` → `recepcion.buscarExpediente`). Se publica ahora con el nombre
`expedientes.obtenerResumen`, para que Derivación (003) no tenga que cambiar Recepción.

## Cambios en Administración — `src/modules/administracion/index.ts`

Se **agrega** a `catalogo` una lectura **sin caché**, dentro de la transacción del registro:

```ts
export interface ConsultaCatalogo {
  tiposOfrecibles(): Promise<TipoTramiteOfrecible[]>; // ya existe (con caché)
  condicionesVigentesEn(
    tipoTramiteId: string,
    fecha: Date,
  ): Promise<CondicionesTipoTramitePublicas | null>; // ya existe
  /**
   * NUEVO. La condición vigente del tipo SOLO si es ofrecible en este momento (tipo ACTIVO y
   * área destino ACTIVA, FR-025 de 001), con el nombre del tipo. Lee sin caché y bloquea el tipo
   * y el área con FOR SHARE, para que nadie los desactive mientras se registra el expediente.
   * Devuelve null si no es ofrecible.
   */
  condicionOfrecible(
    tipoTramiteId: string,
  ): Promise<(CondicionesTipoTramitePublicas & { nombreTipo: string }) | null>;
}
```

## Cambios en Historial — `src/modules/historial/index.ts`

No cambia la firma de `registrarEvento`. Sus catálogos se amplían (research D11):

- `TipoActor` admite `ADMINISTRADO` (sin `id`; `nombreUsuario` lleva `<tipo de documento> <número>`).
- `TipoEntidad` admite `EXPEDIENTE`, `NOTIFICACION` y `VERIFICACION_CORREO`.
- `AccionEvento` admite las 13 acciones nuevas. No hay `VERIFICACION_CORREO_CONFIRMADA`: la
  confirmación va en el detalle de `EXPEDIENTE_REGISTRADO` (research D6, D11).

Las rutas públicas de Recepción llaman a `registrarEvento` con un actor **explícito**
(`ADMINISTRADO` o `ANONIMO`), nunca con el de la sesión, aunque la cookie del personal llegue a
`/publico/*` (research D12).

## Composición (`src/aplicacion.ts`) y orden de los middlewares

```text
helmet → pino-http → JSON → contexto → /salud → CSRF
  → POST /sesion  (Administración, público)
  → /publico/*    (Recepción, público, con sus límites)          ← NUEVO
  → autenticación → cambio obligatorio de contraseña
  → rutas de Administración · Historial · Recepción (/recepcion/*) ← NUEVO
  → 404 → errores
```

`main.ts` llama a `historial.registrarTareas()`, `notificaciones.registrarTareas()` y
`recepcion.registrarTareas()` después de iniciar pg-boss.
