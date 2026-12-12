# Análisis de coherencia · 007 Reportes mínimos de expedientes

**Fecha**: 2026-12-12 · **Rama**: `007-reportes-minimos` · **Modo**: solo lectura (no se corrigió ningún archivo de la spec, el plan, los ADR ni `tasks.md`; este informe es lo único que se escribió)
**Artefactos leídos**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/openapi.yaml`, `contracts/api-publica-modulos.md`, `adr/ADR-018` a `ADR-022`, `tasks.md` (86 tareas) y la constitución (`.specify/memory/constitution.md`).
**Hechos de código verificados leyendo** (sin ejecutar nada): `consulta/domain/estado-publico.ts`, `shared/errores.ts`, `shared/http/sesion.ts`, `scripts/sembrar-usuarios-perf.ts` y `perf/credenciales.json`, `package.json` de `backend/` y `frontend/`, `specs/005-…/{plan,data-model,tasks}.md`.
**No se ejecutó**: ninguna prueba, Docker, k6 ni comando de verificación. No existe `.specify/extensions.yml`: no hay hooks.

Las referencias `archivo:Lnn` son líneas del estado actual de los archivos.

## 1. Resumen

| Severidad | Hallazgos |
|---|---|
| **Crítica** | 1 |
| **Alta** | 6 |
| **Media** | 12 |
| **Baja** | 9 |
| **Total** | **28** |

**Cobertura de requisitos**: 30 elementos (22 FR + 8 SC); los 30 tienen al menos una tarea (100 %). Tres FR tienen cobertura **parcial** (FR-002, FR-016, FR-021; ver G03, G14 y G15).
**Pruebas obligatorias**: T008 cubre lo que dice. T017, T025, T026 y T067 tienen defectos (G05, G02, G04, G03). **T025 y T026 además citan el criterio de éxito equivocado** (G02).

## 2. Hallazgos críticos y altos

### Críticos

**G01 · Constitución · CRÍTICA · Principio VIII y «Flujo de Desarrollo»**
- **Dónde**: `plan.md:L143-152` y `L110`; `tasks.md` T071 (`L268`) y T072 a T075 (Fase 5); constitución `L136-137` y `L176-178`.
- **Qué**: la constitución dice que la documentación de arquitectura «DEBE actualizarse en cada plan, no al final» y que el flujo exige «plan (con … C4 y ADR actualizados)». Los ADR sí se registraron en `docs/01-…/07-decisiones-arquitectonicas.md`, pero el **C4 nivel 3** (la excepción aprobada a la regla 3 y su riesgo, condición 1 de A) se deja para **T071, en la última fase**, y el plan no registra ese aplazamiento en «Seguimiento de complejidad» (en la 005 sí lo hizo con T116). Hoy el C4 sigue diciendo «nadie lee tablas ajenas» sin la excepción.
- **Matiz**: el daño real es bajo (los ADR ya están registrados y la tarea existe). Se clasifica crítica porque la constitución es innegociable para este análisis.
- **Acción**: o bien (a) actualizar `Nivel3-Diagrama-de-Componentes.md` **antes** de implementar y mover T071 al inicio de la Fase 1, o bien (b) registrar el aplazamiento como excepción en «Seguimiento de complejidad» del plan, con la misma regla que la 005 (cerrar T071 **antes de integrar el PR**). Recomendado (a): es una tarea pequeña y es lo que el responsable pidió documentar (A.1).

### Altas

**G02 · Inconsistencia · ALTA · Criterios de éxito mal citados en las tareas**
- **Dónde**: `tasks.md` T015 (`L111`, «SC-003»), T025 (`L144`, «SC-004»), T026 (`L145`, «SC-006»), cabeceras `L137` (Fase 2: «SC-004, SC-006») y `L175` (Fase 3: «SC-003, SC-007»); spec `L270-285`.
- **Qué**: en la spec, SC-003 = alcance por área, SC-004 = Administrador sin datos, SC-005 = huso de Lima, SC-006 = periodo sin datos, SC-007 = PDF sin auditoría. Las tareas usan una numeración corrida: T015 (huso) dice SC-003 y debería ser **SC-005**; T025 (alcance) dice SC-004 y debería ser **SC-003**; T026 (Administrador) dice SC-006 y debería ser **SC-004**; la Fase 2 debería citar SC-003 y SC-004; la Fase 3 debería citar SC-001, SC-006 y SC-008 (SC-003 y SC-007 no son suyos). `quickstart.md:L117-118` sí usa la numeración correcta.
- **Efecto**: T080 construye la tabla SC → prueba a partir de estas citas; saldría mal, y dos de las pruebas obligatorias apuntan al criterio equivocado.
- **Acción**: corregir las seis citas en `tasks.md`.

**G03 · Cobertura · ALTA · La prueba obligatoria del 503 (T067) no se puede ejecutar sin Docker y está subespecificada**
- **Dónde**: `tasks.md` T067 (`L249`), T062 (`L241`), T063 (`L242`), T054; ADR-022 `L78-81` y `L93-95`; quickstart `L72-74`.
- **Qué**:
  1. Condición E: «prueba de historial caído que devuelve 503». T067 es **integración [MANUAL]** (Docker) y dice «puerto `RegistroHistorial` que falla, **o** tabla de historial no disponible»: no define cómo se simula, y son dos pruebas distintas.
  2. T062 (el caso de uso que ordena evento → PDF) **no tiene prueba unitaria previa**; el orden «evento antes del PDF» y «si falla, el generador no se llama» solo se comprueba en T067, después de implementar (viola «tests first»).
  3. T063 mezcla «escribir primero y luego implementar» en una tarea.
- **Efecto**: Claude no puede verificar el 503 (SC-007) en su ciclo; hasta la primera corrida con Docker no hay evidencia.
- **Acción**: añadir antes de T062 una prueba unitaria `generar-informe.use-case.test.ts` con `RegistroHistorial` y `GeneradorInformeReporte` falsos (registra primero; si rechaza, el generador **no** se llama y se propaga el error) y una prueba HTTP con dependencias falsas que compruebe 503 `AUDITORIA_NO_DISPONIBLE` sin PDF (corre en el proyecto `unit`). Dejar T067 como confirmación con la base real y fijar **un** mecanismo de simulación.

**G04 · Inconsistencia · ALTA · Acoplamiento entre la Fase 3 y la Fase 4: el recorte «limpio» no lo es**
- **Dónde**: `tasks.md` `L217-221` (texto del recorte), T038 (`L181`), T040, T050, T063 a T066, T068; `plan.md:L188-192`; `api-publica-modulos.md:L60-61`; spec FR-021.
- **Qué**:
  1. T038 (Fase 3, historia 1) incluye el caso «botón de PDF solo para el Operador», que **no puede pasar** hasta T064 (Fase 4). T040 y T050 lo salvan con «salvo el caso del botón»: si se corta la Fase 4, queda una prueba en rojo (o saltada sin anotar) en la fase MVP.
  2. El texto del recorte afirma que ningún archivo de las Fases 1 a 3 cambia salvo `aplicacion.ts` y `openapi.yaml`, y cita T062/T061; es **falso**: T063 edita `reportes.controller.ts` y `reportes.routes.ts` (de T031), T064 edita `Reporte.tsx`, `api/reportes.ts` y `Reporte.test.tsx`, T065 y T068 amplían `e2e/reportes.spec.ts` y `reportes.contract.test.ts`, T066 edita `perf/reportes.k6.js`, y T063 cambia `DependenciasReportes` (se añaden `historial` e `institucion`), contra `api-publica-modulos.md:L60-61` («el resto de la interfaz no cambia»). El cableado de `aplicacion.ts` está en T063, no en T062.
- **Efecto**: la regla del responsable («la última fase, recortable sin romper lo anterior») no está garantizada por la estructura de archivos.
- **Acción**: mover el caso del botón de T038 a la Fase 4 (o dejarlo como `it.todo`); separar los archivos del informe (controlador y rutas del informe, componente `BotonInforme.tsx`, `e2e/reportes-informe.spec.ts`, contrato del informe en su propio archivo, fragmento del k6 activable); hacer opcionales `historial` e `institucion` desde la Fase 2; corregir el texto del recorte con los números de tarea reales.

**G05 · Cobertura · ALTA · T017 debilita la prueba obligatoria de ADR-018**
- **Dónde**: `tasks.md` T017 (`L113`); ADR-018 `L44-46` y `L79-80`; quickstart `L33-44`.
- **Qué**: ADR-018 exige «expedientes reales en los cuatro estados **con los casos de uso existentes**»; T017 admite «casos de uso **o INSERT coherente**». Con INSERT directo, la clave de consulta (hash Argon2id) y los contadores de intentos de la 005 (ADR-016/017) obligan a fabricar datos que el sistema real no produce, y un INSERT «coherente» puede coincidir con la regla de `reportes` sin probar la de la consulta pública. Tampoco dice cómo se evitan los límites de intentos por origen en la propia prueba.
- **Acción**: fijar en T017 que se crean por los casos de uso reales (registrar → derivar → responder → archivar, como E1 a E4 del quickstart) y que se declara cómo se manejan los límites de intentos; sumar E6 (archivado sin derivación).

**G06 · Citas al modelo · ALTA · Campos con restricciones sin cita explícita `data-model.md › Entidad.campo`**
- **Dónde**: `tasks.md` T007, T009, T012, T019, T020, T028, T029, T052, T053, T058, T059, T062; `data-model.md:L85-138`.
- **Qué**: las tareas citan la entidad completa («según `data-model.md › Periodo`», «`› Alcance`»), no el campo. Los campos restringidos que quedan sin una cita explícita se listan en la tabla de la sección 4.
- **Acción**: añadir las citas de campo (ver tabla) en las tareas que los implementan.

**G07 · Dependencias · ALTA · La migración 013/014 puede colisionar con la fase 5 de la 005 por orden de trabajo**
- **Dónde**: `tasks.md` T047 a T049 (`L193-195`); `specs/005-…/tasks.md` T118 y T124 (sin marcar, `L271` y `L280`); `plan.md:L133`; ADR-020 `L79-81`; `migraciones.ts:33` (`checkOrder: true`).
- **Qué**: la 005 tiene sin hacer su migración `013_conformidad.sql` y el mismo plazo (15 de diciembre). La decisión del índice de la 007 (T047) llega **al final de la Fase 3**, tras medir con k6. Si alguien implementa T124 de la 005 como `013` antes de T047, y luego la 007 necesita su índice como 013, hay un choque de número que `checkOrder` solo detecta tarde (al migrar). Nada en `tasks.md` frena a la 005 ni avisa de la espera.
- **Acción**: añadir a T047 una puerta explícita «antes de implementar T118/T124 de la 005, comprobar con `ls backend/migrations`; si la 013 de la 005 ya existe, el índice de la 007 pasa a 014 o se descarta», o decidir ahora (con la medición disponible) quién usa qué número. Reflejarlo en la 005 solo cuando se escriba la 013 de la 007 (T049).

## 3. Hallazgos medios

| ID | Categoría | Dónde | Hallazgo | Acción propuesta |
|---|---|---|---|---|
| G08 | Inconsistencia | spec `L82-83` (H1-E4) vs `openapi.yaml:L51-53`, `tasks.md` T038 (`L181`), ADR/aprobación F | La spec dice que con un estado elegido «el reporte muestra **solo** el conteo de ese estado, junto con el total»; la decisión F y el contrato dicen que la respuesta trae siempre los 4 estados y la pantalla **destaca** ese estado. T038 habla de «resaltar sin ocultar». Son comportamientos distintos de pantalla. | Alinear el escenario H1-E4 con F («destaca el estado elegido y muestra el total; los demás siguen visibles») o decidir que la pantalla oculta los demás; en ambos casos reescribir T038 y T040 con el mismo texto. Requiere una aclaración a la spec (no la hago sin aprobación). |
| G09 | Inconsistencia | `openapi.yaml:L94`; `shared/errores.ts:L58`; `tasks.md` T024 | El contrato documenta el código `DATOS_INVALIDOS`; el sistema usa `ENTRADA_INVALIDA` (no existe `DATOS_INVALIDOS` en `backend/src`). T024 usa `ENTRADA_INVALIDA`. | Corregir el contrato a `ENTRADA_INVALIDA` antes de fusionarlo en T033. |
| G10 | Inconsistencia | `tasks.md` T044 (`L190`) vs ADR-020 `L67-69` y quickstart `L90-91` | ADR-020 y el quickstart piden que la prueba de plan **falle** si hay `Seq Scan` sobre `derivacion.derivacion` o `respuestas.respuesta` (sobre `recepcion.expediente` solo informa). T044 solo «registra (no asume)». | Añadir a T044 la aserción de fallo sobre esas dos tablas y cubrir también el caso de área. |
| G11 | Inconsistencia | `plan.md:L174-180` y `L188-192` vs `tasks.md` fases | El plan tiene 5 fases (0 a 4) con el PDF en la «fase 3» y el catálogo del historial y la composición en `aplicacion.ts` en la «fase 0»; las tareas tienen 5 fases (1 a 5) con el PDF en la 4, el catálogo en T053 y la composición en T032 (Fase 2). Hay además referencias sueltas a «fase 3/4» (ver G22). | Añadir al plan una tabla de equivalencia «fase del plan → fase de tareas» o renumerar. |
| G12 | Inconsistencia | `plan.md:L233-252` vs `tasks.md` T012, T020, T029, T059 | Archivos distintos: el plan nombra `lectura-de-conteos.port.ts`, `nombres-de-areas.port.ts`, `registro-historial.port.ts`, `generador-informe.port.ts`, `alcance.ts`, `reportes.schema.ts`; las tareas usan `domain/puertos.ts`, `domain/alcance-tipos.ts`, `domain/informe-lineas.ts`, `reportes.schemas.ts`. Además `Alcance` se declara en T012 (mínimo), T020 (`alcance-tipos.ts`) y T028 (`alcance.ts`). | Elegir una estructura (la del plan) y repetirla en las tareas; declarar `Alcance` una sola vez (en T012 completo). |
| G13 | Dependencias | `tasks.md` T032 (`L154`) vs `plan.md:L176` | Con `aplicacion.ts` en la Fase 2, la fábrica no recibe `historial` ni `institucion`; el plan y el contrato las listan como parte de `DependenciasReportes`. Se mezcla con G04. | Tratado en G04. |
| G14 | Cobertura | FR-016; `tasks.md` T067(4) (`L249`) | «Ver el reporte no se audita» solo se prueba dentro de T067, de la Fase 4. Si se corta el PDF, FR-016 queda sin prueba aunque pertenece a la historia 1. | Añadir la comprobación «no hay evento al consultar» a `alcance-por-rol.test.ts` (T025) o a un caso de la Fase 2. |
| G15 | Cobertura | FR-002, FR-021 | **FR-002** (no usar `fecha_presentacion`): ninguna prueba siembra un expediente cuya `fecha_presentacion` caiga en otro día/mes que `recibido_en` (la columna existe: `006_recepcion.sql:L27`). **FR-021** (el reporte funciona sin PDF): no hay prueba que lo demuestre; solo el texto del recorte. | Añadir el caso a T014/T015 y una prueba de arranque del módulo sin `historial`/`institucion`. |
| G16 | Alcance | `tasks.md` T049 (`L195`) y `L73`; `specs/005-…/{plan,data-model,tasks}.md` | T049 edita artefactos de la 005 (`tasks.md` T118/T124, `plan.md`, `data-model.md`) pese a «no tocar la spec 005». Está **autorizado** por la aprobación C y es condicional, pero la regla transversal dice «no se toca ningún archivo de la 005». Además su verificación `grep -rn "013_conformidad" specs/ backend/` seguirá encontrando coincidencias en los propios archivos de la 007 (`plan.md`, `research.md`, `ADR-020`, `tasks.md`). | Redactar la regla transversal con la excepción de T049 y acotar el grep a `specs/005-respuesta-consulta-archivo/`. |
| G17 | Inconsistencia | `tasks.md:L32` | «La Fase 4 es la única que toca … `shared/errores.ts` … y `aplicacion.ts` con puertos nuevos»: T028 (Fase 2) puede tocar `shared/errores.ts` y `errores.middleware.ts` (para `FILTRO_NO_PERMITIDO`) y T032 toca `aplicacion.ts` con el puerto `NombresDeAreas`. | Corregir la frase o decidir que `FILTRO_NO_PERMITIDO` vive en `reportes`. |
| G18 | Riesgo de plazo | `tasks.md` T002, T022, T035, T036, T046, T047, T051, T070, T082, T083 | Hay **12 tareas [MANUAL]**, varias con Docker en cadena (integración, E2E, k6 con precarga) que dependen de la persona. La cadena T043 → T046 → T047 → T051 debe terminar antes del congelamiento (martes 15, 12:00 [SUPUESTO]). Con 86 tareas y 3 días no hay holgura declarada. | Fijar en `tasks.md` un orden de las corridas manuales por día (qué se corre el sábado, el domingo y el lunes) y la regla de corte de la Fase 4 si T046 no está el lunes por la noche. |
| G19 | Inconsistencia | `tasks.md` T047 (`L193`) vs ADR-020 `L62-65` | ADR-020 pone la puerta como «`Seq Scan` sobre `recepcion.expediente` **y** p95 de k6 > 2 s»; T047 dice solo «los umbrales no se cumplen». | Citar la condición completa en T047. |

## 4. Cobertura de campos restringidos de `data-model.md` (relacionado con G06)

| Campo (`Entidad.campo`) | Ubicación canónica | Tareas que lo implementan | Estado de la cita |
|---|---|---|---|
| `Periodo.tipo` | `data-model.md:L89` | T006, T007, T029 | cita solo `› Periodo` (sin campo) |
| `Periodo.valor` (año 2000 a 2100, G) | `data-model.md:L90` | T006, T007, T024, T029 | sin cita de campo; la restricción sí está bien repetida en T006 |
| `Periodo.desde`, `Periodo.hasta` | `data-model.md:L91` | T006, T007 | sin cita de campo |
| `Alcance.tipo` | `data-model.md:L97` | T020, T023, T028 | cita solo `› Alcance` |
| `Alcance.areaId` | `data-model.md:L98` | T012, T020, T023, T028 | sin cita de campo |
| `ConteoPorHechos.cantidad` (≥ 1) | `data-model.md:L102-103` | T009, T014, T018 | T009 cita la entidad, no el campo; T018 no cita |
| `Reporte.alcance` (`areaNombre`) | `data-model.md:L110` | T030, T031 | sin cita |
| `Reporte.estadoDestacado` | `data-model.md:L111` | T019, T038, T040 | sin cita |
| `Reporte.total` | `data-model.md:L112` | T011 | **citada** |
| `Reporte.porEstado` | `data-model.md:L113` | T009, T011 | **citada** |
| `Reporte.pendientes` | `data-model.md:L114` | T011 | **citada** |
| `Reporte.generadoEn` | `data-model.md:L115` | T019 | sin cita |
| Evento: `accion`, `entidad.tipo`, `detalle` | `data-model.md:L128-134` (§6) | T052, T053, T062, T067 | sin cita |
| `DatosDelInforme` | `data-model.md:L120-124` | T058, T059 | sin cita |

Sin contradicciones: los valores que las tareas repiten (año 2000 a 2100, suma = total, evento sin id) **coinciden** con el modelo.

## 5. Hallazgos bajos

| ID | Categoría | Dónde | Hallazgo | Acción propuesta |
|---|---|---|---|---|
| G20 | Inconsistencia | `plan.md:L110`; `L145-147` | La fila de la constitución (VIII) sigue diciendo «no se editó `docs/`» y «redactados como borradores»; unas líneas después el plan dice que `docs/` ya recibió los ADR. | Actualizar el texto de `L110`. |
| G21 | Duplicación | `tasks.md` T078 (`L278`) | T078 alinea las referencias T089 a T092 de `plan.md`, `research.md` y ADR-020; ya se alinearon en el mismo turno en que se generó `tasks.md`. La tarea queda cumplida desde el inicio. | Eliminarla o marcarla `[X]` con nota. |
| G22 | Terminología | `research.md:L209`, `L215`, `L368`, `L403`; `quickstart.md:L94`; `data-model.md:L120`, `L126`; ADR-020 `L62`, `L73` | Referencias a «fase 3» (PDF) y «fase 4» (cierre/medición) con la numeración del plan, no la de las tareas. | Resuelto con G11. |
| G23 | Ambigüedad | `tasks.md` T022 (`L124`) | Sugiere `npx jest --selectProjects integration …`; los scripts del proyecto necesitan `node --experimental-vm-modules` (`backend/package.json:L23-25`). | Usar solo `npm run test:integration -- reportes`. |
| G24 | Ambigüedad | `tasks.md` T081 (`L284`) | `prettier --check` sobre `docs backend/src frontend/src e2e perf` completos puede fallar por archivos ya existentes y ajenos a la 007. | Limitarlo a los archivos tocados. |
| G25 | Terminología | `data-model.md:L111` vs `openapi.yaml:L258-271`; `api-publica-modulos.md:L72` vs `tasks.md` T012 | `estadoDestacado` (modelo) vs `filtros.estado` (contrato); el puerto se declara con `desde/hasta/areaId` en cadenas (contrato) y con `Periodo`/`Alcance` (T012). | Fijar un nombre y una firma. |
| G26 | Cobertura | spec `L130-154`, `L167-169`; `tasks.md` `L175`, `L215` | Etiquetas de escenarios incompletas: Fase 3 cita H1-E1 a E6 (la spec tiene 7) y Fase 4 cita H3-E1 a E5 (tiene 6). No hay prueba del PDF con **todo en cero** (H3-E6) ni del **periodo futuro** (caso límite). | Citar todos los escenarios y añadir los dos casos a T060 y T014. |
| G27 | Suposición sin verificar | spec `L167-168`; `tasks.md` T040 | «El área desactivada sigue pudiendo elegirla el Operador»: T040 llena el selector con `GET /areas`; no está verificado que esa ruta devuelva áreas desactivadas. | Verificarlo al implementar T040; si no las devuelve, añadir el parámetro o una tarea. |
| G28 | Suposición sin verificar | `tasks.md` T043 (`L189`); ADR-018 `L48`; ADR-022 `L78-79` | T043 supone que el código `PERF-2001-NNNNNN` y las inserciones directas con todas las combinaciones respetan los disparadores y restricciones (la precarga de la 003 necesitó rodeos para ello); la tarea parece más grande de lo que dice. ADR-018 `L48` omite que `aplicacion.ts` también inyecta la institución; la prueba de `aWinAnsi` con caracteres fuera de WinAnsi (ADR-022) no está en T060. | Marcar T043 como [SUPUESTO] de esfuerzo; añadir el caso a T060. |

## 6. Cobertura de requisitos

| Requisito | ¿Tarea? | Tareas | Notas |
|---|---|---|---|
| FR-001 | Sí | T006, T007, T015, T018 | |
| FR-002 | **Parcial** | T018 | Sin prueba explícita (G15) |
| FR-003 | Sí | T010, T011, T014 | |
| FR-004 | Sí | T008, T009, T017 | T017 debilitada (G05) |
| FR-005 | Sí | T010, T038 | |
| FR-006 | Sí | T010, T075 | |
| FR-007 | Sí | T019, T038, T058 | |
| FR-008 | Sí | T023, T025 | |
| FR-009 | Sí | T023, T025 | |
| FR-010 | Sí | T023, T026, T027 | |
| FR-011 | Sí | T023, T025, T028 | |
| FR-012 | Sí | T014, T025 | |
| FR-013 | Sí | T027, T058 | |
| FR-014 | Sí | T010, T014, T038 | |
| FR-015 | Sí | T024, T025, T027 | |
| FR-016 | **Parcial** | T067(4) | Solo en la Fase 4 (G14) |
| FR-017 | Sí | T063, T065, T067 | |
| FR-018 | Sí | T058, T060 | |
| FR-019 | Sí | T060, T069 | |
| FR-020 | Sí | T062, T067 | G03 |
| FR-021 | **Parcial** | (texto de T052 a T070) | Sin prueba (G04, G15) |
| FR-022 | Sí | T003, T004, T005 | |
| SC-001 | Sí | T010, T014 | |
| SC-002 | Sí | T008, T017 | |
| SC-003 | Sí | T025 | Mal citado (G02) |
| SC-004 | Sí | T026 | Mal citado (G02) |
| SC-005 | Sí | T015 | Mal citado (G02) |
| SC-006 | Sí | T010, T014, T038, T042 | |
| SC-007 | Sí | T067 | G03 |
| SC-008 | Sí | T045, T046, T051 | |

## 7. Verificación de las pruebas obligatorias

| Prueba | ¿Cubre lo que dice? | Observación |
|---|---|---|
| T008 matriz de 8 combinaciones vs `calcularEstado` | **Sí** | `calcularEstado` recibe arreglos de `HechosDe*`; la prueba debe construirlos por combinación. Es unitaria y la corre Claude. |
| T017 equivalencia con `POST /publico/seguimiento` | **Parcial** | G05 (INSERT coherente; límites de intentos). |
| T025 alcance por rol | **Sí en el fondo** | Cubre origen/destino, archivada o no, sin derivación, varias derivaciones, 400 y 404. Cita SC-004 en vez de SC-003 (G02). |
| T026 Administrador | **Sí en el fondo** | Cita SC-006 en vez de SC-004 (G02). |
| T067 historial caído → 503 | **Parcial** | G03. |

## 8. Alineación del alcance por rol (spec · plan · contrato · tareas)

| Regla | spec | plan/ADR-021 | contrato | tareas | ¿Coincide? |
|---|---|---|---|---|---|
| Operador: global; `areaId` opcional que acota | FR-008 `L207-209` | ADR-021 `L29` | `openapi.yaml:L40` | T023, T025 | Sí |
| Usuario de área y Dirección: origen **o** destino de **cualquier** derivación (archivada o no) | FR-009 `L210-214` | ADR-021 `L40-42`; `data-model.md:L59-65` | `openapi.yaml:L41` | T018 (dos ramas), T025 | Sí |
| Sin derivación: solo Operador y Administrador | `L39-40`, `L172-173` | ADR-021 `L41-42` | `openapi.yaml:L44-46` | T025 | Sí |
| Administrador: global solo conteos, `areaId` → 400 | FR-010 | ADR-021 `L32` (aprobación D) | `openapi.yaml:L42` | T023, T026 | Sí |
| `areaId` de la sesión, nunca de la petición | FR-011 | ADR-021 `L37-39` | `openapi.yaml:L11-13` | T023, T028, T031 | Sí |
| Informe PDF solo del Operador | FR-017 | ADR-021 `L27-32` | `openapi.yaml:L113-114` | T063, T067 | Sí |

**Sin contradicción de fondo** sobre el alcance. Las diferencias que existen son de código de error (G09), de la pantalla del filtro `estado` (G08) y del momento de la prueba del 503 (G03).

## 9. Qué se verificó sobre otras restricciones

- **Código fuera de alcance**: las tareas solo tocan, fuera de `reportes`, `backend/src/aplicacion.ts` (T032, T063), `backend/.dependency-cruiser.cjs` (T004), `historial/domain/evento.ts` (T053), `shared/errores.ts` y su middleware (T055, y posiblemente T028), `recepcion/index.ts` y `recepcion/infrastructure/win-ansi.ts` con `shared/pdf/win-ansi.ts` (T056, T057), `openapi.yaml`, el frontend de la ruta/cabecera/guardas y `docs/`. Todo coincide con las decisiones aprobadas (E y H); el único cambio sobre la 005 es el condicional T049 (G16).
- **Migraciones**: ninguna obligatoria. T048 (013) es condicional; T049 mueve la reserva de la 005 a 014; nunca se escribe una 014 antes de una 013 (consistente en plan, research, ADR-020 y tasks).
- **Constitución**: sin otro conflicto. VII (pruebas unitarias, integración, E2E y k6) está cubierto por T008 a T017, T042, T045; IV (permisos mínimos y auditoría) por ADR-019, ADR-021, T025, T026 y T067; I (trazabilidad) no se ve afectada porque el reporte no cambia expedientes.
- **Perf**: las credenciales de `perf/credenciales.json` incluyen administradores (5), operadores (30), usuarios de área (15) y Dirección (5): alcanzan para los 20 usuarios virtuales de T045.

## 10. Métricas

| Métrica | Valor |
|---|---|
| Requisitos totales (22 FR + 8 SC) | 30 |
| Tareas | 86 (74 de Claude, 12 [MANUAL]) |
| Requisitos con ≥ 1 tarea | 30 (100 %); 3 con cobertura parcial |
| Hallazgos | 28 (1 crítica, 6 altas, 12 medias, 9 bajas) |
| Ambigüedades | 5 (G23, G24, G25, G27, G28) |
| Duplicaciones | 2 (G12 parte, G21) |
| Tareas sin requisito directo | T001, T002, T005, T021, T022, T034 a T036, T043, T048, T049, T050, T051, T069, T070, T077, T078 y T079 a T086 (base, verificación, condicionales y cierre; esperado) |

## 11. Siguientes acciones propuestas (sin aplicar)

1. **Antes de implementar**: G01 (C4), G02 (citas SC), G04 (acoplamiento Fase 3/4), G05 (T017), G03 (503) y G07 (013/014).
2. **Antes de las pruebas de la Fase 1**: G06 (citas de campo) y G09 (código de error del contrato).
3. **Puede esperar**: G08 (requiere aclaración de la spec), G10 a G19 y los bajos.

Ninguna corrección se aplicó. Quedo a la espera de qué hallazgos apruebas para corregir.

## Resolución

Fecha: 2026-12-12. Las correcciones se aplicaron **solo sobre documentos** (spec, plan, research, contratos, ADR-020 y tareas); no se tocó código, ninguna migración ni la spec 005, no se ejecutó ninguna prueba ni Docker y no se hizo commit. Por decisión del responsable **solo se corrigieron G01 a G09 (con G13 por arrastre de G04)**; el resto queda pospuesto.

**Efecto en la numeración**: se añadieron tres tareas, **T087, T088 y T089**, y se **conservaron los números T001 a T086** para no mover las citas de `plan.md`, `research.md` y los ADR (T049, T071 a T075). `tasks.md` queda con **89 tareas** (Fase 4: 22). T087 se ejecuta antes de T062, T088 antes de T063 y T089 antes de T064. Los números de tarea citados en las secciones anteriores de este informe siguen siendo válidos; solo cambian de contenido las que se indican abajo.

| Hallazgo | Estado | Qué se cambió | Dónde |
|---|---|---|---|
| **G01** | **Corregido** | Se registra el aplazamiento del C4 nivel 3 a T071 como excepción en «Seguimiento de complejidad» y en la tabla de `docs/`: **T071 es puerta obligatoria antes del PR y no se recorta** aunque se corte el PDF. En las tareas, T071 queda marcada obligatoria, se explica en la intro de la Fase 5, en la estrategia («no se corta») y en la verificación final T085 | `plan.md` (Seguimiento de complejidad; tabla «Actualización de `docs/`»); `tasks.md` T071, T085, intro de la Fase 5, dependencias y estrategia |
| **G02** | **Corregido** | T015 → SC-005; T025 → SC-003; T026 → SC-004; cabecera de la Fase 2 → SC-003 y SC-004; cabecera de la Fase 3 → SC-001, SC-006 y SC-008 | `tasks.md` T015, T025, T026 y «Correspondencia» de las Fases 2 y 3 |
| **G03** | **Corregido** | Nuevas **T087** (prueba unitaria del caso de uso, sin Docker, antes de T062) y **T088** (prueba HTTP con piezas falsas, antes de T063): las dos son las **obligatorias** del 503. Cómo se simula el historial caído: `RegistroHistorial.registrar` falso que rechaza con `Error('historial caído')` (variante: promesa que no se resuelve con temporizador corto); el generador espía debe quedar con cero llamadas y la respuesta es 503 `AUDITORIA_NO_DISPONIBLE`. **T067 pasa a complemento con Docker** (lo corre el responsable) y T062/T063 citan sus pruebas. T069 y T070 se ajustan | `tasks.md` cabecera «Pruebas», T062, T063, T067, T069, T070, T087, T088, punto de control de la Fase 4 |
| **G04** | **Corregido** | (1) T038 ya no exige el botón de PDF y T040 y T050 dejan de decir «salvo el caso del botón»; el botón tiene su propia prueba T089 y su propio componente. (2) Los archivos del informe son **nuevos**: `reportes.informe.controller.ts`, `reportes.informe.routes.ts`, `informe/BotonInforme.tsx`, `F/api/informe.ts`, `e2e/reportes-informe.spec.ts`, `perf/reportes-informe.k6.js` y `reportes-informe.contract.test.ts`; ya no se editan `reportes.controller.ts`, `reportes.routes.ts`, `Reporte.tsx`, `reportes.contract.test.ts`, `e2e/reportes.spec.ts` ni `perf/reportes.k6.js`. (3) Cuatro «enganches» únicos y reversibles (`aplicacion.ts`, `reportes.module.ts`, `openapi.yaml`, `rutas.tsx`) se listan en una tabla con su forma de revertir. (4) Se corrigió el texto del recorte y sus números de tarea (el cableado está en T063, no en T062) | `tasks.md` texto del recorte, T038, T040, T042, T045, T050, T061 a T068; `plan.md` (árbol del módulo); `contracts/api-publica-modulos.md` |
| **G05** | **Corregido** | T017 se reescribe: sin INSERT directo; crea los expedientes con los casos de uso reales reutilizando `BT/integration/consulta/soporte.ts` (`iniciarEscenarioConsulta`, `ingreso`, `derivarYRecibir`, `responderConDocumento`, `consultar` con `ipNueva()`) y `archivar` de `soporte/personal.ts`; una sola consulta pública por expediente para no acercarse a los límites de intentos | `tasks.md` T017 |
| **G06** | **Corregido** | Se añade la sección «Trazabilidad campo a campo» con la tabla de la sección 4 de este informe (con las tareas nuevas incluidas); no se reescribió ninguna otra tarea | `tasks.md` (sección nueva antes de «Puntos que siguen abiertos») |
| **G07** | **Corregido** | Regla de coordinación: **la Fase 5 de la 005 no se empieza hasta que la 007 cierre T047; si se hace después, su migración es la 014**; los artefactos de la 005 **no se renumeran todavía** (solo T049, si se escribe la 013). **Resuelto el 2026-12-12 por decisión del responsable (numeración sin huecos):** la primera migración que se escriba toma la 013 y la segunda la 014; si T047 decide «sin índice», la 007 no escribe migración y la Fase 5 de la 005 conserva la 013; si hace falta, el índice es la 013 y la Fase 5 de la 005 pasa a la 014. No se tocó ningún artefacto de la 005. Se corrigió además la referencia errónea «decisión de T044» → T047 | `tasks.md` regla C de «Reglas transversales», T047 y dependencias; `adr/ADR-020` (sección nueva «Coordinación con la fase 5 de la 005») |
| **G08** | **Corregido** | El escenario 4 de la historia 1 pasa a «los cuatro estados y el total, con el estado elegido destacado» y se registra en Aclaraciones. Se alinearon el contrato (descripción de la ruta y del parámetro `estado`), `research.md` (D8), `quickstart.md` (escenario 1.5) y las tareas T038 y T040. **Cambia la spec ya confirmada**, por pedido expreso del responsable | `spec.md` (escenario H1-E4 y Aclaraciones); `contracts/openapi.yaml`; `research.md`; `quickstart.md`; `tasks.md` T038, T040 |
| **G09** | **Corregido** | Se verificó en el código: `DatosInvalidosError` usa `codigo = 'ENTRADA_INVALIDA'` (`shared/errores.ts:58`) y el manejador lo devuelve tal cual (`errores.middleware.ts:119`); `DATOS_INVALIDOS` no existe. El contrato usa ahora `ENTRADA_INVALIDA` | `contracts/openapi.yaml` (respuesta 400 de `/reportes/expedientes`) |
| G10 | Pospuesto | — (la prueba de plan de consulta sigue sin la aserción de fallo del ADR-020) | — |
| G11 | Pospuesto | — (equivalencia de fases plan ↔ tareas) | — |
| G12 | Pospuesto | — (nombres de archivos de los puertos y declaración única de `Alcance`) | — |
| **G13** | **Corregido** (por arrastre de G04) | `historial` e `institucion` son **opcionales** en `DependenciasReportes` desde T032; el módulo monta la ruta del informe solo si llegan | `tasks.md` T032, T063; `contracts/api-publica-modulos.md` |
| G14 | Pospuesto | — (FR-016 solo se prueba en T067, de la Fase 4) | — |
| G15 | Pospuesto | — (FR-002 y FR-021 sin prueba explícita) | — |
| G16 | Pospuesto | — (la regla transversal «no se toca la 005» y el `grep` de T049 siguen igual; G07 no cambia esa regla ni ejecuta T049) | — |
| G17 | Pospuesto | — (la frase de la línea 32 de `tasks.md` sobre `shared/errores.ts` y `aplicacion.ts`) | — |
| G18 | Pospuesto | — (calendario de las corridas manuales) | — |
| G19 | Pospuesto | — (condición completa de la puerta del índice en T047; solo se añadió la regla de coordinación de G07) | — |
| G20 | Pospuesto | — | — |
| G21 | Pospuesto | — (T078 sigue cumplida de origen) | — |
| G22 | Pospuesto | — (depende de G11) | — |
| G23 | Pospuesto | — | — |
| G24 | Pospuesto | — | — |
| G25 | Pospuesto | — | — |
| G26 | Pospuesto | — | — |
| G27 | Pospuesto | — | — |
| G28 | Pospuesto | — | — |

**Conteo de la resolución**: 10 corregidos (G01 a G09 y G13), 18 pospuestos, 0 «no aplica».

**Sin pendientes de numeración**: la duda que nació de G07 (qué migración usa la 005 si no hay índice) quedó resuelta con la regla «013 primero, 014 después, sin huecos» (ver la fila G07).
