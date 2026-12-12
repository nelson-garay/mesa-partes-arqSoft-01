# API pública de los módulos: Respuesta, consulta y archivo (005-lite)

**Plan**: [../plan.md](../plan.md) · **Decisiones**: [../research.md](../research.md) (D1)

Qué expone cada `index.ts` y qué puertos declara cada consumidor. Un módulo solo usa a otro por su
`index.ts` desde un adaptador de `infrastructure/` (regla 2 del C4 nivel 3, dependency-cruiser
`modulos-por-index`); el dominio y la aplicación nunca importan a otro módulo (`dominio-puro`,
`aplicacion-solo-dominio`). Donde habría ciclo o acoplamiento entre pares, `aplicacion.ts` inyecta la
implementación (ADR-015).

Las firmas son contratos de diseño, no código final.

## Dependencias entre módulos en esta funcionalidad

```text
                     ┌──────────────────── inyección en aplicacion.ts (sin import) ────────────────────┐
                     │                                                                                  │
respuestas ──[index]─► recepcion · notificaciones · historial                                           │
respuestas ◄·· CompuertaExpediente ·· derivacion.crearCompuertaExpediente(pool) ◄────────────────────────┤
respuestas ◄·· AccesoDeArea ········ derivacion.crearConsultaAcceso(pool) (lo cumple por estructura) ◄─────┤
consulta   ──[index]─► recepcion · administracion · historial                                           │
consulta   ◄·· SeguimientoPublico ··· derivacion.crearSeguimientoPublico(pool) ◄─────────────────────────┤
consulta   ◄·· RespuestasPublicas ··· respuestas.crearRespuestasPublicas(pool) ◄─────────────────────────┤
recepcion  ◄·· DocumentosExternos[] ·· derivacion + respuestas (crear...Documentos(pool)) ◄──────────────┤
derivacion ◄·· RespuestasDelArea ····· respuestas.crearRespuestasDelArea(pool) (solo si ARCHIVO_EXIGE_RESPUESTA) ◄┘
derivacion ──[index]─► recepcion · administracion · historial     (como en 003; sin import hacia respuestas ni consulta)
```

- **Ningún módulo importa a `consulta`**: es una hoja.
- **`derivacion` no importa a `respuestas`** ni a `consulta`; les entrega sus fábricas de solo lectura por
  `aplicacion.ts`.
- El orden de creación en `aplicacion.ts`: `acceso` y las fábricas de solo lectura de Derivación y de
  Respuestas (solo necesitan el pool) → Administración → Notificaciones → Recepción → Derivación →
  Respuestas → Consulta. Ninguna fábrica depende de un módulo creado después.

---

## Módulo Derivación — `src/modules/derivacion/index.ts` _(ampliado)_

```ts
// Nuevos
export { crearCompuertaExpediente } from './infrastructure/postgres-compuerta-expediente.js';
export { crearSeguimientoPublico } from './infrastructure/postgres-seguimiento.js';
export type { CompuertaExpediente, EstadoParaActuar } from './domain/compuerta-expediente.js';
export type { SeguimientoPublico, HechosDeDerivacion, HechosDeArchivo } from './domain/seguimiento.js';
// Cambia
export type { Acceso, ConsultaAcceso } from './domain/acceso.js';       // Acceso gana `archivado`
```

### `crearCompuertaExpediente(pool): CompuertaExpediente`

Toma el **mismo bloqueo por expediente** que usa 003 y lee la situación **dentro de la transacción
abierta** (ADR-011). Por eso debe llamarse **dentro** de una unidad de trabajo; fuera de una, falla.

| Método | Devuelve | Uso |
|---|---|---|
| `adquirir(expedienteId, areaId)` | `Promise<EstadoParaActuar>` = `{ atencionVigente: boolean; pendienteDeRecepcion: boolean; soloConocimiento: boolean; archivado: boolean }` | `respuestas`: decide la competencia y el solo lectura **con el bloqueo ya tomado** (D11). `soloConocimiento` distingue «solo conocimiento» de «sin atención vigente» |
| `consultar(expedienteId, areaId)` | `Promise<EstadoParaActuar>` (mismo tipo) | Solo lectura: **no** toma el bloqueo y no exige unidad de trabajo; para la preparación (`GET .../preparacion`) |

