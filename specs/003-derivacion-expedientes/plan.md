# Plan de implementación: Derivación interna de expedientes

**Rama**: `003-derivacion-expedientes` | **Fecha**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Entrada**: la especificación de `specs/003-derivacion-expedientes/spec.md`, con las 7
clarificaciones del 2026-12-08; la constitución v1.1.0; la documentación de `docs/`, y lo
construido en [001](../001-base-administracion/plan.md) y [002](../002-recepcion-expedientes/plan.md).

## Resumen

Tercera funcionalidad. Crea el módulo **Derivación** (`src/modules/derivacion/`), que ya figura en
el C4 nivel 3 y es el módulo de referencia del diseño interno. Cubre:

- la derivación de ingreso por Mesa de Partes, con el área sugerida por el tipo de trámite (que se
  puede cambiar) y la revisión del ingreso virtual en la misma operación;
- la derivación entre áreas, incluida Dirección, con el cierre DERIVADA de la derivación anterior
  cuando se pasa para atención;
- la finalidad, **atención** o **conocimiento**, y la derivación múltiple de documentos de
  comunicación (**la derivación múltiple, historia 5, queda DIFERIDA desde 2026-12-09**: es P3,
  recortable y el flujo principal no depende de ella; el texto del plan se conserva para
  retomarla);
- la bandeja por área con la confirmación de recepción, y la vista de enviados;
- la devolución con motivo obligatorio, cerrando la original y creando la inversa en una sola
  transacción;
- el acceso a los datos y documentos solo mientras el área tiene una derivación vigente, y la
  restricción equivalente para Mesa de Partes.

