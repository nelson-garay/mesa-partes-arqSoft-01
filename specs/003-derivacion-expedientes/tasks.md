---
description: "Lista de tareas de la funcionalidad 003-derivacion-expedientes"
---

# Tareas: Derivación interna de expedientes

**Entrada**: documentos de diseño de `specs/003-derivacion-expedientes/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)).

**Pruebas**: se incluyen por pedido expreso. En cada fase, **las pruebas se escriben primero y
deben fallar** antes de implementar.

**Organización**: preparación, base común, una fase por historia de usuario en orden de prioridad
(US1, US2 y US3 son P1; US4 es P2; US5 es P3) y pulido. **La fase de US5 es la última historia y
se puede recortar** si falta tiempo.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos y sin dependencias pendientes).
- **[USn]**: historia de usuario de la spec.
- **Hn-Ek**: escenario de aceptación *k* de la historia *n*. **QS-n**: escenario *n* del
  [quickstart](quickstart.md). **Dn**: decisión *n* de [research.md](research.md).
- **[MANUAL]**: la hace una persona; no es una tarea de código.
- **Citas al modelo**: `data-model.md › entidad.campo` remite a la definición canónica del campo.
  La tarea no repite esas reglas.
- Las rutas son relativas a la raíz del repositorio.

## Qué se ejecuta dónde

- **En la máquina de desarrollo**: pruebas unitarias y de componentes, `typecheck`, `lint`,
  `prettier --check` y `depcruise`.
- **Con Docker o k6** (integración, contrato, E2E y rendimiento): **Claude no los ejecuta**; los
  corre la CI o el responsable. Al cerrar una fase se anota qué quedó sin ejecutar. En esas
  pruebas, "debe fallar primero" se comprueba en la primera corrida que tenga Docker, o queda
  anotado como no comprobado.

---

## Fase 1: Preparación

**Propósito**: dejar los documentos coherentes con las decisiones confirmadas, y la configuración y
el contrato listos.

- [X] T001a Reescribir el **escenario 23** porque, con la regla confirmada, no se puede desactivar un área con derivaciones que requieren acción: (a) desactivar Secretaría con E1 pendiente o de atención recibida responde 409 `AREA_EN_USO` con `derivacionesPendientes`; (b) un área con solo una derivación de conocimiento RECIBIDA sí se desactiva y conserva el acceso a ese expediente (**[PENDIENTE]** de validación); (c) un área que ya derivó todo lo suyo, sin usuarios ni tipos activos, se desactiva, y la devolución hacia ella responde 409 `AREA_INACTIVA`. Agregar el escenario del voucher como **QS-25**: un área de conocimiento no lo ve y su descarga responde 403 `VOUCHER_SOLO_ATENCION` (research D5). El escenario 8 (área sin personal) sigue como propuesta, en `specs/003-derivacion-expedientes/quickstart.md`
- [X] T001b Marcar RN-03 como confirmada y RN-04 como **pospuesta a la 005** (en la 003 ningún expediente está archivado), en el párrafo de ADR-015 quitar "como propuesta" y renombrar el puerto a `DerivacionesPendientesDeArea` (cuenta solo las derivaciones que requieren acción, research D16), y agregar la regla del voucher (research D5) a RN-06, en `docs/03-diseño-de-software/diseño-interno-de-modulos.md`
- [X] T001c Quitar "*(Propuesta)*" de la relación Administración → Derivación, decir que pregunta cuántas derivaciones **que requieren acción** tiene el área (research D16) y comprobar que `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` ya muestra ADR-015 como aprobada, en `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`
- [X] T002 [P] Agregar las cinco variables `DERIVACION_*` de D8 con sus valores iniciales y el comentario `# Valor inicial PENDIENTE DE VALIDACIÓN por el instituto` en `.env.example`
- [X] T003 [P] Pasar las cinco variables `DERIVACION_*` al backend con la forma `${VAR:-valor}`, sin servicios ni secretos nuevos, en `docker-compose.yml`
- [X] T004 [P] Fusionar las 12 rutas `/derivacion/*` y sus esquemas de `specs/003-derivacion-expedientes/contracts/openapi.yaml` en `backend/openapi/openapi.yaml`, sin cambiar todavía las rutas de la 002 (eso es T052)

---

## Fase 2: Base común (prerrequisitos bloqueantes)

**Propósito**: configuración, errores, historial, migraciones 008 y 009, la consulta de acceso
(ADR-015) y el ajuste de la 001. **Ninguna historia empieza sin esta fase.**

### Pruebas de la base común (escribir primero; deben fallar)

- [X] T005 [P] Prueba unitaria de `ConfigDerivacion`: valores por defecto, lectura de cada variable, lista de `DERIVACION_CLASES_COMUNICACION`, y arranque fallido con un mensaje que dice **PENDIENTE** si `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS=true` (D8), en `backend/tests/unit/shared/config-derivacion.test.ts`
- [X] T006 [P] Prueba unitaria: el catálogo `ACCIONES` contiene las cuatro acciones nuevas de D12, en `backend/tests/unit/historial/catalogos-derivacion.test.ts`
- [X] T007 [P] Casos nuevos de la migración 008 (archivo de la 002): `derivado_en` y `derivado_por` pasan de NULL a un valor una sola vez; se fijan juntas (`data-model.md › expediente.derivado_por`); cualquier otra columna sigue protegida; existe el índice `expediente_por_derivar`, en `backend/tests/integration/migraciones-recepcion.test.ts`
- [X] T008 [P] Prueba de la migración 009 con el rol `app_mesa_partes`: `CHECK` de tipo, finalidad, estado, origen distinto del destino y coherencia entre estado y columnas; `UNIQUE` de idempotencia, `devuelve_id`, (`operacion_id`, `area_destino_id`) y documento; `UPDATE` de `indicaciones`, `DELETE`, `TRUNCATE` y las transiciones no válidas fallan; las válidas pasan; ninguna escritura fuera de las columnas de estado (FR-029: una funcionalidad posterior no puede alterar los registros); existen los seis índices, en `backend/tests/integration/derivacion/migracion.test.ts`
- [X] T009 [P] Casos nuevos de la 001: con `derivacionesPendientes > 0` el área no se desactiva e informa la cantidad (solo números); con 0 se desactiva. Agregar `derivacionesPendientes: 0` a los `UsoArea` existentes y un puerto en memoria a los dobles de `CambiarEstadoAreaUseCase`, en `backend/tests/unit/administracion/area.test.ts`
- [X] T010 [P] Casos nuevos de la 001: un área con una derivación PENDIENTE_RECEPCION o RECIBIDA de ATENCION (insertada por SQL) responde 409 `AREA_EN_USO` y, cerrada la derivación, se desactiva; un área con solo una derivación de CONOCIMIENTO RECIBIDA se desactiva, en `backend/tests/integration/administracion/areas.test.ts`
- [X] T011 [P] Caso nuevo de la 001: el 409 de `PUT /areas/{id}/estado` valida contra el contrato con `derivacionesPendientes`, en `backend/tests/contract/areas.contract.test.ts`
- [X] T012 [P] Prueba de integración de `crearConsultaAcceso`: `accesoDeArea` (incluido `voucher`: verdadero solo con una vigente de ATENCION, falso con solo CONOCIMIENTO, research D5), `tieneDerivacionVigente` y `contarPendientesDeAccion` (cuenta PENDIENTE_RECEPCION de cualquier finalidad y RECIBIDA de ATENCION; no cuenta CONOCIMIENTO RECIBIDA, que sí da acceso) con derivaciones PENDIENTE_RECEPCION, RECIBIDA, DEVUELTA, DERIVADA y sin derivación; usa la transacción abierta si la hay, en `backend/tests/integration/derivacion/consulta-acceso.test.ts`

### Implementación de la base común