> En la fase 1 `archivado` vale `false`; T091A lo lee de `archivada_en` tras la migración 012.

### `crearSeguimientoPublico(pool): SeguimientoPublico`

Solo lectura. **Selecciona únicamente** las columnas necesarias: nunca `indicaciones`,
`responsable_*` ni documentos de derivación (D6).

| Método | Devuelve |
|---|---|
| `hechosDe(expedienteId)` | `Promise<{ derivaciones: HechosDeDerivacion[]; archivo: HechosDeArchivo \| null }>` |

`HechosDeDerivacion` = `{ areaDestinoId, finalidad, esDevolucion, creadaEn, recibidaEn, vigente }`.
`HechosDeArchivo` = `{ archivadoEn, areaId }`.

### Casos de uso nuevos (los usan las rutas del propio módulo)

- `ArchivarExpedienteUseCase`: bloqueo por expediente → `PoliticaArchivo` → acto + marcas
  (`archivada_en` en las derivaciones, `marcarArchivado` en Recepción por `ConsultaExpedientes`) →
  evento `EXPEDIENTE_ARCHIVADO`, todo en una transacción.
- `ConsultarArchivadosUseCase`: vista de archivados con los nombres del administrado por lote.

### Cambios en `ConsultaAcceso` (ADR-015)

| Método | Cambio |
|---|---|
| `accesoDeArea(...)` | Devuelve `Acceso` con el campo nuevo `archivado`. `datos`, `documentos`, `voucher` y `motivo` **no cambian**: la derivación sigue vigente |
| `tieneDerivacionVigente(...)` | **Sin cambio** (la usa Recepción para Mesa de Partes) |
| `contarPendientesDeAccion(areaId)` | Excluye las derivaciones con `archivada_en` |

### Puerto `RespuestasDelArea` de Derivación (nuevo, lo declara Derivación)

Solo se consulta si `ARCHIVO_EXIGE_RESPUESTA=true` (FR-020, **[PENDIENTE]**). `hayDelArea(expedienteId, areaId): Promise<boolean>`. Lo implementa `crearRespuestasDelArea(pool)` de `respuestas` (exportada en su `index.ts`) y `aplicacion.ts` lo inyecta; Derivación no importa Respuestas.

### Puerto `ConsultaExpedientes` de Derivación (ampliado, lo declara Derivación)

Se suma `marcarArchivado(expedienteId, usuarioId)` y el filtro de lotes. El adaptador
(`recepcion-expedientes.adapter.ts`) llama al método nuevo de Recepción.

---

## Módulo Recepción — `src/modules/recepcion/index.ts` _(ajustes menores)_

| Cambio | Detalle |
|---|---|
| Método `marcarArchivado(expedienteId, usuarioId)` | Fija `archivado_en` y `archivado_por` **una vez**; si ya está fijado, no hace nada y avisa. Lo invoca Derivación por su puerto |
| `ExpedienteParaPortalPublico` + `localizarPorCodigo(codigo)` | Devuelve `{ id, codigo, claveHash, recibidoEn, tipoTramite }` o `null`. **Es el único lugar que expone el hash**; lo consume solo el adaptador de `consulta` |
| `leerDocumentoVerificado(ruta, sha256)` | Ya existe en 003 como `AccesoAArchivos`; `consulta` y `respuestas` lo usan por sus puertos |
| `DocumentosExternos` → fuente **o lista** (`FuentesDocumentosExternos`) | `crearModuloRecepcion` acepta una fuente o una lista (D8; una sola sigue valiendo, `comoListaDeFuentes`); `aplicacion.ts` compone derivación y respuestas |
| `expedientes.datosParaRespuesta(id)` | Devuelve `{ id, codigo, correo \| null, conCosto, sinVoucher }` o `null`. Lo consume solo el adaptador de `respuestas` (el correo no sale de ese adaptador) |
| Lista «por derivar» y marcar revisado | Filtran / niegan `archivado_en` |
| Todo lo demás | **Sin cambio** |

## Módulo Respuestas — `src/modules/respuestas/index.ts` _(nuevo)_

