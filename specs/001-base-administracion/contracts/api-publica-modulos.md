# Contrato: API pública de los módulos (`index.ts`)

Es lo único que otros módulos y `src/main.ts` pueden importar de Administración e Historial
(patrón Facade; C4 nivel 3, regla 2). dependency-cruiser rechaza cualquier otra importación
entre módulos. Las firmas son TypeScript ilustrativo; los nombres del negocio van en español.

## Tipos compartidos (`src/shared`)

```ts
// src/shared/db/unidad-de-trabajo.ts — ADR-011
export interface UnidadDeTrabajo {
  ejecutar<T>(fn: () => Promise<T>): Promise<T>;           // abre o reutiliza la transacción actual
  despuesDeConfirmar(accion: () => Promise<void>): void;   // p. ej., borrar la caché
}

// src/shared/http/sesion.ts — puerto que implementa Administración y usa el middleware
export interface UsuarioEnSesion {
  id: string; nombreUsuario: string; nombreCompleto: string;
  rol: 'OPERADOR_MESA_PARTES' | 'USUARIO_AREA' | 'DIRECCION_GENERAL' | 'ADMINISTRADOR_SISTEMA';
  areaId: string; areaNombre: string;
  debeCambiarContrasena: boolean;
}
export interface VerificadorSesion {
  verificar(token: string): Promise<UsuarioEnSesion | null>;   // aplica inactividad, duración máxima y estado
}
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
  /** Se inserta en la transacción vigente de la UnidadDeTrabajo; si falla, se revierte todo. */
  registrarEvento(evento: NuevoEvento): Promise<{ id: string; secuencia: bigint }>;
  /** Alertas de integridad sin revisar; las usa Administración al iniciar sesión un administrador. */
  alertasPendientes(): Promise<Array<{ id: string; verificacionId: string; creadaEn: Date; primeraSecuenciaAfectada: bigint | null }>>;
};
export function crearModuloHistorial(deps: { /* pool, uow, pg-boss, ruta del ancla */ }): {
  rutas: import('express').Router;
  registrarTareas(): Promise<void>;       // tarea programada diaria + consumidor a pedido
};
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
export function crearModuloAdministracion(deps: { /* pool, uow, redis, historial adapter, config */ }): {
  rutas: import('express').Router;
};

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
| `autenticacion` | Lee la cookie `__Host-sesion`, llama a `VerificadorSesion.verificar` y coloca `req.usuario`; responde `401` si no hay una sesión válida |
| `cambioContrasenaObligatorio` | Si `req.usuario.debeCambiarContrasena`, solo deja pasar `GET/DELETE /sesion` y `PUT /sesion/contrasena` (FR-032) |
| `requerirRol(...roles)` | Responde `403` y registra `ACCESO_DENEGADO` en el historial cuando el rol no está permitido (FR-014, FR-015). Recibe el registro de historial por inyección; no importa módulos |
| `proteccionCsrf` | Exige `X-Requested-With` y un `Origin` válido en `POST/PUT/PATCH/DELETE` |
| `validar(esquema)` | Valida con zod y responde `400` con problem+json |
| `manejadorErrores` | Traduce los errores del dominio (`ReglaNegocioError` → 409, `NoEncontradoError` → 404, `ConflictoVersionError` → 412, `ContrasenaRechazadaError` → 422) a problem+json |

`src/shared` **no** importa nada de `src/modules`. `src/main.ts` conecta
`administracion.verificadorSesion` y el registro de historial con los middlewares.
