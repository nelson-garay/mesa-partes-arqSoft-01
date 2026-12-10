# API pública de los módulos: Derivación interna de expedientes

**Plan**: [../plan.md](../plan.md) · **Decisiones**: [../research.md](../research.md)

Qué expone cada `index.ts` en esta funcionalidad. Un módulo solo puede usar a otro por su
`index.ts` (regla 2 del C4 nivel 3, dependency-cruiser `modulos-por-index`).

## Dependencias entre módulos en esta funcionalidad

```text
                  ┌──────────────── ConsultaAcceso (puerto de Recepción, ADR-015) ─────────────┐
                  │                                                                           ▼
Derivación ──► Recepción (expedientes.*, documentos.*, archivos.*)               Recepción (AccesoDocumentos)
     │──► Administración (areas.*, usuarios.activosPorArea)
     └──► Historial (registrarEvento)
```

- **Derivación → Recepción, Administración e Historial**: importa sus `index.ts`.
- **Recepción → Derivación**: **no hay import**. Recepción declara el puerto `AccesoDocumentos`
  en su dominio, y `aplicacion.ts` le inyecta la `ConsultaAcceso` que crea
  `crearConsultaAcceso(pool)`, del `index.ts` de Derivación. dependency-cruiser `sin-ciclos`
  sigue en verde.
- **Recepción → Derivación, verificación de documentos (FR-033)**: tampoco hay import. Recepción
  declara el puerto `DocumentosExternos` y `aplicacion.ts` le inyecta `crearConsultaDocumentos(pool)`,
  también del `index.ts` de Derivación.

---

## Módulo Derivación — `src/modules/derivacion/index.ts` _(nuevo)_

```ts
export { crearModuloDerivacion } from './derivacion.module.js';
export type { DependenciasDerivacion, ModuloDerivacion } from './derivacion.module.js';
export { crearConsultaAcceso } from './infrastructure/postgres-consulta-acceso.js';
export { crearConsultaDocumentos } from './infrastructure/postgres-consulta-documentos.js';
export type { ConsultaAcceso, Acceso } from './domain/acceso.js';
```

### `crearConsultaAcceso(pool): ConsultaAcceso`

Solo lectura y sin dependencias de otros módulos, así que puede crearse **antes** que Recepción
(research D5).

| Método | Devuelve | Uso |
|---|---|---|
| `tieneDerivacionVigente(expedienteId, areaId)` | `Promise<boolean>` | Recepción: descarga de Mesa de Partes con una devolución vigente (research D6) |
| `accesoDeArea(expedienteId, areaId)` | `Promise<Acceso>` = `{ datos: boolean; documentos: boolean; voucher: boolean; motivo: 'DERIVACION_VIGENTE' \| 'SIN_DERIVACION_VIGENTE' }`. `voucher` solo es verdadero con una derivación vigente de ATENCION (research D5) | Rutas de Derivación. Las usarán la 004 y la 005 |
| `contarPendientesDeAccion(areaId)` | `Promise<number>`: derivaciones que requieren acción (PENDIENTE_RECEPCION de cualquier finalidad, o RECIBIDA de ATENCION) con esa área como destino. Una de conocimiento ya RECIBIDA no cuenta, aunque siga vigente para el acceso (research D16, **[PENDIENTE]** de validación) | Administración, por su puerto `DerivacionesPendientesDeArea` (research D16) |

Se ejecuta en la transacción abierta si la hay (UoW, ADR-011) y si no, con el pool.

### `crearConsultaDocumentos(pool): ConsultaDocumentos` _(FR-033)_

Solo lectura y sin dependencias de otros módulos, así que también se crea **antes** que Recepción.

| Método | Devuelve | Uso |
|---|---|---|
| `todosLosDocumentos()` | `Promise<Array<{ ruta: string; sha256: Buffer }>>`: cada fila de `derivacion.documento_derivacion`, sin el nombre original ni datos del administrado | Recepción, por su puerto `DocumentosExternos`: `VerificarDocumentosUseCase` comprueba su huella y no los informa como huérfanos |

### `crearModuloDerivacion(deps): ModuloDerivacion`

```ts
interface DependenciasDerivacion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'documentos' | 'archivos'>;
  areas: Pick<ConsultaAreas, 'obtener' | 'listarActivas' | 'bloquearActivas'>;
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario' | 'activosPorArea'>;
  politica: ConfigDerivacion;        // research D8
  requerirRol?: RequerirRol;
  subida: RequestHandler;            // multer de Recepción, para POST /derivacion/adjuntos
  reloj?: Reloj;
}

interface ModuloDerivacion {
  rutas: Router;                     // /derivacion/*, después de la autenticación
}
```

En esta funcionalidad ningún otro módulo usa casos de uso de Derivación. La 004 y la 005 usarán
`crearConsultaAcceso`.