- [X] T013 [P] Agregar `ConfigDerivacion` (zod) y `config.derivacion` según D8 en `backend/src/shared/config.ts`
- [X] T014 [P] Agregar `DocumentosNoDisponiblesError` (403), `ExpedienteYaDerivadoError` (409), los errores 409 de la tabla "Reglas de validación" de `data-model.md` y el 403 `VOUCHER_SOLO_ATENCION` (research D5), con `estadoActual` en `DERIVACION_CAMBIO_ESTADO`, en `backend/src/shared/errores.ts`
- [X] T015 [P] Agregar `EXPEDIENTE_DERIVADO`, `DERIVACION_RECIBIDA`, `DERIVACION_DEVUELTA` y `DOCUMENTO_DERIVACION_INCORPORADO` al catálogo (D12), en `backend/src/modules/historial/domain/evento.ts`
- [X] T016 [P] Crear la migración 008 con su reversión: `data-model.md › expediente.derivado_en` y `expediente.derivado_por`, el disparador reemplazado, el permiso por columna y el índice, en `backend/migrations/008_recepcion-derivado.sql`
- [X] T017 Crear la migración 009 con el esquema `derivacion`, permisos, disparadores e índices: `data-model.md › operacion.tipo`, `operacion.clave_idempotencia`, `derivacion.operacion_id`, `derivacion.expediente_id`, `derivacion.expediente_codigo`, `derivacion.area_origen_id`, `derivacion.area_destino_id`, `derivacion.area_sugerida_id`, `derivacion.responsable_id`, `derivacion.responsable_area_id`, `derivacion.creada_en`, `derivacion.indicaciones`, `derivacion.finalidad`, `derivacion.es_devolucion`, `derivacion.devuelve_id`, `derivacion.deriva_desde_id`, `derivacion.estado`, `derivacion.recibida_en`, `derivacion.recibida_por`, `derivacion.cerrada_en`, `derivacion.cerrada_por`, `derivacion.cerrada_por_derivacion_id`, `documento_derivacion.operacion_id`, `documento_derivacion.tipo_mime`, `documento_derivacion.tamano_bytes`, `documento_derivacion.sha256` y `documento_derivacion.ruta`, en `backend/migrations/009_derivacion.sql`
- [X] T018 [P] Crear `EstadoDerivacion` (`data-model.md › derivacion.estado`) y `esVigente()` en `backend/src/modules/derivacion/domain/estado-derivacion.ts`
- [X] T019 [P] Crear `Finalidad` (`data-model.md › derivacion.finalidad`) en `backend/src/modules/derivacion/domain/finalidad.ts`
- [X] T020 [P] Crear los tipos `Acceso` (con `voucher`, research D5) y `ConsultaAcceso` (con `contarPendientesDeAccion`) en `backend/src/modules/derivacion/domain/acceso.ts`
- [X] T021 Implementar `crearConsultaAcceso(pool)` en `backend/src/modules/derivacion/infrastructure/postgres-consulta-acceso.ts`
- [X] T022 Crear el `index.ts` que exporta `crearConsultaAcceso` y sus tipos, en `backend/src/modules/derivacion/index.ts`
- [X] T023 [P] Crear el puerto `DerivacionesPendientesDeArea.contar(areaId)` en `backend/src/modules/administracion/domain/derivaciones-pendientes.port.ts`
- [X] T024 Agregar `derivacionesPendientes` a `UsoArea`, al rechazo de `desactivar()`, al mensaje y al detalle de `AREA_EN_USO`, en `backend/src/modules/administracion/domain/area.ts`
- [X] T025 Contar por el puerto las derivaciones que requieren acción (PENDIENTE_RECEPCION de cualquier finalidad, o RECIBIDA de ATENCION; research D16, alcance **[PENDIENTE]** de validación), con el área ya bloqueada `FOR UPDATE` y en la misma transacción, en `backend/src/modules/administracion/application/cambiar-estado-area.use-case.ts`
- [X] T026 Recibir la dependencia **obligatoria** `derivacionesPendientes: DerivacionesPendientesDeArea` (sin valor por defecto; cuenta las derivaciones que requieren acción (PENDIENTE_RECEPCION de cualquier finalidad, o RECIBIDA de ATENCION; research D16, alcance **[PENDIENTE]** de validación)) en `backend/src/modules/administracion/administracion.module.ts`
- [X] T027 Crear `crearConsultaAcceso(pool)` antes de los módulos e inyectar el puerto en Administración (`contar` llama a `contarPendientesDeAccion`, que no cuenta las de conocimiento ya recibidas) en `backend/src/aplicacion.ts`
- [X] T169 Inyectar la consulta real `crearConsultaAcceso(pool)` (nunca un valor fijo de 0) al construir Administración en `backend/scripts/crear-admin-inicial.ts`
- [X] T170 Inyectar la consulta real `crearConsultaAcceso(pool)` (nunca un valor fijo de 0) al construir Administración en `backend/scripts/sembrar-usuarios-perf.ts`
- [X] T171 Pasar `crearConsultaAcceso(pool)` al construir Administración en `backend/tests/integration/administracion/crear-administrador-inicial.test.ts`
- [X] T028 [P] Agregar `derivacionesPendientes` al detalle del 409 `AREA_EN_USO` en `specs/001-base-administracion/contracts/openapi.yaml`
- [X] T029 [P] Hacer el mismo cambio en `backend/openapi/openapi.yaml`
- [X] T030 [P] Mostrar la cantidad de derivaciones que requieren acción en el mensaje de "área en uso" (si ya usa el texto del backend, no cambiar nada y anotarlo), en `frontend/src/paginas/areas/Lista.tsx`

**Punto de control**: unitarias, `typecheck`, `lint` y `depcruise` (con `sin-ciclos`) en verde. Con
Docker: migraciones 008 y 009, consulta de acceso y pruebas de áreas de la 001 en verde.

> **Cierre (2026-12-08)**: lo local está en verde. Integración: 278 de 280; las dos aserciones que
> fallaron ya se actualizaron y falta repetirla. **Sin ejecutar** (necesita Docker): contrato (T011). En T030 el aviso estaba en
> `Formulario.tsx`, no en `Lista.tsx`. Detalle en
> `docs/05-evidencias/reportes/003-tdd-base-comun.md`.

---

## Fase 3: Historia de usuario 1 — Derivar un ingreso desde Mesa de Partes (P1) 🎯 MVP

**Objetivo**: el operador deriva un expediente por derivar a **un** área, con sugerencia, documento
opcional y revisión automática; y deja de descargar los documentos de lo derivado (FR-026).

**Prueba independiente**: derivar un expediente del catálogo aceptando la sugerencia y otro "Otro
documento" eligiendo el área (QS-1 a QS-8 y QS-22). Cada derivación queda pendiente, con su evento,
y el detalle de Recepción ya no ofrece descargar.

### Pruebas de la historia 1 (escribir primero; deben fallar)