```ts
export { crearModuloRespuestas } from './respuestas.module.js';
export type { DependenciasRespuestas, ModuloRespuestas } from './respuestas.module.js';
export { crearRespuestasPublicas } from './infrastructure/postgres-respuestas-publicas.js';
export { crearDocumentosRespuesta } from './infrastructure/postgres-documentos-respuesta.js';
export { crearRespuestasDelArea } from './infrastructure/postgres-respuestas-del-area.js';
export type { RespuestasPublicas, RespuestaParaAdministrado } from './domain/respuestas-publicas.js';
```

### `crearRespuestasPublicas(pool): RespuestasPublicas` (solo lectura)

| Método | Devuelve |
|---|---|
| `deExpediente(expedienteId)` | `Promise<RespuestaParaAdministrado[]>` = `{ id, areaNombre, registradaEn, texto, documentos: [{ id, nombre, tipoMime, tamanoBytes }] }`. **Sin** `responsable_*`, `corrige_id` interno ni `envio_id` |
| `documentoDeExpediente(expedienteId, documentoId)` | `Promise<{ ruta, sha256, nombre, tipoMime } \| null>`. Una sola condición `id = $1 AND expediente_id = $2`: un documento ajeno o inexistente es `null` (D4) |

### Casos de uso internos de Respuestas

Además de registrar, preparar, listar y subir adjuntos, `respuestas` tiene `DescargarDocumentoRespuestaUseCase`
(`application/descargar-documento-respuesta.use-case.ts`): sirve `GET /respuestas/expedientes/{id}/respuestas/{respuestaId}/documentos/{documentoId}`
comprobando el acceso del área y leyendo el archivo con verificación de huella (ADR-012). No se exporta desde el `index`.

### `crearDocumentosRespuesta(pool): DocumentosExternos`

Lo mismo que `crearConsultaDocumentos` de Derivación: `todosLosDocumentos()` → `{ ruta, sha256 }` de cada
`documento_respuesta`, para la verificación periódica (FR-027).

### `crearModuloRespuestas(deps): ModuloRespuestas`

```ts
interface DependenciasRespuestas {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: ModuloHistorial;
  recepcion: ModuloRecepcion;                  // por su index (adaptadores de infrastructure)
  notificaciones: ModuloNotificaciones;
  compuerta: CompuertaExpediente;              // INYECTADA: crearCompuertaExpediente(pool) de Derivación
  acceso: AccesoDeArea;                        // INYECTADA: puerto PROPIO de Respuestas; aplicacion.ts pasa crearConsultaAcceso(pool) (ADR-015)
  config: ConfigRespuestas;
  requerirRol: RequerirRol;
  subida: Subida;                              // la de 003 (subida de personal)
  reloj: Reloj;
}
interface ModuloRespuestas { rutas: Router }
```

### Puertos que declara `respuestas` (`domain/`)

| Puerto | Métodos | Implementación |
|---|---|---|
| `CompuertaExpediente` | `adquirir(expedienteId, areaId)` y `consultar(expedienteId, areaId)` → `Promise<EstadoParaActuar>` | Derivación, inyectada |
| `AccesoDeArea` | `accesoDeArea(expedienteId, areaId): Promise<{ datos: boolean; documentos: boolean; voucher: boolean; archivado: boolean }>` | `crearConsultaAcceso(pool)` de Derivación, inyectada (cumple el puerto por estructura; `respuestas` no importa el tipo `ConsultaAcceso`) |
| `ConsultaExpedientes` | `obtener(id): { id, codigo, tieneCorreo, conCosto, sinVoucher } \| null` — **solo `tieneCorreo`**, nunca la dirección | Adaptador de Recepción (`datosParaRespuesta`) |
| `ArchivosRespuesta` | `subirTemporal`, `confirmar`, `descartar`, `leerVerificado` (como `ArchivosDerivacion`) | Adaptador de Recepción |
| `Notificador` | `programarAviso(mensaje, { envioId })`, `estadosDe(expedienteId): Map<envioId, estado>` | Adaptador de Notificaciones (el correo del administrado se resuelve solo dentro de este adaptador) |
| `RegistroHistorial` | `registrar(evento)` | Adaptador de Historial |
| `RespuestaRepository` | persistencia propia | PostgreSQL |

## Módulo Consulta — `src/modules/consulta/index.ts` _(nuevo)_

```ts
export { crearModuloConsulta } from './consulta.module.js';
export type { DependenciasConsulta, ModuloConsulta } from './consulta.module.js';
```