Usa por su `index.ts` los módulos Recepción, Administración e Historial. **Cambia una regla de la
002**: Mesa de Partes ya no descarga documentos de expedientes derivados (sección "Impacto en la
funcionalidad 002").

**Enfoque técnico** (detalle en [research.md](research.md)):

- **Datos propios** (D1): esquema `derivacion` con `operacion`, `derivacion` y
  `documento_derivacion`. Ninguna lectura de tablas ajenas. La marca "derivado" vive en
  `recepcion.expediente.derivado_en`, que se fija una sola vez.
- **Concurrencia** (D2): bloqueo por expediente (`pg_advisory_xact_lock`), `UPDATE` condicional
  sobre el estado, índices únicos e `Idempotency-Key`.
- **Atomicidad** (D3): devolver, derivar cerrando la anterior y derivar revisando son un solo caso
  de uso en la unidad de trabajo (ADR-011).
- **Inmutabilidad** (D4): `UPDATE` solo en las columnas de estado y un disparador con las
  transiciones válidas.
- **Acceso por expediente** (D5, **ADR-015**): Derivación es la única fuente de la regla;
  Recepción la consulta por un puerto inyectado, sin ciclo de dependencias.
- **Mesa de Partes** (D6): datos y recorrido siempre; descarga solo si el expediente no está
  derivado o si hay una devolución vigente para su área.
- **Bandejas** (D7): índices por área de destino y de origen; nombres del administrado por lote
  desde Recepción, nunca copiados.
- **Reglas configurables** (D8): variables de entorno validadas con `zod`. FR-030 solo admite
  `false` mientras el instituto no defina qué es un expediente completo.

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x sobre Node.js 26 LTS (backend); TypeScript 5.x + React 19 +
Vite (frontend). Sin cambios (ADR-008).

**Dependencias principales**: las de 001 y 002. **Ninguna nueva**.

**Almacenamiento**:

- PostgreSQL 18:
  - esquema nuevo `derivacion` (migración `009_derivacion.sql`);
  - columnas `derivado_en` y `derivado_por` en `recepcion.expediente`, con el disparador ajustado
    (migración `008_recepcion-derivado.sql`).
- Volumen `archivos`: el documento de derivación va a `documentos/` por medio de Recepción
  (ADR-012, research D9).
- Redis 8: sin cambios. Las áreas activas pueden salir de la caché de Administración (ADR-006).

**Pruebas**: Jest (unitarias, integración con Testcontainers y contrato con Ajv), Jest + Testing
Library (componentes), Playwright y k6, como en la 002.

**Plataforma objetivo**: la misma; sin contenedores nuevos (ADR-007, RC02).

**Tipo de proyecto**: aplicación web (SPA + API REST `/api/v1`, ADR-009).

**Objetivos de rendimiento**:

- SC-008: con 30 usuarios a la vez en bandeja, derivación, recepción y devolución, el 95 % de las
  respuestas en 2 s o menos, sin errores.
- SC-001: derivar con el área sugerida en 30 s o menos (medición manual).

**Restricciones**:

- Hora del servidor en America/Lima.
- Ningún dato de una derivación es modificable; solo cambia su estado.
- Mesa de Partes no rechaza ni devuelve (Principio V).
- Interfaz y mensajes en español.
- Sesión por cookie con CSRF (ADR-010).

**Escala/alcance**:

- AC06: 180 000 expedientes en varios años. Se suponen de 1 a 4 derivaciones por expediente
  (≈ 700 000 filas), con índices por área (D7).
- **12 rutas REST nuevas** y **3 rutas de la 002 modificadas** ([contracts/openapi.yaml](contracts/openapi.yaml)).
- **Pantallas**:
  - nuevas: bandeja del área, enviados, detalle de la derivación o del expediente para el área,
    y los diálogos "Derivar" y "Devolver";
  - modificadas: bandeja y detalle de Recepción.

## Verificación constitucional

*PUERTA: debe pasar antes de la Fase 0 y volver a verificarse después de la Fase 1.*

| Principio / sección | Cómo lo cumple el plan | Antes de la Fase 0 | Después de la Fase 1 |
|---|---|---|---|
| I. Trazabilidad total | Cada derivación (una por destino), recepción, devolución, documento incorporado, consulta, descarga y denegación genera su evento en la misma transacción (ADR-011, research D3 y D12). La revisión automática deja `INGRESO_REVISADO` (FR-032). Si el evento falla, nada se aplica | ✅ | ✅ |
| II. Identidad del expediente | Derivar no altera el expediente: solo se fija una vez `derivado_en` (D1). El documento de derivación se guarda con `link`, 0440 y SHA-256, sin sobrescribir (ADR-012, D9) | ✅ | ✅ |
| III. Especificación primero | Todo sale de la spec clarificada. Los nombres de estados, los plazos, los docentes, las 5 reglas configurables y la lista de áreas quedan **[PENDIENTE]**. FR-030 con `true` no se implementa porque no hay una regla definida (D8). RN-03, RN-04, no desactivar un área con derivaciones que requieren acción (alcance **[PENDIENTE]** de validación), no devolver a un área desactivada y la lista de documentos visible para Mesa de Partes están **confirmadas** por el responsable (2026-12-08, sección "Decisiones confirmadas"); el aviso de área sin personal sigue como propuesta | ✅ | ✅ |
| IV. Protección de datos y seguridad | Acceso por expediente y por área, calculado en cada petición (ADR-015, D5). Las derivaciones cerradas y los enviados no muestran datos del administrado (FR-026, FR-031). No se copian datos personales en `derivacion` (D7). Consultas, descargas y denegaciones auditadas. Mesa de Partes pierde la descarga de lo ya derivado (D6). Rutas con rol, CSRF y HTTPS | ✅ | ✅ |
| V. Legalidad del procedimiento | Devolver es un acto interno entre áreas y no toca el ingreso. Mesa de Partes no puede devolver; solo vuelve a derivar (D10). Fechas y horas del servidor, no editables | ✅ | ✅ |
| VI. Simplicidad operable | Sin contenedores ni dependencias nuevas. Las reglas se cambian con variables de entorno que TI ya conoce (D8). El bloqueo por expediente evita reintentos (D2) | ✅ | ✅ |
| VII. Calidad verificable | Pruebas unitarias, de integración (concurrencia real con dos conexiones, disparadores y transacciones), de contrato, de componentes, E2E de las 5 historias y k6 contra SC-008. Se ajustan y amplían las pruebas de la 002 afectadas (sección de impacto) | ✅ | ✅ |
| VIII. Arquitectura documentada y viva | ADR-015 **aprobada** (2026-12-08), con el alcance ampliado a Administración. Se actualizan el diseño de Derivación, el C4 nivel 3 y 4, y los componentes (sección siguiente) | ✅ | ✅ |
| Documentación de referencia | Respeta ADR-001 a ADR-014 y el diseño interno de módulos. La ruta `/expedientes/{codigo}/derivaciones` del diseño original pasa a `/derivacion/...` con id, y queda registrado en `docs/` (D10) | ✅ | ✅ |

**Resultado**: la puerta pasa sin violaciones. La tabla de seguimiento de complejidad queda
vacía.

## Actualización de `docs/` en este plan

Este plan **ya aplicó** estos cambios a `docs/` (Principio VIII):

| Documento | Cambio | Motivo |
|---|---|---|
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Se **agrega ADR-015**: autorización por expediente según la derivación vigente, con Derivación como fuente única y un puerto inyectado en Recepción. No se modifican ADR-001 a ADR-014 | research D5: decisión transversal que usarán la 004 y la 005 |
| `docs/03-diseño-de-software/diseño-interno-de-modulos.md` | Estructura de carpetas con los casos de uso nuevos; reglas RN-01 a RN-12, con finalidad, devolución, DERIVADA, múltiple, enviados y acceso; RN-03 y RN-04 (confirmadas; RN-04 pospuesta a la 005, la actualiza T001b); estados; flujo de derivar con bloqueo, revisión y cierre; flujo de devolver; ruta `/derivacion/...`; fragmentos de código con finalidad y devolución | Pedido explícito; el diseño solo tenía PENDIENTE_RECEPCION y RECIBIDA |
| `docs/04-modelo-c4/Nivel4-DiagramadeCodigo.md` | `EstadoDerivacion` con los 4 estados; ruta; nota sobre la devolución | Coherencia con el diseño |
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | Fila de Derivación (enviados, devolución, acceso); relación Recepción → Derivación por un puerto inyectado (ADR-015); Derivación → Recepción también para documentos y archivos | Relaciones nuevas |
| `docs/02-arquitectura-software/componentes-arquitectonicos.md` | La fila de Derivación agrega devolver, la bandeja, los enviados y la regla de acceso | Igual que el C4 nivel 3 |
| `img/clases-modulo-derivacion.drawio.svg`, `img/secuencia-derivar-expediente.drawio.svg`, `img/componentes-arquitectonicos.drawio.svg` | Se **regeneran fuera de este flujo**, en una tarea de `tasks.md`, con lo que dice el texto: estados, `PoliticaDerivacion`, `ConsultaAcceso`, bloqueo y revisión en la secuencia, y la flecha Recepción → Derivación (puerto) | El diagrama debe coincidir con el texto que lo incrusta |

## Decisiones confirmadas (2026-12-08)

El responsable confirmó las cinco propuestas del plan. Dejan de ser propuestas y pasan a
`tasks.md` como reglas:

| Decisión | Efecto en el diseño | Detalle |
|---|---|---|
| **RN-03**: no se deriva al área de origen | `CHECK (area_destino_id <> area_origen_id)` y validación en `PoliticaDerivacion` (409) | data-model, research D16 |
| **RN-04**: no se deriva un expediente archivado | **Pospuesta a la 005**, donde nace el archivo. En la 003 ningún expediente está archivado: no se implementa ni se prueba, y no se agrega ningún campo reservado | research D16, FR-007 |
| **No se desactiva un área con derivaciones que requieren acción** (PENDIENTE_RECEPCION, o RECIBIDA de ATENCION; una de conocimiento ya recibida no bloquea, pero sigue dando acceso; **[PENDIENTE]** de validación con el instituto) | Cambia la 001: `CambiarEstadoAreaUseCase` cuenta además esas derivaciones del área por un puerto de Administración que `aplicacion.ts` conecta con Derivación (ampliación de ADR-015, sin ADR nueva). Derivar lee las áreas destino con `FOR SHARE` para no competir con la desactivación | research D16; sección "Impacto en la funcionalidad 001" |
| **No se devuelve a un área desactivada** | 409 `AREA_INACTIVA`. Puede pasar porque el área de origen cierra su derivación como DERIVADA y ya no tiene vigentes; quien debía devolver deriva entonces a otra área | research D16 |
| **La lista de documentos sigue visible para Mesa de Partes, sin descarga** | Se cierra el **[PENDIENTE de confirmar]** de research D6. El cargo reimpreso de la 002 no cambia | research D6 |

El aviso de "área sin personal activo" **sigue como propuesta**: no estaba entre las confirmadas.

**Voucher (decidido el 2026-12-08, research D5)**: el voucher y la constancia "recibido sin
voucher" solo se muestran y se descargan con una derivación vigente de **ATENCION**; con solo
conocimiento, 403 `VOUCHER_SOLO_ATENCION` y `ACCESO_DENEGADO`.

La spec (aprobada el 2026-12-08), el modelo de datos, los contratos, este plan y el research ya
están al día. Quedan las tareas T001a a T001c de `tasks.md`: el escenario 23 de `quickstart.md`,
`diseño-interno-de-modulos.md` y el C4 nivel 3. La fila de ADR-015 en
`07-decisiones-arquitectonicas.md` ya dice "aprobada".

## Impacto en la funcionalidad 002

FR-026 y FR-012 de la 003 cambian el comportamiento de la 002. **No se modifica la 002 en este
plan**: cada cambio queda listado aquí y pasará a `tasks.md` con su prueba.

### Documentos de la 002 que se actualizan (en las tareas)

| Documento | Cambio |
|---|---|
| `specs/002-recepcion-expedientes/spec.md` | Nota posterior con fecha en FR-020 y FR-026: tras derivarse, Mesa de Partes no descarga documentos salvo con una devolución vigente (FR-026 de 003). La bandeja admite el filtro "por derivar" (FR-012 de 003) |
| `specs/002-recepcion-expedientes/contracts/openapi.yaml` y `backend/openapi/openapi.yaml` | Se fusionan los cambios de las 3 rutas ([contracts/openapi.yaml](contracts/openapi.yaml), sección final) |
| `specs/002-recepcion-expedientes/data-model.md` | Columnas `derivado_en` y `derivado_por`, el disparador y el índice (con referencia a la 003) |
| `specs/002-recepcion-expedientes/quickstart.md` | Nota en los escenarios 14 y 15: valen para expedientes no derivados; para los derivados, ver el escenario 22 de la 003 |

### Rutas de la 002 que cambian

| Ruta | Cambio | ¿Rompe a los clientes de la 002? |
|---|---|---|
| `GET /recepcion/expedientes` | Parámetro `derivacion` (`PENDIENTE`, `DERIVADO` o `TODOS`, por defecto `TODOS`); `canal` admite `TODOS`; cada elemento trae `derivado` | No: los valores por defecto mantienen la respuesta |
| `GET /recepcion/expedientes/{id}` | Campos nuevos `derivado`, `derivadoEn` y `documentosDisponibles` | No: solo agrega campos |
| `GET /recepcion/expedientes/{id}/documentos/{documentoId}` | Nueva respuesta **403 `DOCUMENTOS_NO_DISPONIBLES`** + `ACCESO_DENEGADO` cuando el expediente está derivado y no hay una devolución vigente para el área del operador | **Sí**, a propósito: es la restricción de FR-026 |

Sin cambios: `POST /recepcion/adjuntos`, `POST /recepcion/expedientes`,
`POST …/revision`, `POST …/reenvio` y `GET`/`POST …/cargo`. La reimpresión del cargo sigue
mostrando la lista de documentos (research D6).

### Casos de uso y código de la 002 que cambian

| Archivo | Cambio |
|---|---|
| `recepcion/domain/acceso-documentos.port.ts` | **Nuevo** puerto: `tieneDerivacionVigente(expedienteId, areaId)` |
| `recepcion/domain/expediente.repository.ts` | `ResumenExpediente` agrega `revisadoEn` y `derivadoEn`. `FiltrosBandeja` agrega `derivacion` y `canal: 'TODOS'`. Métodos nuevos: `marcarDerivado`, `obtenerResumenPorId` y `resumenesPorIds` |
| `recepcion/infrastructure/postgres-expediente.repository.ts` | Filtro por `derivado_en`, `UPDATE` condicional de `marcarDerivado` y consulta por lote |
| `recepcion/application/consultar-bandeja.use-case.ts` | Pasa el filtro nuevo |
| `recepcion/application/consultar-expediente.use-case.ts` | Recibe `AccesoDocumentos` y el área del usuario; calcula `documentosDisponibles`. Acepta `origen` (`RECEPCION` o `DERIVACION`) para el evento |
| `recepcion/application/descargar-documento.use-case.ts` | Recibe `AccesoDocumentos` opcional y la regla de Mesa de Partes; en la denegación, registra `ACCESO_DENEGADO` en su propia transacción y lanza `DocumentosNoDisponiblesError`. Acepta `origen` para el evento |
| `recepcion/application/marcar-revisado.use-case.ts` | Variante `siFalta` que no lanza si ya está revisado, para FR-032 |
| `recepcion/presentation/recepcion.schema.ts`, `recepcion.controller.ts` | Filtro nuevo, campos nuevos y área del usuario hacia los casos de uso |
| `recepcion/recepcion.module.ts`, `recepcion/index.ts` | Dependencia `accesoDocumentos` y miembros nuevos `expedientes.*`, `documentos.*`, `archivos.*` y `subidaPersonal` ([api-publica-modulos.md](contracts/api-publica-modulos.md)) |
| `shared/errores.ts` | `DocumentosNoDisponiblesError` (403), `ExpedienteYaDerivadoError` (409) y los errores de regla de la derivación (409) |
| `frontend/src/paginas/recepcion/Bandeja.tsx` | Pestaña "Por derivar" (canal: todos) y acción "Derivar" |
| `frontend/src/paginas/recepcion/DetalleExpediente.tsx` | Oculta "Descargar" si `documentosDisponibles` es false (con un texto que lo explica), muestra el recorrido y el botón "Derivar" |
| `frontend/src/api/recepcion.ts` | Tipos y parámetros nuevos |

### Pruebas de la 002 afectadas

Las pruebas existentes usan expedientes **no derivados**, así que con la regla nueva **ninguna
aserción existente cambia**. La tabla lista todos los archivos revisados, incluidos los que no
cambian y solo se vuelven a ejecutar. Se tocan **6 archivos de prueba y un ayudante de soporte**:

- **Los 6 agregan casos nuevos**: `bandeja.use-cases`, `migraciones-recepcion`,
  `bandeja-virtual`, `limpiar-temporales`, `recepcion-bandeja.contract` y
  `frontend/tests/bandeja.test.tsx`.
- **Solo uno ajusta código existente, sin cambiar lo que comprueba**: `bandeja.use-cases.test.ts`.
  Sus dobles construyen `ConsultarExpedienteUseCase` y `DescargarDocumentoUseCase`, que ahora
  reciben el puerto `AccesoDocumentos`. Se les pasa uno en memoria que responde "no derivado".
- El ayudante `soporte/personal.ts` suma funciones para derivar y devolver.

Los demás (integridad, registro, almacén, contrato de registro, los 3 E2E y los 2 k6) no se
modifican: se ejecutan como regresión.

| Prueba | Tipo | Ajuste |
|---|---|---|
| `backend/tests/unit/recepcion/bandeja.use-cases.test.ts` | Unitaria | Los dobles de `ConsultarExpedienteUseCase` y `DescargarDocumentoUseCase` reciben un `AccesoDocumentos` en memoria. **Casos nuevos**: derivado sin devolución → `DocumentosNoDisponiblesError` y `ACCESO_DENEGADO`; derivado con devolución vigente → descarga; `documentosDisponibles` en los dos casos; `marcarRevisado` con `siFalta` |
| `backend/tests/unit/historial/catalogos-recepcion.test.ts` | Unitaria | Sin cambios: comprueba con `toContain`, así que las 4 acciones nuevas no la rompen. Se prueban en un archivo nuevo de la 003, `catalogos-derivacion.test.ts` |
| `backend/tests/integration/migraciones-recepcion.test.ts` | Integración | **Casos nuevos (migración 008)**: `derivado_en` se fija una vez, una segunda vez falla, cualquier otra columna sigue protegida; existe el índice `expediente_por_derivar` |
| `backend/tests/integration/recepcion/bandeja-virtual.test.ts` | Integración | Sin cambios en los casos actuales. **Casos nuevos**: filtro `derivacion=PENDIENTE` y `canal=TODOS`; el detalle de un expediente derivado trae `documentosDisponibles: false`; su descarga responde 403 `DOCUMENTOS_NO_DISPONIBLES` con un `ACCESO_DENEGADO` y sin `DOCUMENTO_DESCARGADO`; con una devolución vigente a Mesa de Partes responde 200 |
| `backend/tests/integration/recepcion/integridad-documentos.test.ts` | Integración | Sin cambios (no derivados). Se comprueba que sigue en verde |
| `backend/tests/integration/recepcion/registrar-expediente.test.ts`, `almacen-documentos.test.ts`, `limpiar-temporales.test.ts` | Integración | Sin cambios. `limpiar-temporales` cubre también los adjuntos de `POST /derivacion/adjuntos` (mismo `adjunto_temporal`): caso nuevo |
| `backend/tests/integration/soporte/personal.ts` | Soporte | Ayudantes nuevos: `derivar`, `confirmarRecepcion`, `devolver` y la sesión de usuarios de área |
| `backend/tests/contract/recepcion-bandeja.contract.test.ts` | Contrato | Validar contra el contrato fusionado: parámetro `derivacion`, `canal=TODOS`, campos nuevos del detalle y **403 `DOCUMENTOS_NO_DISPONIBLES`** |
| `backend/tests/contract/recepcion-registro.contract.test.ts` | Contrato | Sin cambios (el registro no cambia) |
| `frontend/tests/bandeja.test.tsx` (componentes de `Bandeja` y `DetalleExpediente`) | Componentes | Pestaña "Por derivar"; sin botón "Descargar" cuando `documentosDisponibles` es false; botón "Derivar" |
| `e2e/bandeja-virtual.spec.ts` | E2E | Sin cambios: descarga antes de derivar. La restricción se prueba en `e2e/derivacion-acceso.spec.ts` (nueva) |
| `e2e/registro-presencial.spec.ts`, `presentacion-virtual.spec.ts` | E2E | Sin cambios |
| `perf/registro-presencial.k6.js`, `presentacion-virtual.k6.js` | k6 | Sin cambios; se vuelven a ejecutar para confirmar que la migración 008 no degrada SC-008 de 002 |

### Escenarios del quickstart de la 002 afectados

| Escenario de 002 | Efecto | Acción |
|---|---|---|
| 14. Abrir la bandeja, descargar y marcar revisado | Sigue valiendo para un expediente **no derivado** | Nota en la guía de la 002; el caso derivado es el escenario 22 de la 003 |
| 15. No existe acción para rechazar, devolver o eliminar | Sigue valiendo: "Devolver" existe solo en la bandeja de las áreas y nunca para Mesa de Partes (D10) | Nota aclaratoria |
| 16. Otro rol en `/recepcion/bandeja` | Sin cambios: la bandeja de Recepción sigue siendo solo del Operador | — |
| 1 a 13 y 17 a 23 | Sin efecto | Se repiten como regresión (quickstart de la 003, sección 4) |

## Impacto en la funcionalidad 001

Viene de la regla confirmada "no se desactiva un área con derivaciones que requieren acción" (research D16; el alcance es **[PENDIENTE]** de validación).
**No se modifica la 001 en este plan**: los cambios pasan a `tasks.md` con su prueba.

**Cómo se evita el ciclo**: Derivación ya importa `administracion/index.ts`. Administración **no
importa** Derivación: declara su propio puerto `DerivacionesPendientesDeArea.contar(areaId)`, y
`aplicacion.ts` lo conecta con `ConsultaAcceso.contarPendientesDeAccion`, creada antes que los módulos
con `crearConsultaAcceso(pool)`. Es el mismo patrón de ADR-015, así que **se amplía ADR-015**
(aprobada el 2026-12-08 con este alcance) en lugar de abrir una ADR nueva: Derivación es la única fuente de las
derivaciones vigentes, y cada módulo que las necesita declara su puerto.

| Archivo de la 001 | Cambio |
|---|---|
| `administracion/domain/derivaciones-pendientes.port.ts` | **Nuevo** puerto `DerivacionesPendientesDeArea` |
| `administracion/domain/area.ts` | `UsoArea` agrega `derivacionesPendientes`; `desactivar()` también lo rechaza y lo incluye en el mensaje y en el detalle de `AREA_EN_USO` (solo cantidades, como FR-020 de 001) |
| `administracion/application/cambiar-estado-area.use-case.ts` | Con el área ya bloqueada con `FOR UPDATE`, cuenta por el puerto las derivaciones que requieren acción (PENDIENTE_RECEPCION de cualquier finalidad, o RECIBIDA de ATENCION), en la misma transacción |
| `administracion/administracion.module.ts`, `index.ts` | Dependencia **obligatoria** `derivacionesPendientes`, sin valor por defecto, para que la regla no se pueda omitir. `ConsultaAreas` agrega una lectura de las áreas destino con `FOR SHARE` para la transacción de derivar |
| `backend/src/aplicacion.ts` | Inyecta el puerto; `crearConsultaAcceso(pool)` ya existe antes de crear Administración |
| `specs/001-…/contracts` y `backend/openapi/openapi.yaml` | El 409 `AREA_EN_USO` de `PUT /areas/{id}/estado` agrega `derivacionesPendientes` al detalle |
| `frontend` (página de áreas) | Muestra la nueva cantidad en el mensaje, si no lo toma ya del texto del backend |

| Prueba de la 001 | Ajuste |
|---|---|
| `backend/tests/unit/administracion/area.test.ts` | Los objetos `UsoArea` agregan `derivacionesPendientes: 0` y los dobles de `CambiarEstadoAreaUseCase` reciben un puerto en memoria. **Casos nuevos**: con derivaciones que requieren acción no se desactiva e informa la cantidad |
| `backend/tests/integration/administracion/areas.test.ts` | **Casos nuevos**: un área con una derivación pendiente o de atención recibida responde 409 y, cerrada la derivación, se desactiva; con solo una de conocimiento RECIBIDA se desactiva; la carrera entre desactivar y derivar deja un solo ganador (nunca un área desactivada con una derivación vigente) |
| `backend/tests/contract/areas.contract.test.ts` | El 409 se valida con el campo nuevo |
| `e2e/gestion-areas.spec.ts` | Sin cambios; el caso con derivaciones es el escenario 23 de la 003 |

| `backend/scripts/crear-admin-inicial.ts`, `backend/scripts/sembrar-usuarios-perf.ts` | Construyen Administración: reciben la consulta real con `crearConsultaAcceso(pool)`, **nunca** un valor fijo de 0 |
| `backend/tests/integration/administracion/crear-administrador-inicial.test.ts` | Construye Administración: recibe también `crearConsultaAcceso(pool)` |

Los casos actuales no cambian lo que comprueban: un área sin derivaciones cuenta 0 y se comporta
como antes. En `docs/`, la relación Administración → Derivación del C4 nivel 3 deja de ser
propuesta (T001c).

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/003-derivacion-expedientes/
├── spec.md                    # Especificación clarificada
├── plan.md                    # Este archivo
├── research.md                # Fase 0: decisiones D1–D16
├── data-model.md              # Fase 1: esquema derivacion y cambio en recepcion
├── quickstart.md              # Fase 1: guía de validación
├── contracts/
│   ├── openapi.yaml           # Fase 1: 12 rutas nuevas + 3 de la 002 modificadas
│   └── api-publica-modulos.md # Fase 1: index.ts de Derivación; cambios en Recepción, Administración e Historial
├── checklists/
│   └── requirements.md
└── tasks.md                   # Fase 2 (/speckit-tasks; no la crea este comando)
```

### Código fuente (cambios sobre lo construido en 001 y 002)

```text
.
├── docker-compose.yml           # backend: DERIVACION_* (research D8); sin servicios nuevos
├── .env.example                 # sin secretos nuevos; se documentan las DERIVACION_*
├── perf/
│   └── derivacion.k6.js         # NUEVO (SC-008)
├── e2e/
│   ├── derivacion-ingreso.spec.ts      # NUEVO: H1 (sugerida, fuera del catálogo, revisión automática)
│   ├── derivacion-bandeja.spec.ts      # NUEVO: H2 y H3 (bandeja, confirmar, derivar a Dirección, enviados)
│   ├── derivacion-devolucion.spec.ts   # NUEVO: H4
│   ├── derivacion-multiple.spec.ts     # NUEVO: H5
│   └── derivacion-acceso.spec.ts       # NUEVO: FR-026 (área sin vigente, Mesa de Partes sin descarga)
├── backend/
│   ├── migrations/
│   │   ├── 008_recepcion-derivado.sql   # derivado_en/por, disparador e índice (002 afectada)
│   │   └── 009_derivacion.sql           # esquema derivacion, permisos por columna, disparadores, índices
│   ├── scripts/sembrar-usuarios-perf.ts # + usuarios de área y de Dirección para k6
│   ├── src/
│   │   ├── aplicacion.ts            # crearConsultaAcceso → Recepción(accesoDocumentos) → Derivación
│   │   ├── shared/
│   │   │   ├── config.ts            # ConfigDerivacion (zod); arranque fallido si EXIGE_DOCUMENTOS_COMPLETOS=true
│   │   │   └── errores.ts           # errores nuevos (403/409)
│   │   └── modules/
│   │       ├── administracion/      # + areas.listarActivas(), usuarios.activosPorArea(); puerto DerivacionesPendientesDeArea (confirmado, ADR-015 ampliada)
│   │       ├── historial/           # + 4 acciones en el catálogo
│   │       ├── recepcion/           # cambios de la sección "Impacto en la funcionalidad 002"
│   │       └── derivacion/          # NUEVO
│   │           ├── domain/
│   │           │   ├── derivacion.ts · estado-derivacion.ts · finalidad.ts
│   │           │   ├── politica-derivacion.ts · situacion-expediente.ts · acceso.ts
│   │           │   ├── resumen-expediente.ts
│   │           │   ├── derivacion.repository.ts          # incluye bloquearExpediente(id)
│   │           │   ├── consulta-expedientes.port.ts · consulta-areas.port.ts · consulta-personal.port.ts
│   │           │   ├── archivos.port.ts · registro-historial.port.ts
│   │           │   └── solicitud-firma.port.ts           # reservado (006); sin implementación
│   │           ├── application/
│   │           │   ├── preparar-derivacion.use-case.ts
│   │           │   ├── derivar-expediente.use-case.ts    # ingreso, área y re-derivación de una devolución
│   │           │   ├── confirmar-recepcion.use-case.ts
│   │           │   ├── devolver-derivacion.use-case.ts
│   │           │   ├── consultar-bandeja.use-case.ts · consultar-enviados.use-case.ts
│   │           │   ├── consultar-derivacion.use-case.ts · consultar-recorrido.use-case.ts
│   │           │   ├── consultar-expediente-area.use-case.ts · descargar-documento-area.use-case.ts
│   │           │   ├── descargar-documento-derivacion.use-case.ts · subir-documento-derivacion.use-case.ts
│   │           │   └── *.command.ts
│   │           ├── infrastructure/
│   │           │   ├── postgres-derivacion.repository.ts    # advisory lock, UPDATE condicional
│   │           │   ├── postgres-consulta-acceso.ts          # crearConsultaAcceso (ADR-015)
│   │           │   ├── recepcion-expedientes.adapter.ts · recepcion-archivos.adapter.ts
│   │           │   ├── administracion-areas.adapter.ts · historial.adapter.ts
│   │           ├── presentation/
│   │           │   ├── derivacion.controller.ts · derivacion.routes.ts · derivacion.schema.ts
│   │           ├── derivacion.module.ts
│   │           └── index.ts
│   └── tests/
│       ├── unit/derivacion/          # entidad, política, situación, acceso, casos de uso con dobles
│       ├── integration/derivacion/   # migración 009, concurrencia, transacciones, acceso, bandejas, eventos
│       ├── integration/recepcion/    # casos nuevos de la 002 afectada
│       └── contract/derivacion.contract.test.ts
└── frontend/
    └── src/
        ├── api/derivacion.ts
        ├── etiquetas-derivacion.ts            # nombres visibles de estados y finalidades [PENDIENTE] (research D11)
        ├── paginas/derivacion/ (BandejaArea, Enviados, DetalleDerivacion)
        ├── paginas/recepcion/ (Bandeja, DetalleExpediente)   # modificadas
        └── componentes/ (DialogoDerivar, DialogoDevolver, Recorrido, EtiquetaFinalidad)
```

**Decisión de estructura**: se sigue `diseño-interno-de-modulos.md` (ya actualizado), con las
capas `domain`, `application`, `infrastructure` y `presentation`, más `derivacion.module.ts` e
`index.ts`. Las reglas de dependency-cruiser de 001 se aplican sin cambios:

- `dominio-puro`: el dominio de Derivación no importa `pg` ni Express;
- `modulos-por-index`: Derivación entra a Recepción, Administración e Historial solo por su
  `index.ts`;
- `sin-ciclos`: **Recepción y Administración no importan Derivación**; reciben sus puertos en
  `aplicacion.ts` (ADR-015).

### Configuración

**`docker-compose.yml`**: el backend recibe, con la forma `${VAR:-valor}`, las variables
`DERIVACION_CONOCIMIENTO_CONFIRMA=true`, `DERIVACION_CONOCIMIENTO_DERIVA=false`,
`DERIVACION_ATENCION_SIMULTANEA=false`, `DERIVACION_CLASES_COMUNICACION=OFICIO,DOCUMENTO_EXTERNO`
y `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS=false`. No hay servicios ni secretos nuevos.

**README** (personal de TI): qué hace cada `DERIVACION_*`, que todas son valores iniciales
pendientes de validación, y que `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS=true` impide arrancar
hasta que se especifique la regla.

**CI**: sin jobs nuevos. El job `rendimiento` agrega `perf/derivacion.k6.js`, y el job `e2e`
ejecuta las 5 especificaciones nuevas.

## Estrategia de pruebas

| Nivel | Qué cubre | Herramienta |
|---|---|---|
| Unitarias (dominio) | Transiciones de `Derivacion`, válidas e inválidas; indicaciones y motivo obligatorios; origen distinto del destino; `PoliticaDerivacion` con **cada combinación** de las 4 reglas configurables (FR-015, FR-016, FR-017 y FR-024): quién deriva (operador en el ingreso, área con atención RECIBIDA, área con conocimiento según FR-016, Dirección sin derivación → no, administrador → no), "una atención vigente", varios destinos solo para comunicación, cierre DERIVADA solo para atención, Mesa de Partes no devuelve; `Acceso` (vigente, cerrada, sin derivación) | Jest |
| Unitarias (aplicación) | Derivar ingreso (sugerida, fuera del catálogo, área sugerida inactiva, revisión `siFalta`, `marcarDerivado`); re-derivar una devolución; devolver (original DEVUELTA, nueva inversa con la misma finalidad); idempotencia (misma clave → mismo resultado); denegaciones que registran `ACCESO_DENEGADO`; que la configuración rechace `EXIGE_DOCUMENTOS_COMPLETOS=true` | Jest con repositorios y puertos en memoria |
| Integración | **Migraciones 008 y 009**: permisos por columna, disparadores (cambiar `indicaciones` falla, `DELETE` falla, transición RECIBIDA → PENDIENTE falla, recepción fijada dos veces falla), `CHECK` de coherencia, índices únicos. **Concurrencia real** con dos conexiones y una barrera: confirmar contra devolver, dos operadores que derivan el mismo ingreso, dos atenciones simultáneas con FR-017 = no; siempre una sola gana, la otra recibe 409 y no quedan filas ni eventos de más. **Atomicidad**: un fallo forzado del historial durante la devolución no deja ni el cierre ni la nueva; un fallo al confirmar el documento revierte la derivación; un fallo en la derivación revierte la revisión de FR-032. **Acceso**: área con vigente → 200; tras devolver o derivar → 403 y `ACCESO_DENEGADO`; recorrido parcial; Mesa de Partes según D6. **Bandeja y enviados**: orden, filtros, vista por defecto con FR-015 en true y false, nombres solo en las vigentes, `EXPLAIN` que use los índices de D7. **Eventos** con su actor y sin datos del administrado; la cadena del historial sigue verificando CORRECTA. **002 afectada**: ver la sección de impacto | Jest + Testcontainers (PostgreSQL 18, Redis 8) |
| Contrato | Las 12 rutas nuevas y las 3 modificadas de la 002, incluidos los 409 con `estadoActual`, el 403 `DOCUMENTOS_NO_DISPONIBLES` y el `multipart` del adjunto | Jest + supertest + Ajv 2020 |
| Componentes | `DialogoDerivar` (sugerida preseleccionada, sin sugerencia, aviso de área sin personal, varios destinos solo si se admiten, finalidad por destino); `DialogoDevolver` (motivo obligatorio); `BandejaArea` (etiquetas de finalidad y de devolución, sin nombre en las cerradas); `Enviados`; `DetalleExpediente` de Recepción sin descarga | Jest + Testing Library |
| End-to-end | Las 5 especificaciones de `e2e/derivacion-*.spec.ts`: el flujo real Mesa de Partes → Secretaría Académica → Dirección → devolución; derivación múltiple; acceso | Playwright |
| Rendimiento | `perf/derivacion.k6.js`: 30 usuarios (10 operadores, 15 de área y 5 de Dirección) que listan la bandeja, derivan, confirman y devuelven sobre expedientes propios, con una base precargada (≥ 5 000 expedientes y ≥ 10 000 derivaciones). La precarga es **solo para esa base de rendimiento**: se inserta por SQL con el rol `postgres`, **sin eventos**, y la verificación de integridad del historial no se evalúa ahí. Umbral: p(95) ≤ 2 s y 0 % de errores (SC-008). Se repiten los dos scripts de la 002 | k6 |
| Manual | SC-001 (10 derivaciones cronometradas) y SC-002 (prueba con personal de nivel básico) | Guía del quickstart |

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| El candado de la cadena del historial y el bloqueo por expediente serializan las operaciones en temporada alta | El bloqueo es por expediente y la transacción es corta. Se mide con k6 (SC-008); si p95 > 2 s, se evalúa con un ADR (por ejemplo, la cadena por entidad) |
| Un error en el puerto de acceso abriría documentos | La regla vive en un solo lugar (ADR-015) y tiene pruebas de integración por cada caso de FR-026, con la descarga real |
| Una página de la bandeja hace dos consultas (Derivación + nombres desde Recepción) | Como máximo 50 ids por lote, con la clave primaria; se mide con k6 |
| El instituto cambia los nombres de los estados | Las etiquetas están en un solo archivo del frontend; el cambio de valor técnico tiene una migración prevista (research D11) |
| El instituto pide FR-030 = sí | No se implementa sin una regla: el backend no arranca con `true` y explica por qué (research D8) |
| Se interpreta "los documentos" de la clarificación B como también la lista | **Resuelto** (2026-12-08): la lista sigue visible y solo se restringe la descarga (research D6) |
| Áreas con personal en varias sedes o docentes sin cuenta | Fuera del alcance: solo se deriva a áreas. Docentes **[PENDIENTE]** |
| Un área se desactiva con derivaciones que requieren acción | **Confirmado** (alcance [PENDIENTE] de validación): Administración lo impide e informa cuántas hay, por un puerto y sin ciclo (ADR-015 ampliada). La carrera con derivar se resuelve con `FOR UPDATE` frente a `FOR SHARE` sobre el área (research D16) |

## Pendientes del instituto (no bloquean el plan)

- Nombres definitivos de los estados de la derivación (research D11).
- Valores de FR-015, FR-016, FR-017 y FR-024, y la definición de "documentos completos" para
  FR-030 (research D8).
- Plazos de atención por derivación o por área: **no se implementan** (fuera del alcance).
- Docentes: si reciben derivaciones directamente o por su coordinación.
- Lista de áreas y su competencia por tipo de trámite (D-03).
- Propuesta para confirmar: advertir, sin impedir, cuando el área destino no tiene personal
  activo. Las otras cinco propuestas ya están confirmadas (sección "Decisiones confirmadas").

## Seguimiento de complejidad

> No hay violaciones de la constitución que justificar.

| Violación | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| — | — | — |