**Estado final (2026-12-09)**: la interfaz de arriba es la real de `derivacion.module.ts`. El diseño
previsto tenía además `acceso`, `logger` y `existeActiva` en `areas`, pero **no se agregaron**:
Derivación no recibe la `ConsultaAcceso`: aplica la misma regla pura (`calcularAcceso`, en
`domain/acceso.ts`) a las derivaciones vigentes que lee su propio repositorio (`acceso-area.ts`), y
`aplicacion.ts` crea `crearConsultaAcceso(pool)` para entregarla a Recepción y a Administración por
sus puertos. Tampoco tiene un `logger` propio (los errores pasan por el manejador global) ni necesitó
`existeActiva`. `recepcion` pide `expedientes`, `documentos` y `archivos`.

---

## Cambios en Recepción — `src/modules/recepcion/index.ts`

`crearModuloRecepcion` recibe **dos dependencias nuevas** (la segunda es obligatoria):

```ts
interface DependenciasRecepcion {
  // … las de la 002 …
  /** Regla de FR-026 de 003 para la descarga de Mesa de Partes. Sin ella, todo se permite (pruebas de la 002). */
  accesoDocumentos?: AccesoDocumentos;   // puerto de domain/acceso-documentos.port.ts
  /** Documentos de otros módulos que la verificación periódica comprueba con los de Recepción (FR-033). Obligatoria. */
  documentosExternos: DocumentosExternos; // puerto de domain/documentos-externos.port.ts
}
```

Y devuelve, además de lo de la 002:

| Miembro | Firma | Para qué | Transacción |
|---|---|---|---|
| `expedientes.obtenerResumen(codigo)` | Ya existía. **Se amplía** `ResumenExpediente` con `revisadoEn`, `derivadoEn` y `canal` | Validar y sugerir el área | — |
| `expedientes.obtenerResumenPorId(id)` | `Promise<ResumenExpediente \| null>` | Las rutas de Derivación usan el id | — |
| `expedientes.resumenesPorIds(ids)` | `Promise<Map<string, { administrado: string; tipoTramite: string \| null; claseDocumento: string \| null }>>` | Nombres de la bandeja por lote (research D7). Máximo 50 ids | — |
| `expedientes.detalleParaPersonal(id, { origen: 'DERIVACION', derivacionIds })` | `Promise<ExpedienteParaPersonal \| null>`: `ExpedienteCompleto` **sin** `claveConsultaHash` | Detalle para el área con derivación vigente. Registra `EXPEDIENTE_CONSULTADO` con `origen` y las derivaciones que dan el acceso | Usa la del que llama |
| `expedientes.marcarRevisadoSiFalta(id, usuarioId)` | `Promise<boolean>` (true si lo marcó) | FR-032 (research D14) | Debe llamarse dentro de una UoW |
| `expedientes.marcarDerivado(id, usuarioId, en)` | `Promise<void>`. `UPDATE … WHERE derivado_en IS NULL`; si no afecta filas, lanza `ExpedienteYaDerivadoError` (409) | FR-012, research D1 y D2 | Debe llamarse dentro de una UoW |
| `documentos.obtener(expedienteId, documentoId)` | `Promise<{ id; clase } \| null>`: null si el documento no es de ese expediente. No lee el archivo ni registra eventos | Antes de descargar, Derivación necesita saber si el documento es de clase `VOUCHER`. Un área que solo lo tiene para conocimiento recibe 403 `VOUCHER_SOLO_ATENCION` sin que se lea el archivo (FR-013, research D5). *Agregado al implementar la historia 2 (2026-12-08)* | — |
| `documentos.descargarYaAutorizado({ expedienteId, documentoId, origen, derivacionIds })` | `Promise<{ contenido, nombre, tipoMime, sha256 }>` | Descarga desde un área. Verifica la huella y registra `DOCUMENTO_DESCARGADO` con `origen` y `derivacionIds` (o `DOCUMENTO_ALTERADO`). **No** decide el acceso ni aplica la regla de Mesa de Partes: quien llama ya lo decidió (ADR-015). Solo para otro módulo; ninguna ruta de Recepción lo usa. *Antes `documentos.descargar`; renombrado al corregir un defecto de la historia 2 (2026-12-08)* | Propia, como en la 002 |
| `archivos.subirTemporal(archivo, usuarioId)` | `Promise<AdjuntoTemporal>` | Documento de derivación (research D9). Mismo `SubirAdjuntoUseCase` de la 002 | — |
| `archivos.confirmar(temporalId, usuarioId)` | `Promise<{ ruta, sha256, nombreOriginal, tipoMime, tamanoBytes }>`: `link` del temporal al definitivo (ADR-012) y marca el temporal como usado | Documento de derivación | Debe llamarse dentro de una UoW |
| `archivos.descartar(ruta)` | `Promise<void>`: borra el enlace definitivo recién creado si la derivación no se confirma. El temporal sigue en su sitio | Documento de derivación | — |
| `archivos.leerVerificado(ruta, sha256)` | `Promise<Buffer>`. Lanza `DocumentoAlteradoError` | Descarga del documento de derivación | — |