- [X] T031 [P] [US1] Unitarias de `Derivacion.crear`: indicaciones obligatorias y su longitud (`data-model.md › derivacion.indicaciones`), origen distinto del destino, finalidad, estado inicial PENDIENTE_RECEPCION, en `backend/tests/unit/derivacion/derivacion.test.ts`
- [X] T032 [P] [US1] Unitarias de `PoliticaDerivacion` en el ingreso: solo el Operador de Mesa de Partes; administrador y otros roles no; ya derivado → `EXPEDIENTE_YA_DERIVADO`; **más de un destino siempre rechazado** (US5 lo relaja); RN-03. RN-04 no se prueba: se pospone a la 005 (FR-007), en `backend/tests/unit/derivacion/politica-derivacion.test.ts`
- [X] T033 [P] [US1] Unitarias de `DerivarExpedienteUseCase` con dobles en `backend/tests/unit/derivacion/dobles.ts`: sugerida y cambiada (se guarda `areaSugeridaId`), fuera del catálogo, área inactiva, `marcarRevisadoSiFalta`, `marcarDerivado`, misma `Idempotency-Key`, denegación con `ACCESO_DENEGADO`, en `backend/tests/unit/derivacion/derivar-expediente.use-case.test.ts`
- [X] T034 [P] [US1] Casos nuevos de la 002: derivado sin devolución → `DocumentosNoDisponiblesError` y `ACCESO_DENEGADO`; derivado con devolución vigente → descarga; `documentosDisponibles` en ambos; `marcarRevisado` con `siFalta`. Los dobles existentes reciben un `AccesoDocumentos` en memoria que responde "no derivado", sin cambiar aserciones, en `backend/tests/unit/recepcion/bandeja.use-cases.test.ts`
- [X] T035 [P] [US1] Ayudantes `derivar`, `confirmarRecepcion`, `devolver`, creación de áreas y sesiones de usuarios de área, en `backend/tests/integration/soporte/personal.ts`
- [X] T036 [P] [US1] Casos nuevos de la 002: filtro `derivacion=PENDIENTE` y `canal=TODOS`; detalle de un derivado con `documentosDisponibles: false`; descarga 403 `DOCUMENTOS_NO_DISPONIBLES` con `ACCESO_DENEGADO` y sin `DOCUMENTO_DESCARGADO`; con devolución vigente (insertada por SQL) 200, en `backend/tests/integration/recepcion/bandeja-virtual.test.ts`
- [X] T037 [P] [US1] Caso nuevo de la 002: se limpian también los adjuntos temporales subidos por `POST /derivacion/adjuntos` y no se limpian los ya usados, en `backend/tests/integration/recepcion/limpiar-temporales.test.ts`
- [X] T038 [P] [US1] Contrato de la 002 modificado: parámetro `derivacion`, `canal=TODOS`, campos nuevos y 403 `DOCUMENTOS_NO_DISPONIBLES`, en `backend/tests/contract/recepcion-bandeja.contract.test.ts`
- [X] T039 [P] [US1] Contrato de `GET …/preparacion`, `POST …/derivaciones` (201, 200 idempotente, 400, 403, 409, 428) y `POST /derivacion/adjuntos`, en `backend/tests/contract/derivacion.contract.test.ts`
- [X] T040 [P] [US1] Integración del ingreso (H1-E1 a E6): preparación, registro con todos los datos, revisión automática con los dos eventos, `derivado_en`, `area_sugerida_id`, eventos sin datos del administrado, en `backend/tests/integration/derivacion/derivar-ingreso.test.ts`
- [X] T041 [P] [US1] Concurrencia real con dos conexiones: dos operadores derivan el mismo ingreso (una gana, la otra 409, sin filas ni eventos de más); desactivar un área contra derivar hacia ella (nunca un área desactivada con una derivación vigente), en `backend/tests/integration/derivacion/concurrencia.test.ts`
- [X] T042 [P] [US1] Atomicidad: un fallo forzado del historial no deja derivación, revisión ni `derivado_en`, en `backend/tests/integration/derivacion/atomicidad.test.ts`
- [X] T043 [P] [US1] Documento de derivación: se guarda con `link`, 0440 y SHA-256, con su evento; un fallo al confirmarlo revierte la derivación; adjunto de otro usuario → 409, en `backend/tests/integration/derivacion/documento-derivacion.test.ts`
- [X] T044 [P] [US1] Componentes: `DialogoDerivar` con sugerida preseleccionada, sin sugerencia, área sugerida inactiva, aviso de área sin personal (*propuesta, pendiente de validación*), aviso de revisión, indicaciones y finalidad obligatorias, documento opcional, en `frontend/tests/derivar.test.tsx`
- [X] T045 [P] [US1] Casos nuevos de la 002: pestaña "Por derivar", botón "Derivar" y sin "Descargar" cuando `documentosDisponibles` es false, en `frontend/tests/bandeja.test.tsx`
- [X] T046 [P] [US1] Soporte E2E: áreas Secretaría Académica, Dirección General y Unidad Administrativa, usuarios de área y de Dirección, tipo con área destino y registro de expedientes, en `e2e/soporte/derivacion.ts`
- [X] T047 [US1] E2E de H1: sugerida, fuera del catálogo y revisión automática, en `e2e/derivacion-ingreso.spec.ts`
- [X] T048 [US1] E2E de FR-026 para Mesa de Partes: tras derivar ve datos, lista y no puede descargar (QS-22), en `e2e/derivacion-acceso.spec.ts`

### Implementación de la historia 1: cambios en la 002

- [X] T049 [P] [US1] Crear el puerto `AccesoDocumentos` en `backend/src/modules/recepcion/domain/acceso-documentos.port.ts`
- [X] T050 [US1] `ResumenExpediente` con `revisadoEn`, `derivadoEn` y `canal`; `FiltrosBandeja` con `derivacion` y `canal: 'TODOS'`; `marcarDerivado` y `obtenerResumenPorId`, en `backend/src/modules/recepcion/domain/expediente.repository.ts`
- [X] T051 [US1] Implementar el filtro, el `UPDATE` condicional de `marcarDerivado` y las consultas nuevas en `backend/src/modules/recepcion/infrastructure/postgres-expediente.repository.ts`
- [X] T052 [US1] Fusionar los cambios de las 3 rutas de la 002 en `backend/openapi/openapi.yaml`
- [X] T053 [P] [US1] Pasar el filtro nuevo en `backend/src/modules/recepcion/application/consultar-bandeja.use-case.ts`
- [X] T054 [P] [US1] Calcular `documentosDisponibles` con `AccesoDocumentos` y el área del usuario en `backend/src/modules/recepcion/application/consultar-expediente.use-case.ts`
- [X] T055 [P] [US1] Aplicar la regla de D6 antes de leer el archivo, con `ACCESO_DENEGADO` en su propia transacción, en `backend/src/modules/recepcion/application/descargar-documento.use-case.ts`
- [X] T056 [P] [US1] Agregar la variante `siFalta` (D14) en `backend/src/modules/recepcion/application/marcar-revisado.use-case.ts`
- [X] T057 [US1] Aceptar el filtro nuevo en `backend/src/modules/recepcion/presentation/recepcion.schema.ts`
- [X] T058 [US1] Entregar los campos nuevos y pasar el área del usuario a los casos de uso en `backend/src/modules/recepcion/presentation/recepcion.controller.ts`
- [X] T059 [US1] Recibir `accesoDocumentos` y exponer `expedientes.obtenerResumenPorId`, `marcarRevisadoSiFalta`, `marcarDerivado`, `archivos.subirTemporal`, `archivos.confirmar` y `subidaPersonal`, en `backend/src/modules/recepcion/recepcion.module.ts`
- [X] T060 [US1] Exportar los tipos nuevos en `backend/src/modules/recepcion/index.ts`

### Implementación de la historia 1: Administración y Derivación

