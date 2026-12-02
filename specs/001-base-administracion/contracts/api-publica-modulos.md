# Contrato: API pública de los módulos (`index.ts`)

Es lo único que otros módulos y `src/main.ts` pueden importar de Administración e Historial
(patrón Facade; C4 nivel 3, regla 2). dependency-cruiser rechaza cualquier otra importación
entre módulos. Las firmas son TypeScript ilustrativo; los nombres del negocio van en español.

## Tipos compartidos (`src/shared`)

```ts
// src/shared/db/unidad-de-trabajo.ts — ADR-011
export interface UnidadDeTrabajo {
  ejecutar<T>(fn: () => Promise<T>): Promise<T>;           // abre o reutiliza la transacción actual
  despuesDeConfirmar(accion: () => Promise<void>): void;   // p. ej., borrar la caché o anexar el ancla
}

// src/shared/http/sesion.ts — puerto que implementa Administración y usa el middleware
export interface UsuarioEnSesion {
  id: string; nombreUsuario: string; nombreCompleto: string;
  rol: 'OPERADOR_MESA_PARTES' | 'USUARIO_AREA' | 'DIRECCION_GENERAL' | 'ADMINISTRADOR_SISTEMA';
  areaId: string; areaNombre: string;
  debeCambiarContrasena: boolean;
  sesionId: string;                     // la cierra DELETE /sesion; la conserva el cambio de contraseña
}
export interface VerificadorSesion {
  verificar(token: string): Promise<UsuarioEnSesion | null>;   // aplica inactividad, duración máxima y estado
}

// Contexto de la petición (AsyncLocalStorage). Lo fija el middleware `autenticacion`; lo lee
// el HistorialAdapter de cada módulo para armar el actor del evento (rol y área vigentes en ese
// momento, FR-013 y FR-026) sin pasar el usuario por cada caso de uso.
export function usuarioActual(): UsuarioEnSesion | undefined;
export function ipActual(): string | undefined;

// src/shared/http/autorizacion.middleware.ts — fábrica; main.ts le inyecta el registro
export type RegistrarAccesoDenegado = (datos: {
  usuario: UsuarioEnSesion; metodo: string; ruta: string; rolesPermitidos: string[];
}) => Promise<void>;
export function crearRequerirRol(registrar: RegistrarAccesoDenegado):
  (...roles: UsuarioEnSesion['rol'][]) => import('express').RequestHandler;
```

## Módulo Historial — `src/modules/historial/index.ts`

```ts
export interface ActorEvento {
  tipo: 'USUARIO' | 'SISTEMA' | 'ANONIMO';
  id?: string; nombreUsuario?: string; rol?: string; areaId?: string; areaNombre?: string;
}
export interface NuevoEvento {
  actor: ActorEvento;
  accion: string;                         // catálogo de data-model.md
  entidad: { tipo: string; id?: string; etiqueta?: string };
  detalle: Record<string, unknown>;       // sin contraseñas ni hashes
  eventoCorregidoId?: string;
}

export const historial: {
  /** Se inserta en la transacción vigente de la UnidadDeTrabajo; si falla, se revierte todo.
   *  Tras confirmar, anexa `fecha|secuencia|hash` al ancla externa (research D3).
   *  Rechaza `eventoCorregidoId` si el evento corregido no existe (FR-028). */
  registrarEvento(evento: NuevoEvento): Promise<{ id: string; secuencia: bigint }>;
  /** Alertas de integridad sin revisar, ya en la forma del contrato HTTP (openapi.yaml ›
   *  AlertaIntegridad); las usa Administración al iniciar sesión un administrador (T083). */
  alertasPendientes(): Promise<Array<{ id: string; verificacionId: string; creadaEn: string;
    estado: 'ALTERADA' | 'ERROR'; primeraSecuenciaAfectada: number | null; hallazgos: string[] }>>;
  /** POST/GET /historial/verificaciones y POST /historial/alertas/{id}/revision (solo
   *  ADMINISTRADOR_SISTEMA, con el `requerirRol` inyectado). */
  rutas: import('express').Router;
  /** Cierra en ERROR las verificaciones interrumpidas por un reinicio, programa la tarea diaria
   *  (HISTORIAL_VERIFICACION_CRON, America/Lima) y registra el consumidor de pg-boss. */
  registrarTareas(): Promise<void>;
};
export function crearModuloHistorial(deps: {
  pool: pg.Pool; uow: UnidadDeTrabajo; rutaAncla: string; logger: Logger; reloj?: Reloj;
  requerirRol?: RequerirRol;   // sin él, `rutas` queda vacío (p. ej., el comando crear-admin-inicial)
  tareas?: PgBoss;             // pg-boss ya iniciado; sin él no hay verificación a pedido ni tareas
  cronVerificacion?: string; sondeoTareasSegundos?: number;
}): typeof historial;
```