No expone fábricas: nadie lo usa. Devuelve `{ rutasPublicas: Router; tareas: { limpiar } }`; `aplicacion.ts`
monta `rutasPublicas` **antes** de la autenticación, junto a `recepcion.rutasPublicas`.

```ts
interface DependenciasConsulta {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: ModuloHistorial;
  recepcion: ModuloRecepcion;                  // localizar por código, lectura verificada
  administracion: ModuloAdministracion;        // nombres de áreas
  seguimiento: SeguimientoPublico;             // INYECTADA: crearSeguimientoPublico(pool) de Derivación
  respuestas: RespuestasPublicas;              // INYECTADA: crearRespuestasPublicas(pool) de Respuestas
  config: ConfigConsulta;                      // límites, argon2 (parámetros), secreto del HMAC
  reloj: Reloj;
  tareas?: PgBoss;                             // limpieza programada
}
```

### Puertos que declara `consulta` (`domain/`)

| Puerto | Métodos | Implementación |
|---|---|---|
| `ExpedientesPublicos` | `localizar(codigo): { id, codigo, claveHash, recibidoEn, tipoTramite } \| null` | Adaptador de Recepción |
| `SeguimientoPublico` | `hechosDe(expedienteId)` | Derivación, inyectada |
| `RespuestasPublicas` | `deExpediente(id)`, `documentoDeExpediente(expedienteId, documentoId)` | Respuestas, inyectada |
| `NombresDeAreas` | `nombres(ids): Map<id, string>` (incluye áreas desactivadas) | Adaptador de Administración |
| `LecturaVerificada` | `leer(ruta, sha256): Buffer` (falla si la huella no coincide) | Adaptador de Recepción |
| `ContadoresDeIntentos` | `reservar(tipo, clave, limite): ResultadoReserva`; `devolver(tipo, clave, reserva)`; `limpiar()`. Cada llamada es una sentencia autónoma con el `pool`, fuera de la unidad de trabajo; el caso de uso reserva primero `ORIGEN` y, si pasa, `CODIGO` | PostgreSQL (ADR-017) |
| `VerificadorClave` | `verificar(hashOSimulado, clave): Promise<boolean>`; `hashSimulado` calculado al arrancar | Argon2id (propio) |
| `RegistroHistorial` | `registrar(evento)` | Adaptador de Historial |

`ResultadoReserva` = `{ permitido: boolean; bloqueadoHasta: Date | null; fijoElBloqueo: boolean; reserva: ... }`.

---

## Reglas de dependency-cruiser para los módulos nuevos (fase 0)

Los módulos `respuestas` y `consulta` heredan las reglas existentes sin excepciones nuevas:

- `dominio-puro`: el dominio de ambos no importa `src/modules/*` ajenos, ni `express`, `pg`, `redis`,
  `pg-boss`, `argon2`, ni `node:fs`. (El verificador Argon2id y el HMAC viven en `infrastructure/`.)
- `aplicacion-solo-dominio`.
- `modulos-por-index`: solo `infrastructure/*.adapter.ts` importa `../../<otro>/index.js`.
- `sin-ciclos`: la inyección evita los ciclos `respuestas ↔ derivacion` y `consulta ↔ derivacion`.
- **Reglas nuevas** (severidad `error`; ningún import directo entre estos módulos, solo puertos inyectados en `aplicacion.ts`):
  - `consulta-sin-respuestas`: `src/modules/consulta/**` no importa de `src/modules/respuestas/**` (usa `RespuestasPublicas`).
  - `consulta-sin-derivacion`: `src/modules/consulta/**` no importa de `src/modules/derivacion/**` (usa `SeguimientoPublico`).
  - `respuestas-sin-derivacion`: `src/modules/respuestas/**` no importa de `src/modules/derivacion/**` (usa `CompuertaExpediente` y `AccesoDeArea`).
  - `derivacion-sin-respuestas-ni-consulta`: `src/modules/derivacion/**` no importa de `src/modules/respuestas/**` ni de `src/modules/consulta/**`.
  - Los imports hacia `recepcion/index.ts` (vía adaptadores) siguen permitidos por `modulos-por-index`.
- Prueba de arquitectura nueva: ningún archivo fuera de `aplicacion.ts` importa **a la vez** dos
  `index.ts` de módulos pares (`derivacion`, `respuestas`, `consulta`) — garantiza que la inyección no se
  convierta en importación.