- [X] T061 [US1] Agregar `ConsultaAreas.listarActivas()`, `ConsultaAreas.bloquearActivas(areaIds)` (`FOR SHARE`, D16) y `ConsultaUsuarios.activosPorArea()` (para el aviso de área sin personal, *propuesta, pendiente de validación*) en `backend/src/modules/administracion/administracion.module.ts` (con su consulta en `backend/src/modules/administracion/infrastructure/postgres-area.repository.ts`)
- [X] T062 [P] [US1] Crear la entidad `Derivacion` con `crear` en `backend/src/modules/derivacion/domain/derivacion.ts`
- [X] T063 [P] [US1] Crear `SituacionExpediente` y `ResumenExpediente` en `backend/src/modules/derivacion/domain/situacion-expediente.ts` y `backend/src/modules/derivacion/domain/resumen-expediente.ts`
- [X] T064 [US1] Crear `PoliticaDerivacion` con las reglas del ingreso en `backend/src/modules/derivacion/domain/politica-derivacion.ts`
- [X] T065 [P] [US1] Crear el repositorio y los puertos (`bloquearExpediente`, expedientes, áreas, personal, archivos, historial y el puerto de firma reservado, D13), en `backend/src/modules/derivacion/domain/` (`derivacion.repository.ts`, `consulta-expedientes.port.ts`, `consulta-areas.port.ts`, `consulta-personal.port.ts`, `archivos.port.ts`, `registro-historial.port.ts`, `solicitud-firma.port.ts`)
- [X] T066 [US1] Implementar el repositorio: `pg_advisory_xact_lock`, operación idempotente, inserción y lectura de la situación (D2), en `backend/src/modules/derivacion/infrastructure/postgres-derivacion.repository.ts`
- [X] T067 [P] [US1] Implementar los adaptadores de Recepción en `backend/src/modules/derivacion/infrastructure/recepcion-expedientes.adapter.ts` y `recepcion-archivos.adapter.ts`
- [X] T068 [P] [US1] Implementar los adaptadores de Administración e Historial en `backend/src/modules/derivacion/infrastructure/administracion-areas.adapter.ts` y `historial.adapter.ts`
- [X] T069 [P] [US1] Implementar `PrepararDerivacionUseCase` (con `personalActivo` para el aviso, *propuesta, pendiente de validación*) en `backend/src/modules/derivacion/application/preparar-derivacion.use-case.ts`
- [X] T070 [P] [US1] Implementar la subida del documento en `backend/src/modules/derivacion/application/subir-documento-derivacion.use-case.ts`
- [X] T071 [US1] Implementar `DerivarExpedienteUseCase` del ingreso en una sola unidad de trabajo (D3), con `data-model.md › derivacion.area_sugerida_id` solo en el ingreso, en `backend/src/modules/derivacion/application/derivar-expediente.use-case.ts` (y su `derivar-expediente.command.ts`)
- [X] T072 [US1] Crear los esquemas HTTP de derivar (`data-model.md › derivacion.indicaciones`, `derivacion.finalidad`) en `backend/src/modules/derivacion/presentation/derivacion.schema.ts`
- [X] T073 [US1] Crear el controlador de preparación, derivar (`Idempotency-Key`) y adjuntos en `backend/src/modules/derivacion/presentation/derivacion.controller.ts`
- [X] T074 [US1] Crear las rutas con `requerirRol` en `backend/src/modules/derivacion/presentation/derivacion.routes.ts`
- [X] T075 [US1] Crear `crearModuloDerivacion` y exportarlo en `backend/src/modules/derivacion/derivacion.module.ts` e `index.ts`
- [X] T076 [US1] Componer: Recepción recibe `accesoDocumentos`, se crea Derivación y se montan sus rutas tras la autenticación, en `backend/src/aplicacion.ts`

### Implementación de la historia 1: interfaz y documentos

- [X] T077 [P] [US1] Cliente HTTP de preparación, derivar y adjuntos en `frontend/src/api/derivacion.ts`
- [X] T078 [P] [US1] Nombres visibles de estados y finalidades **[PENDIENTE]** (D11) en `frontend/src/etiquetas-derivacion.ts`
- [X] T079 [P] [US1] Tipos y parámetros nuevos en `frontend/src/api/recepcion.ts`
- [X] T080 [US1] Crear el diálogo de derivar (un destino) en `frontend/src/componentes/DialogoDerivar.tsx`
- [X] T081 [US1] Pestaña "Por derivar" y acción "Derivar" en `frontend/src/paginas/recepcion/Bandeja.tsx`
- [X] T082 [US1] Ocultar "Descargar" con un texto que lo explica y agregar "Derivar" en `frontend/src/paginas/recepcion/DetalleExpediente.tsx`
- [X] T083 [P] [US1] Agregar la nota fechada en FR-020 y FR-026 y el filtro "por derivar" en `specs/002-recepcion-expedientes/spec.md`
- [X] T084 [P] [US1] Fusionar las 3 rutas modificadas en `specs/002-recepcion-expedientes/contracts/openapi.yaml`
- [X] T085 [P] [US1] Agregar `derivado_en`, `derivado_por`, el disparador y el índice, con referencia a la 003, en `specs/002-recepcion-expedientes/data-model.md`
- [X] T086 [P] [US1] Agregar las notas a los escenarios 14 y 15 en `specs/002-recepcion-expedientes/quickstart.md`

**Punto de control (MVP)**: QS-1 a QS-8 y QS-22 **sin el recorrido** (se verifica en US3). Unitarias, componentes, `typecheck`, `lint` y
`depcruise` en verde. Con Docker: integración y contrato de la 002 y de la 003, y las dos E2E.

**Cierre de la historia 1 (2026-12-08)**: T031 a T086 hechas. Verificadas las unitarias, los
componentes, `typecheck`, `lint` y `depcruise`. **Sin ejecutar**: integración, contrato y E2E
([informe](../../docs/05-evidencias/reportes/003-tdd-historia-1.md)). T061 no tocó
`postgres-area.repository.ts`: bastaron las consultas que ya tenía.

**Hallazgo fuera de las tareas (pendiente de decidir)**: la verificación semanal de documentos de la
002 (`VerificarDocumentosUseCase`) compara `documentos/` solo con `recepcion.documento`, así que
informará como huérfanos los documentos de derivación. Solo informa; no borra nada.
**Resuelto como tarea**: T175 a T182.

---

## Fase 4: Historia de usuario 2 — Bandeja del área y confirmación de recepción (P1)

**Objetivo**: cada área ve lo que le derivaron, abre el expediente y confirma la recepción.

**Prueba independiente**: tras derivar tres expedientes a un área (dos de atención, uno de
conocimiento), su usuario los ve con etiqueta, abre uno, descarga y confirma; otra área no ve nada
(QS-9 a QS-11, QS-24 y QS-25). Usa las derivaciones de la US1.

### Pruebas de la historia 2 (escribir primero; deben fallar)

- [X] T087 [P] [US2] Unitarias de `confirmarRecepcion` (área destino, estados no válidos), en `backend/tests/unit/derivacion/derivacion.test.ts`
- [X] T088 [P] [US2] Unitarias de los casos de uso: confirmar (409 con `estadoActual`), bandeja (FR-015 en true y false), detalle y descargas con y sin derivación vigente; con `Acceso.voucher` en falso el detalle omite el voucher y `sinVoucher` y la descarga del voucher lanza `VOUCHER_SOLO_ATENCION` con `ACCESO_DENEGADO` (research D5), en `backend/tests/unit/derivacion/recepcion-y-bandeja.use-cases.test.ts`
- [X] T089 [P] [US2] Contrato de bandeja, derivación, recepción, detalle para el área (con y sin voucher), descarga de documento (incluido el 403 `VOUCHER_SOLO_ATENCION`) y del documento de derivación, en `backend/tests/contract/derivacion.contract.test.ts`
- [X] T090 [P] [US2] Integración de bandeja (H2-E1, FR-009, FR-010): orden, filtros, búsqueda, vista por defecto, nombre solo en las vigentes, `EXPLAIN` con los índices de D7, en `backend/tests/integration/derivacion/bandeja.test.ts`
- [X] T091 [P] [US2] Integración de recepción y acceso (H2-E2 a E5): consulta y descarga auditadas con `origen: DERIVACION`, otra área 403 con `ACCESO_DENEGADO`, administrador 403, huella alterada (el voucher tiene su propia prueba, T172), en `backend/tests/integration/derivacion/acceso.test.ts`
- [X] T092 [P] [US2] Concurrencia: dos usuarios confirman la misma derivación, en `backend/tests/integration/derivacion/concurrencia.test.ts`
- [X] T093 [P] [US2] Componentes: etiquetas de finalidad y estado, filtros, sin nombre en las cerradas, confirmar y aviso de 409, en `frontend/tests/bandeja-area.test.tsx`
- [X] T172 [P] [US2] Integración del voucher (FR-013, research D5): un área de **atención** ve el voucher y la constancia "recibido sin voucher" y descarga el voucher; un área de **conocimiento** no los ve, la descarga del voucher responde 403 `VOUCHER_SOLO_ATENCION` con `ACCESO_DENEGADO` y sin `DOCUMENTO_DESCARGADO`, y sus demás documentos sí se descargan, en `backend/tests/integration/derivacion/voucher.test.ts`
- [X] T173 [P] [US2] Componentes: el detalle para un área de conocimiento no muestra el voucher ni la constancia; para una de atención, sí, en `frontend/tests/detalle-derivacion.test.tsx`
- [X] T174 [P] [US2] Atomicidad (Principio I): un fallo forzado del historial al confirmar la recepción deja la derivación PENDIENTE_RECEPCION, sin `recibida_en`, en `backend/tests/integration/derivacion/atomicidad.test.ts`
- [X] T094 [US2] E2E de H2: bandeja, abrir, descargar y confirmar; otra área no lo ve, en `e2e/derivacion-bandeja.spec.ts`