## Módulo Administración — `src/modules/administracion/index.ts`

```ts
export const administracion: {
  /** Implementación de VerificadorSesion para el middleware de src/shared/http. */
  verificadorSesion: VerificadorSesion;

  /** Lo usarán Derivación y otros módulos (puerto ConsultaAreas del diseño de referencia). */
  areas: {
    existeActiva(areaId: string): Promise<boolean>;
    obtener(areaId: string): Promise<{ id: string; nombre: string; activa: boolean } | null>;
  };

  /** Lo usará Recepción (FR-024, FR-025). */
  catalogo: {
    tiposOfrecibles(): Promise<Array<TipoTramiteOfrecible>>;
    condicionesVigentesEn(tipoTramiteId: string, fecha: Date): Promise<CondicionesTipoTramite | null>;
  };
};
export function crearModuloAdministracion(deps: { /* pool, uow, historial, config, requerirRol, cache? (Redis, ADR-006) */ }): Promise<{
  rutasPublicas: import('express').Router;   // POST /sesion: antes de `autenticacion`
  rutas: import('express').Router;           // rutas con sesión: después de `cambioContrasenaObligatorio`
  verificadorSesion: VerificadorSesion;
  crearAdministradorInicial(cmd: CrearAdministradorInicialCommand): Promise<{ usuarioId: string; areaId: string }>;
}>;

export interface CondicionesTipoTramite {
  id: string; tipoTramiteId: string; numeroVersion: number;
  requisitos: string[]; costo: string; plazoDiasHabiles: number;
  areaDestinoId: string; vigenteDesde: Date; vigenteHasta: Date | null;
}
export interface TipoTramiteOfrecible { id: string; nombre: string; condiciones: CondicionesTipoTramite }
```

## Middlewares transversales — `src/shared/http/`

| Middleware | Responsabilidad |
|---|---|
| `autenticacion` | Lee la cookie `__Host-sesion`, llama a `VerificadorSesion.verificar`, coloca `req.usuario` y lo guarda en el contexto de la petición (`usuarioActual()`); responde `401` si no hay una sesión válida |
| `cambioContrasenaObligatorio` | Si `req.usuario.debeCambiarContrasena`, solo deja pasar `GET/DELETE /sesion` y `PUT /sesion/contrasena` (FR-032) |
| `requerirRol(...roles)` | Responde `403` y registra `ACCESO_DENEGADO` en el historial cuando el rol no está permitido (FR-014, FR-015). Lo crea `crearRequerirRol(registrar)` en `main.ts`, que le inyecta una función apoyada en `historial.registrarEvento`; los módulos lo reciben en sus dependencias. No importa módulos |
| `proteccionCsrf` | Exige `X-Requested-With` y un `Origin` válido en `POST/PUT/PATCH/DELETE`. Se registra **una sola vez y de forma global** sobre `/api/v1` en `main.ts`, antes de las rutas de los módulos |
| `validar(esquema)` | Valida con zod y responde `400` con problem+json |
| `manejadorErrores` | Traduce los errores del dominio (`ReglaNegocioError` → 409, `NoEncontradoError` → 404, `ConflictoVersionError` → 412, `ContrasenaRechazadaError` → 422) a problem+json |

`src/shared` **no** importa nada de `src/modules`. `src/main.ts` conecta
`administracion.verificadorSesion` y el registro de historial con los middlewares.

La composición vive en `src/aplicacion.ts` (`construirAplicacion`), que usan `main.ts` y las
pruebas. `requerirRol` registra `ACCESO_DENEGADO` con el Historial, y el Historial lo usa en sus
rutas: la composición lo resuelve con una referencia diferida. `main.ts` inicia pg-boss, se lo pasa
a `construirAplicacion` y luego llama a `historial.registrarTareas()`.

Orden en `main.ts`: `helmet` → `pino-http` → JSON → `proteccionCsrf` → rutas públicas
(`POST /sesion`, `/salud`) → `autenticacion` → `cambioContrasenaObligatorio` → rutas de los
módulos → `manejadorErrores`. Express se configura con `trust proxy` = 1 (Caddy).