**Comportamiento que cambia en las rutas de la 002** (detalle en el plan, "Impacto en la
funcionalidad 002"):

- `ConsultarBandejaUseCase`: filtro `derivacion` y `canal: TODOS`.
- `ConsultarExpedienteUseCase`: agrega `derivado`, `derivadoEn` y `documentosDisponibles`. Este
  último sale de `derivadoEn === null || accesoDocumentos.tieneDerivacionVigente(id, areaUsuario)`.
- `VerificarDocumentosUseCase` (FR-033): suma a los documentos de Recepción los de
  `documentosExternos`; comprueba la huella de todos y un archivo con fila de derivación ya no es
  huérfano. Sigue sin borrar nada.
- `DescargarDocumentoUseCase`: antes de leer el archivo, aplica la misma regla. Si no se cumple,
  registra `ACCESO_DENEGADO` con `motivo: DOCUMENTOS_NO_DISPONIBLES` en su propia transacción y
  lanza `DocumentosNoDisponiblesError` (403).

## Cambios en Administración — `src/modules/administracion/index.ts`

| Miembro | Firma | Para qué |
|---|---|---|
| `ConsultaAreas.listarActivas()` | `Promise<Array<{ id; nombre }>>`, ordenada por nombre. Puede usar la caché de áreas (ADR-006) | Áreas destino (FR-002, FR-007) |
| `ConsultaUsuarios.activosPorArea(areaIds?)` | `Promise<Map<string, number>>`: cantidad de usuarios activos por área con un rol que recibe (`OPERADOR_MESA_PARTES`, `USUARIO_AREA`, `DIRECCION_GENERAL`) | Aviso "área sin personal activo" (caso límite). Solo cantidades, sin nombres (minimización, como FR-020 de 001) |

| `ConsultaAreas.bloquearActivas(areaIds)` | `Promise<Array<{ id; nombre; activa }>>`. Lee las áreas con `FOR SHARE` dentro de la transacción abierta | Derivar y devolver no compiten con la desactivación (research D16) |

**Regla de 001 que se amplía (confirmada el 2026-12-08, ADR-015 aprobada)**: al desactivar un
área, `CambiarEstadoAreaUseCase`, con el área ya bloqueada `FOR UPDATE`, cuenta además sus
derivaciones que requieren acción por el puerto `DerivacionesPendientesDeArea.contar(areaId)`. Si tiene alguna,
responde 409 `AREA_EN_USO` con `derivacionesPendientes` y no la desactiva, como FR-020 de 001.
Administración no importa Derivación: `aplicacion.ts` conecta el puerto con
`ConsultaAcceso.contarPendientesDeAccion`. Los scripts `crear-admin-inicial` y `sembrar-perf`, que
también construyen Administración, reciben la consulta real (`crearConsultaAcceso(pool)`).

## Cambios en Historial — `src/modules/historial/index.ts`

Sin cambios de firma. El catálogo `ACCIONES` de `domain/evento.ts` agrega
`EXPEDIENTE_DERIVADO`, `DERIVACION_RECIBIDA`, `DERIVACION_DEVUELTA` y
`DOCUMENTO_DERIVACION_INCORPORADO` (research D12). No hay migración: la columna `accion` es texto,
sin `CHECK` de valores.

## Composición (`src/aplicacion.ts`) y orden de los middlewares

```ts
const acceso = crearConsultaAcceso(pool);                      // ADR-015: solo necesita el pool
const historial = crearModuloHistorial(…);
const administracion = crearModuloAdministracion({ …, derivacionesPendientes: { contar: (areaId) => acceso.contarPendientesDeAccion(areaId) } });
const recepcion = await crearModuloRecepcion({ …, accesoDocumentos: acceso });
const derivacion = crearModuloDerivacion({
  pool, uow, historial, acceso,
  recepcion, areas: administracion.areas, usuarios: administracion.usuarios,
  politica: config.derivacion, requerirRol, subida: recepcion.subidaPersonal, logger,
});

app.use('/api/v1', recepcion.rutasPublicas);                    // sin sesión (002)
app.use('/api/v1', autenticacion, cambioContrasenaObligatorio);
app.use('/api/v1', administracion.rutas, historial.rutas, recepcion.rutas, derivacion.rutas);
```

`recepcion.subidaPersonal` es el middleware `multer` que la 002 ya arma con `crearSubida`. Se
expone para no duplicar su configuración.