### Implementación de la historia 2

- [X] T095 [US2] Agregar `expedientes.resumenesPorIds` (máximo 50), `expedientes.detalleParaPersonal` (sin `claveConsultaHash`), `documentos.descargar` y `archivos.leerVerificado` en `backend/src/modules/recepcion/recepcion.module.ts` (con la consulta por lote en `infrastructure/postgres-expediente.repository.ts`)
- [X] T096 [US2] Agregar `confirmarRecepcion` en `backend/src/modules/derivacion/domain/derivacion.ts`
- [X] T097 [US2] Agregar el `UPDATE` condicional `cambiarEstado`, la bandeja paginada y la búsqueda por id en `backend/src/modules/derivacion/infrastructure/postgres-derivacion.repository.ts`
- [X] T098 [P] [US2] Implementar `ConfirmarRecepcionUseCase` en `backend/src/modules/derivacion/application/confirmar-recepcion.use-case.ts`
- [X] T099 [P] [US2] Implementar `ConsultarBandejaUseCase` (nombres por lote, D7) en `backend/src/modules/derivacion/application/consultar-bandeja.use-case.ts`
- [X] T100 [P] [US2] Implementar `ConsultarDerivacionUseCase` y `ConsultarExpedienteAreaUseCase` (sin los documentos `VOUCHER` ni `sinVoucher` si `Acceso.voucher` es falso, research D5) en `backend/src/modules/derivacion/application/consultar-derivacion.use-case.ts` y `consultar-expediente-area.use-case.ts`
- [X] T101 [P] [US2] Implementar las dos descargas (un documento `VOUCHER` sin `Acceso.voucher` → 403 `VOUCHER_SOLO_ATENCION` y `ACCESO_DENEGADO` en su propia transacción, research D5) en `backend/src/modules/derivacion/application/descargar-documento-area.use-case.ts` y `descargar-documento-derivacion.use-case.ts`
- [X] T102 [US2] Agregar esquemas, controlador y rutas de la historia en `backend/src/modules/derivacion/presentation/` (`derivacion.schema.ts`, `derivacion.controller.ts`, `derivacion.routes.ts`)
- [X] T103 [US2] Agregar bandeja, confirmar, detalle y descargas en `frontend/src/api/derivacion.ts`
- [X] T104 [P] [US2] Crear la etiqueta de finalidad en `frontend/src/componentes/EtiquetaFinalidad.tsx`
- [X] T105 [US2] Crear la bandeja del área en `frontend/src/paginas/derivacion/BandejaArea.tsx`
- [X] T106 [US2] Crear el detalle de la derivación y del expediente para el área (el voucher solo aparece si la API lo entrega) en `frontend/src/paginas/derivacion/DetalleDerivacion.tsx`
- [X] T107 [US2] Agregar las rutas por rol en `frontend/src/rutas.tsx` y los accesos en `frontend/src/paginas/Inicio.tsx`

**Punto de control**: QS-9 a QS-11, QS-24 y QS-25, con la US1 sin regresiones.

**Cierre de la historia 2 (2026-12-08)**: T087 a T107 y T172 a T174 hechas. Verificadas las
unitarias, los componentes, `typecheck`, `lint`, `prettier --check` y `depcruise`. **Sin ejecutar**:
integración, contrato y E2E. Las desviaciones (API de Recepción, códigos 403 nuevos, página máxima
de 50, regla del documento de derivación) están en el
[informe](../../docs/05-evidencias/reportes/003-tdd-historia-2.md).

---

## Fase 5: Historia de usuario 3 — Derivar desde un área o desde Dirección (P1)

**Objetivo**: el área que recibió para atención deriva a otra, su derivación queda DERIVADA, y puede
seguir lo enviado y el recorrido.

**Prueba independiente**: Mesa de Partes → Secretaría Académica → Dirección; las dos derivaciones
sin cambios en sus datos, la primera DERIVADA, Secretaría sin acceso a documentos, recorrido
completo (QS-12 a QS-14). Usa las historias 1 y 2.

### Pruebas de la historia 3 (escribir primero; deben fallar)

- [X] T108 [P] [US3] Unitarias de la política para áreas: atención RECIBIDA habilita; pendiente → `RECEPCION_NO_CONFIRMADA`; conocimiento según FR-016; Dirección sin derivación no; FR-017 en sí y no; cierre DERIVADA solo si se deriva para atención; destino de conocimiento no cierra, en `backend/tests/unit/derivacion/politica-derivacion.test.ts`
- [X] T109 [P] [US3] Unitarias de `cerrarPorDerivacion` y de derivar desde un área (`desdeDerivacionId` propio y ajeno), en `backend/tests/unit/derivacion/derivar-expediente.use-case.test.ts`
- [X] T110 [P] [US3] Contrato de derivar con `desdeDerivacionId`, enviados y recorrido (completo y parcial), en `backend/tests/contract/derivacion.contract.test.ts`
- [X] T111 [P] [US3] Integración (H3-E1 a E7): operación única, datos intactos, DERIVADA, 403 posterior a datos y documentos, en `backend/tests/integration/derivacion/derivar-area.test.ts`
- [X] T112 [P] [US3] Integración de enviados y recorrido (H3-E8, FR-027, FR-031): estado actual con quién y cuándo, sin datos del administrado, recorrido completo para Mesa de Partes y áreas vigentes, parcial para las demás, en `backend/tests/integration/derivacion/enviados-recorrido.test.ts`
- [X] T113 [P] [US3] Concurrencia: dos derivaciones para atención a la vez con FR-017 en no, en `backend/tests/integration/derivacion/concurrencia.test.ts`
- [X] T114 [P] [US3] Componentes: enviados con sus estados y el recorrido, en `frontend/tests/enviados.test.tsx`
- [X] T115 [US3] E2E de H3: Secretaría deriva a Dirección y ve "Enviados", en `e2e/derivacion-bandeja.spec.ts`
- [X] T116 [US3] E2E de FR-026 para un área que ya derivó (403, solo su actuación), en `e2e/derivacion-acceso.spec.ts`

### Implementación de la historia 3

- [X] T117 [US3] Agregar `cerrarPorDerivacion` en `backend/src/modules/derivacion/domain/derivacion.ts`
- [X] T118 [US3] Agregar las reglas de FR-001, FR-016, FR-017 y FR-018 en `backend/src/modules/derivacion/domain/politica-derivacion.ts`
- [X] T119 [US3] Derivar desde un área y cerrar la anterior en `backend/src/modules/derivacion/application/derivar-expediente.use-case.ts`
- [X] T120 [US3] Preparación para un área (`desdeDerivacionId`, `motivoNoPuede`, finalidades) en `backend/src/modules/derivacion/application/preparar-derivacion.use-case.ts`
- [X] T121 [US3] Consultas de enviados y recorrido en `backend/src/modules/derivacion/infrastructure/postgres-derivacion.repository.ts`
- [X] T122 [P] [US3] Implementar `ConsultarEnviadosUseCase` en `backend/src/modules/derivacion/application/consultar-enviados.use-case.ts`
- [X] T123 [P] [US3] Implementar `ConsultarRecorridoUseCase` en `backend/src/modules/derivacion/application/consultar-recorrido.use-case.ts`
- [X] T124 [US3] Agregar esquemas, controlador y rutas de enviados y recorrido en `backend/src/modules/derivacion/presentation/` (`derivacion.schema.ts`, `derivacion.controller.ts`, `derivacion.routes.ts`)
- [X] T125 [US3] Agregar enviados y recorrido en `frontend/src/api/derivacion.ts`
- [X] T126 [P] [US3] Crear el componente del recorrido en `frontend/src/componentes/Recorrido.tsx`
- [X] T127 [US3] Crear la vista de enviados en `frontend/src/paginas/derivacion/Enviados.tsx` y su ruta en `frontend/src/rutas.tsx`
- [X] T128 [US3] Botón "Derivar" y recorrido en `frontend/src/paginas/derivacion/DetalleDerivacion.tsx`
- [X] T129 [US3] Mostrar el recorrido en `frontend/src/paginas/recepcion/DetalleExpediente.tsx`

**Punto de control**: QS-12 a QS-14, con US1 y US2 sin regresiones. Aquí terminan las historias P1.

---

## Fase 6: Historia de usuario 4 — Devolver una derivación (P2)

**Objetivo**: el área destino devuelve con motivo; Mesa de Partes vuelve a derivar lo devuelto.

**Prueba independiente**: derivar, devolver sin confirmar con motivo y comprobar la original
DEVUELTA, la inversa pendiente en la bandeja de origen y el nuevo ciclo de Mesa de Partes (QS-15 a
QS-19 y QS-23). Usa las historias 1 y 2.

### Pruebas de la historia 4 (escribir primero; deben fallar)

- [X] T130 [P] [US4] Unitarias de `devolver`: vigente, motivo obligatorio, inversa con la misma finalidad y `devuelveId`, Mesa de Partes no devuelve, en `backend/tests/unit/derivacion/derivacion.test.ts`
- [X] T131 [P] [US4] Unitarias de `DevolverDerivacionUseCase` (origen inactivo → `AREA_INACTIVA`, idempotencia) y de volver a derivar una devolución recibida (cierra como DERIVADA con cualquier finalidad; sugiere otra vez el área), en `backend/tests/unit/derivacion/devolver-derivacion.use-case.test.ts`
- [X] T132 [P] [US4] Contrato de la devolución (201, 200, 400, 403, 409, 428), en `backend/tests/contract/derivacion.contract.test.ts`
- [X] T133 [P] [US4] Integración (H4-E1 a E6): una sola operación, sin límite, el expediente no cambia, acceso del que devuelve cortado y del que recibe restablecido, Mesa de Partes descarga con devolución vigente, en `backend/tests/integration/derivacion/devolucion.test.ts`
- [X] T134 [P] [US4] Concurrencia (confirmar contra devolver; dos devoluciones; desactivar el área de origen contra devolver hacia ella: nunca queda una devolución pendiente hacia un área desactivada) en `backend/tests/integration/derivacion/concurrencia.test.ts`
- [X] T135 [P] [US4] Atomicidad: un fallo del historial al devolver no deja cierre ni derivación nueva, en `backend/tests/integration/derivacion/atomicidad.test.ts`
- [X] T136 [P] [US4] Componentes: `DialogoDevolver` con motivo obligatorio y sin "Devolver" para Mesa de Partes, en `frontend/tests/devolver.test.tsx`
- [X] T137 [US4] E2E de H4: devolver, recibir en Mesa de Partes, descargar y volver a derivar, en `e2e/derivacion-devolucion.spec.ts`

### Implementación de la historia 4

- [X] T138 [US4] Agregar `devolver` en `backend/src/modules/derivacion/domain/derivacion.ts`
- [X] T139 [US4] Agregar `MESA_PARTES_NO_DEVUELVE` y la derivación desde una devolución (FR-001.3, FR-018) en `backend/src/modules/derivacion/domain/politica-derivacion.ts`
- [X] T140 [US4] Implementar `DevolverDerivacionUseCase` en una sola unidad de trabajo, comprobando el área de origen con `bloquearActivas`, en `backend/src/modules/derivacion/application/devolver-derivacion.use-case.ts`
- [X] T141 [US4] Volver a derivar una devolución y su preparación en `backend/src/modules/derivacion/application/derivar-expediente.use-case.ts` y `preparar-derivacion.use-case.ts`
- [X] T142 [US4] Agregar las devoluciones recibidas a la vista por defecto de Mesa de Partes (FR-010) en `backend/src/modules/derivacion/infrastructure/postgres-derivacion.repository.ts`
- [X] T143 [US4] Agregar esquema, controlador y ruta de la devolución en `backend/src/modules/derivacion/presentation/` (`derivacion.schema.ts`, `derivacion.controller.ts`, `derivacion.routes.ts`)
- [X] T144 [US4] Agregar devolver en `frontend/src/api/derivacion.ts`
- [X] T145 [P] [US4] Crear `frontend/src/componentes/DialogoDevolver.tsx`
- [X] T146 [US4] Botón "Devolver" (oculto para Mesa de Partes) y etiqueta "Devolución" en `frontend/src/paginas/derivacion/DetalleDerivacion.tsx` y `BandejaArea.tsx`

**Punto de control**: QS-15 a QS-19 y QS-23, sin regresiones.

---

## Fase 7: Historia de usuario 5 — Derivar a varias áreas (P3) ✂️ RECORTABLE — DIFERIDA

> **DIFERIDA (2026-12-09).** Decisión del responsable: no se implementa en esta entrega. Motivo: es
> P3, ya estaba marcada como recortable y el flujo principal no depende de ella. Las tareas T147 a
> T153 se **conservan sin borrar y sin marcar**: quedan como trabajo futuro. Consecuencias: FR-017,
> FR-023 y FR-024 sin implementar; QS-20 y la segunda mitad de QS-21 sin validar (ver
> `validacion.md`).

> **Se puede recortar completa si falta tiempo.** Sin ella el sistema sigue entero: cualquier
> expediente se deriva a un área y un intento con varios destinos responde 409
> `DERIVACION_MULTIPLE_NO_PERMITIDA` (T064). Si se recorta, se anota en `validacion.md` (T163),
> QS-20 y QS-21 quedan sin validar y FR-023 y FR-024 quedan pendientes.

**Prueba independiente**: derivar un oficio a tres áreas (una de atención, dos de conocimiento) y
que una de conocimiento lo devuelva sin afectar a las otras (QS-20 y QS-21). Usa las historias 1, 2
y 4.

### Pruebas de la historia 5 (escribir primero; deben fallar)

- [ ] T147 [P] [US5] Unitarias: varios destinos solo para las clases de `DERIVACION_CLASES_COMUNICACION`, área repetida, dos de atención con FR-017 en no y en sí, en `backend/tests/unit/derivacion/politica-derivacion.test.ts`
- [ ] T148 [P] [US5] Integración (H5-E1 a E4): todas o ninguna, un evento por destino, un documento por operación, independencia al devolver, en `backend/tests/integration/derivacion/multiple.test.ts`
- [ ] T149 [P] [US5] Componentes: agregar destinos solo si se admiten, finalidad e indicaciones por destino, en `frontend/tests/derivar.test.tsx`
- [ ] T150 [US5] E2E de H5 en `e2e/derivacion-multiple.spec.ts`

### Implementación de la historia 5

- [ ] T151 [US5] Admitir varios destinos según FR-024 y FR-017 en `backend/src/modules/derivacion/domain/politica-derivacion.ts`
- [ ] T152 [US5] Crear una derivación por destino y devolver `admiteVariosDestinos` en `backend/src/modules/derivacion/application/derivar-expediente.use-case.ts` y `preparar-derivacion.use-case.ts`
- [ ] T153 [US5] Lista de destinos en `frontend/src/componentes/DialogoDerivar.tsx`

**Punto de control**: QS-20 y QS-21, sin regresiones.

---

## Fase 8: Pulido y aspectos transversales

### Correcciones de cierre (hallazgos de 001, 002 y 003)

**(a) Verificación semanal de documentos de la 002 y documentos de derivación.** La verificación
solo compara `documentos/` con `recepcion.documento`, así que informa como huérfanos los archivos de
`derivacion.documento_derivacion`. Se corrige con un puerto **declarado por Recepción (el
consumidor)** y entregado por Derivación, inyectado en `aplicacion.ts` (ADR-015), sin que Recepción
importe Derivación (sin ciclos). **T175 amplía el comportamiento** de la verificación (también
comprueba la huella de esos documentos): se aplica solo con la modificación a `spec.md` aprobada.

- [X] T175 [US-cierre] Con la modificación aprobada: agregar **FR-033** a `specs/003-derivacion-expedientes/spec.md` (la verificación de documentos de la 002 también comprueba la huella de los documentos de derivación y no los informa como huérfanos) y una nota fechada en FR-009 de `specs/002-recepcion-expedientes/spec.md`
- [X] T176 [P] Prueba de integración **con base real** de la verificación de documentos: un documento de derivación con su fila no es huérfano; uno con la huella alterada o sin archivo se informa como alterado o faltante; un archivo sin fila sigue siendo huérfano; nada se borra, en `backend/tests/integration/recepcion/verificar-documentos-derivacion.test.ts`
- [X] T177 [P] Unitarias de `VerificarDocumentosUseCase` con un doble del puerto nuevo: une las rutas de ambos orígenes y mantiene los resultados de antes cuando el puerto no devuelve nada, en `backend/tests/unit/recepcion/bandeja.use-cases.test.ts`
- [X] T178 Crear el puerto `DocumentosExternos` (`todosLosDocumentos(): { ruta, sha256 }[]`), declarado por Recepción, en `backend/src/modules/recepcion/domain/documentos-externos.port.ts`
- [X] T179 Recibir el puerto como dependencia **obligatoria** (sin valor por defecto) y sumar sus rutas a las de `todosLosDocumentos()` en `backend/src/modules/recepcion/application/verificar-documentos.use-case.ts` y `backend/src/modules/recepcion/recepcion.module.ts`, y pasarlo en los constructores existentes de Recepción (scripts y pruebas, igual que T169 a T171)
- [X] T180 Implementar `crearConsultaDocumentos(pool)` (lee `documento_derivacion` solo para la verificación, con el rol de la aplicación) y exportarla en `backend/src/modules/derivacion/infrastructure/postgres-consulta-documentos.ts` y `backend/src/modules/derivacion/index.ts`
- [X] T181 Crear `crearConsultaDocumentos(pool)` antes de los módulos e inyectarla en Recepción, en `backend/src/aplicacion.ts` (después de T076); comprobar `depcruise` con `sin-ciclos`
- [X] T182 [P] Documentar el puerto nuevo (Recepción lo declara, Derivación lo entrega, inyección en `aplicacion.ts`) en el párrafo de ADR-015 de `docs/03-diseño-de-software/diseño-interno-de-modulos.md` y en las relaciones de `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`; verificar que el ADR-015 de `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` sigue aprobado (T001b y T001c ya hechas)

**(b) Prueba de la 002 que colisiona a veces.**

- [X] T183 [P] Reproducir primero la colisión de `verificacion_token_unico` (dos solicitudes insertadas con el mismo `token_hash`) y corregir `backend/tests/integration/recepcion/limpiar-temporales.test.ts` para que cada solicitud use un `token_hash` único con `randomUUID` (el ayudante de la línea 61 en adelante); repetir la prueba 20 veces seguidas sin fallo (**Docker**: no lo ejecuta Claude)

**(c) Carrera de la ficha de usuario (001).** En `frontend/src/paginas/usuarios/Formulario.tsx:194-200`,
`mostrar()` reescribe nombre, rol y área tras guardar solo uno de ellos, y pisa lo que la persona
ya editó en los otros. Las fichas de áreas y de tipos de trámite tienen el mismo patrón.

- [X] T184 [P] Pruebas de componente: tras guardar el nombre (o cambiar el estado) no se pisa el rol ni el área que la persona ya cambió, y al revés; el valor guardado sí se refleja; "Recargar" tras un 412 sí descarta lo editado; mismo caso en las fichas de áreas y de tipos de trámite, en `frontend/tests/usuarios-formulario.test.tsx`, `frontend/tests/areas-formulario.test.tsx` y `frontend/tests/tipos-tramite-formulario.test.tsx`
- [X] T185 `mostrar()` conserva los campos que la persona editó y solo actualiza los guardados (`usuario`, `etag` y los campos de la acción); la recarga explícita sigue reemplazándolo todo, en `frontend/src/paginas/usuarios/Formulario.tsx`, `frontend/src/paginas/areas/Formulario.tsx` y `frontend/src/paginas/tipos-tramite/Formulario.tsx`

### Rendimiento (SC-008)

- [X] T154 [P] Sembrar también usuarios de área y de Dirección (10 operadores, 15 de área, 5 de Dirección), con su prueba en `backend/tests/unit/administracion/sembrar-usuarios-perf.use-case.test.ts`, en `backend/src/modules/administracion/application/sembrar-usuarios-perf.use-case.ts` y `backend/scripts/sembrar-usuarios-perf.ts`
- [X] T155 [P] Precargar al menos 5 000 expedientes y 10 000 derivaciones **solo para la base de rendimiento**: por SQL con el rol `postgres`, **sin eventos**; documentar en el encabezado que la verificación de integridad del historial no se evalúa en esa base, en `perf/precargar-derivacion.sql`
- [X] T156 [P] Crear la prueba: 30 usuarios que listan la bandeja, derivan, confirman y devuelven sobre expedientes propios; umbral p(95) ≤ 2000 ms y 0 % de errores; los 409 esperados aparte, en `perf/derivacion.k6.js`
- [X] T157 Agregar la precarga y el paso de k6 al job `rendimiento` en `.github/workflows/ci.yml`
- [X] T186 [P] Incluir en `perf/derivacion.k6.js` la descarga del voucher (QS-25, research D5): un área de atención recibe 200 y una de conocimiento recibe 403 `VOUCHER_SOLO_ATENCION`, contado aparte con `esperado:403` y fuera del 0 % de errores; sin esta regla el escenario no se mide bajo carga

### Documentación, seguridad y validación

- [X] T158 [P] Explicar las `DERIVACION_*` (valores iniciales, pendientes y que `EXIGE_DOCUMENTOS_COMPLETOS=true` impide arrancar), las bandejas y la restricción de descarga de Mesa de Partes, en `README.md`
- [X] T159 [P] Contrastar el diseño con el código y corregir diferencias en `docs/03-diseño-de-software/diseño-interno-de-modulos.md`
- [X] T160 [P] Contrastar componentes, relaciones y clases con el código en `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`, `Nivel4-DiagramadeCodigo.md` y `docs/02-arquitectura-software/componentes-arquitectonicos.md`
- [X] T161 [P] Revisión de seguridad con evidencia por punto: acceso por expediente en cada ruta, denegaciones auditadas, CSRF, roles, inmutabilidad, documento de derivación, eventos y registros sin datos personales, `npm audit`; lo no comprobado queda `[ ]` con su motivo, en `specs/003-derivacion-expedientes/checklists/seguridad.md`
- [X] T187 [P] Reunir todo lo **[PENDIENTE]** de la 003 para el instituto (FR-015, FR-016, FR-017, FR-030, D8, D11, D16, aviso de área sin personal, RN-04, plazos, docentes) con la decisión que se necesita, el valor inicial y qué se rompe si cambia, en `docs/05-evidencias/reportes/003-pendientes-instituto.md`
- [X] T188 Pasada final de análisis (`/speckit-analyze`) sobre spec, plan y tasks, con T175 a T189 incluidas, en `docs/05-evidencias/reportes/003-analyze-pasada-3.md`
- [X] T162 Ejecutar `typecheck`, `lint`, `prettier --check`, `depcruise`, unitarias y componentes en `backend/`, `frontend/` y `e2e/`, y anotar los resultados en `specs/003-derivacion-expedientes/validacion.md`
- [X] T163 Registrar en `specs/003-derivacion-expedientes/validacion.md` cada escenario QS-1 a QS-25 y la regresión de la 002 (quickstart §4): cómo se comprobó (prueba que lo cubre o paso manual), resultado y lo pendiente
- [X] T164 [P] Actualizar los criterios 2, 4, 5, 6 y 13 y el registro cronológico, solo con resultados realmente obtenidos, en `docs/05-evidencias/README.md`
- [X] T189 Informe de cierre del pulido (qué se verificó, qué quedó sin ejecutar por falta de Docker o k6, desviaciones), como los de las fases anteriores, en `docs/05-evidencias/reportes/003-tdd-pulido.md`

### Segundo cierre (2026-12-09, tras la pasada 3 del análisis)

- [X] T190 [P] Marcar la historia 5 como **DIFERIDA** (P3, recortable, el flujo principal no depende de ella) en `spec.md`, `plan.md` y `tasks.md` sin borrar su texto, y quitarla del `quickstart.md` como escenario disponible (QS-20 y la segunda mitad de QS-21)
- [X] T191 [P] Corregir la nota vieja "Estado tras la historia 1" y la interfaz `DependenciasDerivacion` en `specs/003-derivacion-expedientes/contracts/api-publica-modulos.md`
- [X] T192 [P] Comprobar el límite de longitud del motivo de la devolución: ya existe en el backend (esquema, entidad y contrato, 2000) y en el formulario (`maxLength`); se agrega solo la prueba de componentes del `maxLength`
- [X] T193 Aviso visible en `frontend/src/componentes/DialogoDevolver.tsx` ("No escriba datos personales: este texto queda en el historial."), con su prueba de componentes escrita antes (vista fallar) en `frontend/tests/devolver.test.tsx`
- [X] T194 [P] Registrar el riesgo aceptado del texto libre del motivo en `specs/003-derivacion-expedientes/checklists/seguridad.md`
- [X] T195 [P] Prueba de CSRF en las rutas de escritura de derivación: unitaria `backend/tests/unit/derivacion/csrf-rutas.test.ts` e integración en `backend/tests/integration/derivacion/seguridad.test.ts` (esta, sin ejecutar)
- [X] T196 [P] Prueba de que los eventos de derivación no llevan datos personales: unitaria `backend/tests/unit/derivacion/eventos-sin-datos-personales.test.ts` e integración en `seguridad.test.ts` (sin ejecutar)
- [X] T197 [P] Prueba de FR-008 (derivar no altera lo presentado) en `backend/tests/integration/derivacion/seguridad.test.ts` (sin ejecutar)
- [X] T198 [P] Informe `docs/05-evidencias/reportes/003-tdd-seguridad-y-diferida.md`: para qué se lee `clasesComunicacion` y por qué nada la usa (no se elimina), y el origen real de las moderadas de `npm audit`

### Tareas manuales (las hace el responsable)

- [X] T165 [MANUAL] Con Docker: ejecutar integración, contrato y E2E (o revisar la CI), levantar el sistema y recorrer QS-1 a QS-25; entregar los resultados para `specs/003-derivacion-expedientes/validacion.md`
  - *Hecha (2026-12-09):* corrida automática (integración, contrato y E2E en verde) y recorrido manual de los escenarios registrados en `validacion.md`.
- [ ] T166 [MANUAL] Ejecutar k6 (la prueba de la 003 y las dos de la 002) y anotar p95 y errores en `specs/003-derivacion-expedientes/resultados-rendimiento.md`
- [ ] T167 [MANUAL] SC-001 (10 derivaciones cronometradas) y SC-002 (prueba con personal de nivel básico), anotados en `specs/003-derivacion-expedientes/validacion.md`
  - *Avance (2026-12-09):* SC-001 **hecha** (CUMPLE, 10 mediciones, ver `validacion.md`); SC-002 **pendiente** (prueba con personal de nivel básico).
- [ ] T168 [MANUAL] **Regenerar fuera de Claude Code** los diagramas `img/clases-modulo-derivacion.drawio.svg`, `img/secuencia-derivar-expediente.drawio.svg` e `img/componentes-arquitectonicos.drawio.svg` según el texto de `docs/04-modelo-c4/`: cuatro estados, `Finalidad`, `PoliticaDerivacion`, `ConsultaAcceso`, bloqueo y revisión en la secuencia, devolución y los puertos inyectados desde Recepción y Administración

---

## Dependencias y orden de ejecución

### Entre fases

```text
Fase 1 → Fase 2 → US1 → US2 → US3 → US4 → US5 (recortable) → Pulido
```

- La Fase 2 bloquea todas las historias.
- US2 necesita derivaciones creadas por US1. US3 y US4 necesitan US1 y US2. US3 y US4 no dependen
  entre sí, pero comparten archivos: se hacen en orden de prioridad.
- US5 necesita US1; su prueba independiente usa además US2 y US4.
- Cada historia se verifica por separado en su punto de control.

### Dentro de cada fase

Pruebas (deben fallar) → dominio → infraestructura → casos de uso → presentación → interfaz.

### Archivos que tocan varias tareas (no son paralelas entre sí)

- `backend/src/aplicacion.ts`: T027, T076, T181.
- `recepcion/recepcion.module.ts` y `verificar-documentos.use-case.ts`: T179 (además de T059, T095).
- `backend/openapi/openapi.yaml`: T004, T029, T052.
- `derivacion/domain/derivacion.ts`: T062, T096, T117, T138.
- `derivacion/domain/politica-derivacion.ts`: T064, T118, T139, T151.
- `derivacion/application/derivar-expediente.use-case.ts`: T071, T119, T141, T152.
- `derivacion/infrastructure/postgres-derivacion.repository.ts`: T066, T097, T121, T142.
- `derivacion/presentation/*`: T072–T074, T102, T124, T143.
- `recepcion/recepcion.module.ts`: T059, T095.
- `administracion/administracion.module.ts`: T026, T061.
- `backend/src/aplicacion.ts` y los constructores de Administración: T027, T169–T171 (en ese orden, después de T026).
- Pruebas compartidas: `atomicidad.test.ts` (T042, T135, T174), `concurrencia.test.ts` (T041, T092, T113, T134) y
  `derivacion.contract.test.ts` (T039, T089, T110, T132).

### Oportunidades de paralelismo

Las tareas [P] de pruebas de una misma fase; en la Fase 2, las dos migraciones y los tipos del
dominio; en cada historia, los casos de uso de consulta; en el pulido, rendimiento y documentos.

## Ejemplo de paralelismo: historia 1

```text
Pruebas a la vez:   T031, T032, T034, T036, T037, T038, T044
Implementación:     T049, T053–T056 (002)  y  T062, T063, T065 (dominio de derivación)
```

## Estrategia de implementación

1. **MVP**: Fases 1 a 3. El operador deriva y Mesa de Partes ya cumple FR-026.
2. **P1 completo**: Fases 4 y 5. El expediente circula entre áreas con constancia de recepción.
   **El MVP solo no es entregable a las áreas**: sin la bandeja nadie recibe lo derivado.
3. **P2**: Fase 6 (devoluciones).
4. **P3**: Fase 7, si queda tiempo.
5. Pulido y tareas manuales.

## Notas

- Sin commit salvo que se pida.
- Los IDs no se renumeran. T001 se dividió en T001a a T001c, y lo agregado tras la pasada 1 del
  análisis (`docs/05-evidencias/reportes/003-analyze-pasada-1.md`) va de T169 a T174, ubicado en
  la fase donde se ejecuta. T175 a T189 (cierre, 2026-12-09) se ubican en la Fase 8; su orden de
  ejecución es: T175 (con la spec aprobada) → T176, T177 → T178 → T179, T180 → T181 → T182;
  T183; T184 → T185; T154 a T157 y T186; T187; T159 a T161 y T188; T162, T163, T189, T164; manuales.
  T190 a T198 (segundo cierre, 2026-12-09) están en la Fase 8. Lo que agregue otra pasada va de T199 en adelante.
- **Desactivar áreas (research D16, [PENDIENTE] de validación)**: solo bloquean las derivaciones
  que requieren acción (PENDIENTE_RECEPCION, o RECIBIDA de ATENCION). Una de conocimiento ya
  recibida no bloquea, pero sigue vigente para el acceso (FR-026). Las de atención recibidas siguen
  bloqueando hasta que se devuelvan o se deriven; en la 005 se cerrarán al responder.
