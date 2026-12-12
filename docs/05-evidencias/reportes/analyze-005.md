# Informe de análisis: 005-respuesta-consulta-archivo

**Fecha**: 2026-12-11 · **Comando**: `/speckit-analyze` (solo lectura) · **Rama**: `005-respuesta-consulta-archivo`

**Artefactos analizados**: `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `research.md`,
`contracts/openapi.yaml`, `contracts/api-publica-modulos.md`, `quickstart.md`, `checklists/requirements.md`,
ADR-016 y ADR-017 (`docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`), la constitución v1.1.0
y las specs 001 a 003 (estado, FR-006 de 003, migraciones 008 y 009, `aplicacion.ts`).

**Alcance**: solo lectura. No se modificó ningún artefacto de la funcionalidad; este informe es el único
archivo escrito. No hay `.specify/extensions.yml`, así que no corrió ningún hook.

**Referencias de línea**: `tasks.md:Ln` y `spec.md:Ln` son líneas del archivo. Para `research.md`,
`data-model.md` y `openapi.yaml` se cita la sección o la ruta, porque las líneas cambian con cada edición.

## Resumen

| Severidad | Cantidad |
|---|---|
| CRÍTICA | 2 |
| ALTA | 5 |
| MEDIA | 9 |
| BAJA | 7 |
| **Total de hallazgos** | **23** |

**Veredicto**: no corresponde empezar la implementación (`/speckit-implement`) sin resolver **C1, C2 y
A1 a A5**. Los demás se pueden corregir en `tasks.md` y en la spec en poco tiempo. Las dos críticas son de
trámite (estado de la spec y documentación), no de diseño.

Respuesta corta a las cinco revisiones pedidas:

1. **Cobertura FR y SC**: 38 de 39 elementos tienen al menos una tarea (97 %). Falta **FR-007**. Con tarea y
   prueba juntas hay 35 de 39 (90 %); ver los vacíos en M4, M5 y B1.
2. **Contradicciones**: el 429, el evento único por bloqueo y el estado «Archivado» **están alineados** entre
   spec, plan, research, contratos y ADR. Se encontraron tres matices (A1, M1, M2) y un resto de redacción (B5).
3. **Dependencia de la fase 5 o de la migración 013**: **ninguna tarea de las fases 1 a 4 depende de ellas**.
   Pero la afirmación inversa de `tasks.md` (que la fase 5 depende solo de la fase 0) es falsa (M3).
4. **Regresión de 003**: cubre bandejas, enviados, `ConsultaAcceso` y conteo de pendientes (T081 a T084).
   Quedan dos huecos menores (B2).
5. **ADR-011, ADR-012, ADR-015 y no importar entre módulos**: ninguna tarea contradice ADR-012. Hay **dos
   riesgos sobre ADR-011** (A2, A3) y **dos sobre la regla de módulos y ADR-015** (A4, A5).

---

## Hallazgos

| ID | Categoría | Severidad | Ubicación | Resumen | Recomendación |
|----|-----------|-----------|-----------|---------|---------------|
| C1 | Constitución | CRÍTICA | `spec.md:L7`; constitución, «Flujo de desarrollo» y Principio III | La spec dice **Estado: Borrador**, pero el plan, las tareas y los ADR-016 y ADR-017 («Aceptada») ya se apoyan en ella. 001, 002 y 003 estaban «Aprobada (fecha)» al planificarse. El flujo exige «especificación aprobada → plan», y el Principio III prohíbe implementar sin spec aprobada. Los dos ajustes (429 y evento único) ya están aprobados pero la spec no lo refleja | Cambiar el estado a «Aprobada (2026-12-11)» antes de implementar, citando los dos ajustes, y añadir la lista de pendientes del instituto que siguen abiertos. No requiere cambios de contenido |
| C2 | Constitución | CRÍTICA | `plan.md` («No se actualizan en este plan»); `tasks.md:L247-L252` (T112, T113, T116, T117) | Principio VIII: «La documentación de arquitectura DEBE actualizarse en cada plan, no al final del proyecto», y la sección «Documentación de referencia»: si un plan necesita cambiar `docs/`, **DEBE actualizarla en el mismo plan**. El plan solo actualizó los ADR y el C4 nivel 3, y deja `diseño-interno-de-modulos.md`, `Nivel4`, `componentes-arquitectonicos.md` y los SVG para la fase 4. T116 y T117 son además *opcionales* (decisión del usuario), de modo que `docs/02` y los diagramas podrían quedar permanentemente desactualizados frente al C4 | Mínimo: adelantar T112 y T113 a la fase 0 (texto, no código) para no violar el principio. Para T116 y T117, dejarlos opcionales **solo si** se registra en `validacion.md` la excepción y el motivo, o hacer T116 obligatoria (una fila por módulo, es corta). La excepción debe quedar en el «Seguimiento de complejidad» del plan, hoy vacío |
| A1 | Inconsistencia | ALTA | `spec.md:L330` (FR-023: «conserva… sus derivaciones sin cambios»); `003/spec.md:L312` (FR-006: «los datos de una derivación NO DEBEN modificarse; solo cambia su estado»); `plan.md` («Las derivaciones no cambian de estado»); `research.md` D5, `data-model.md` §3.2, T085 | El diseño agrega la columna `archivada_en` y la **escribe en todas las derivaciones del expediente** (vigentes y cerradas) al archivar, y reemplaza el disparador `proteger_derivacion()` para permitirlo. Literalmente contradice FR-023 de la 005 y FR-006 de la 003 (el único cambio permitido es el de estado). El plan solo dice que «no cambian de estado» | Aclarar en la spec que el archivo «no cambia el estado ni los datos de las derivaciones; solo fija una marca de archivo, una vez». Anotar en la spec 003 (FR-006) la excepción por referencia, o elegir la alternativa sin marca (`NOT EXISTS` sobre el archivo), que research D5 descartó por costo de índice |
| A2 | Inconsistencia / seguridad | ALTA | `research.md` D2 pasos 1 y 2; `tasks.md:L154` (T060), T042, T043, T056 | **Un origen bloqueado todavía puede quemar el contador de un código ajeno.** D2 dice que si cualquiera de los dos contadores queda bloqueado se responde sin verificar, pero reserva los dos *antes* de decidir. Un origen ya bloqueado sigue sumando intentos al contador del código de la víctima hasta bloquearlo (15 min) sin límite, lo que anula la cota «20 por hora» como freno del ataque de bloqueo a terceros que la spec dice aceptar acotado | Especificar el orden: reservar primero el contador de **origen**; si está bloqueado, **no** reservar el de código. Si el de código bloquea, devolver la reserva de origen no es necesario. Agregar caso a T042 y T043 («origen bloqueado no incrementa el contador de código») |
| A3 | ADR-011 / seguridad | ALTA | `tasks.md:L154` (T060), L148 (T056); `research.md` D2 y D7 | Las reservas deben persistir **aunque falle el evento** y no deben mantenerse dentro de la transacción de la actuación (D7: «el contador ya se reservó en su propia sentencia»). Pero `clienteActual(pool)` devuelve el cliente de la transacción abierta si la hay. Si el caso de uso corre en la unidad de trabajo, la reserva (a) se revierte con un fallo del evento y (b) retiene el candado de fila del `UPDATE ... ON CONFLICT` durante toda la verificación Argon2id, serializando a todos los visitantes que comparten origen (CGNAT) y degradando SC-011. T060 no lo exige ni hay prueba | T060: usar el `pool` directamente (sentencia autónoma), nunca `clienteActual`. Agregar a T042 o T043 una prueba: «un fallo del evento no baja el contador» y «dos consultas concurrentes del mismo origen no se bloquean entre sí durante la verificación» |
| A4 | Módulos / ADR-015 | ALTA | `contracts/api-publica-modulos.md` («DependenciasRespuestas»: `acceso: ConsultaAcceso`); `research.md` D1 (tabla de puertos de `respuestas`); `tasks.md:L84` (T021), T024, T126 | `respuestas` necesita la regla de acceso del personal (listar respuestas, FR-028) y `Acceso.voucher` (conformidad), pero **no declara ningún puerto para eso**: la tabla de D1 y T021 solo listan `CompuertaExpediente`, `ConsultaExpedientes`, `ArchivosRespuesta`, `Notificador` e historial, y el contrato tipa la dependencia con `ConsultaAcceso` **de Derivación**. Eso rompe la regla 2 de D1 («cada módulo declara el puerto que necesita») e importa un tipo de un módulo par | Declarar en `respuestas/domain/` un puerto `AccesoDeArea` con solo `{ datos, documentos, voucher, archivado }` y que `aplicacion.ts` inyecte `crearConsultaAcceso(pool)`; añadirlo a D1, al contrato y a T021 |
| A5 | Módulos | ALTA | `tasks.md:L54-L55` (T007, T008); `research.md` D1 («Regla de dependencias») | La prueba de arquitectura de T007 solo falla si un archivo importa **dos** `index.ts` de pares a la vez. D1 dice que `consulta`, `respuestas` y `derivacion` **no se importan entre sí**; pero `modulos-por-index` **permite** que `consulta` importe `respuestas/index.ts` (legal en 003). Un solo import pasaría T007 y T008 sin violar ninguna regla escrita | T008: agregar reglas de dependency-cruiser explícitas que prohíban `consulta → {derivacion, respuestas}`, `respuestas → derivacion`, `derivacion → {respuestas, consulta}` (excepto `aplicacion.ts`). T007 deja de depender de la heurística de «dos a la vez» |
| M1 | Inconsistencia (429) | MEDIA | `contracts/openapi.yaml`: respuesta `ConsultaBloqueada` (`Retry-After`, `reintentarEn`); `research.md` D4; ADR-016 | El 429 «no dice qué límite» se alcanzó, pero lleva `Retry-After` y `reintentarEn` calculados con el bloqueo real: **15 min** por código o **1 h** por origen. Con códigos inexistentes ocurre igual, así que no revela existencia, pero sí revela cuál de los dos límites se activó, contra lo que promete el propio contrato | Decidir: (a) aceptar la diferencia y quitar la frase «no dice qué límite», o (b) devolver siempre el mayor de los dos tiempos. La spec no pide ocultar el límite; (a) es lo más simple y honesto |
| M2 | Ambigüedad | MEDIA | `spec.md:L292-L297` (FR-013); `research.md` D6; `data-model.md` §5.5 | FR-013 define los estados con condiciones que se solapan («En trámite» = derivación vigente; «Respondido» = al menos una respuesta, sin archivar). La **precedencia** (`ARCHIVADO > RESPONDIDO > EN_TRAMITE > RECIBIDO`) y que «Respondido» persista tras derivar de nuevo solo están en research y data-model, no en la spec. Es una regla de negocio no confirmada (Principio III) y afecta lo que ve el ciudadano | Añadir la precedencia a FR-013 (o a Supuestos) marcada **[PENDIENTE]**; T039 ya la prueba |
| M3 | Dependencias | MEDIA | `tasks.md:L297` y L308; `contracts/api-publica-modulos.md` | Se declara que la fase 5 depende «solo de la fase 0 y de T026» y que las fases 1, 2 y 5 «pueden trabajarse por personas distintas tras la fase 0». **No es cierto**: T126 usa `ConsultaExpedientes` y `ArchivosRespuesta` de Respuestas (T021, T027), el repositorio y el módulo (T025, T031, T032), y `Acceso.voucher`. Además, hacerla antes que la 3 invertiría el orden de las migraciones (013 antes de 012). **La revisión pedida (3) sí se cumple**: ninguna tarea de las fases 1 a 4 depende de la fase 5 ni de `013` | Corregir el texto: la fase 5 depende de T011, T021, T025 a T027, T031, T032 y T026, y debe ir **después** de la fase 3 (migración 012). Quitar «y 5» de la línea de paralelismo |
| M4 | Cobertura (pruebas) | MEDIA | `tasks.md:L84-L90`, L196, L211 | Faltan pruebas automáticas de integración para: (i) H1-E9 y H4-E6, que *responder*, *registrar conformidad* y *archivar otra vez* sobre un expediente archivado devuelvan 409 (T075 es unitaria y solo cubre derivar, confirmar y devolver; T013 prueba la política, no la ruta); (ii) H1-E8, que registrar una respuesta **no cambia la derivación** (FR-005, solo en el quickstart); (iii) SC-009 («0 acciones», hoy T101 manual) | Agregar a la fase 3 una prueba de integración «seis acciones sobre un expediente archivado» y a T014 o T015 un caso de FR-005 |
| M5 | Cobertura | MEDIA | `spec.md:L257` (FR-007); `spec.md:L313` (FR-018); `spec.md:L365` (FR-028) | **FR-007** (la respuesta debe poder asociarse después a una firma sin modificar sus datos) no tiene tarea ni prueba. **FR-018** solo se prueba en el frontend (T071) y en los registros (T048): falta comprobar que el backend no ofrece listas ni búsquedas de códigos. **FR-028** («no amplía el acceso») solo tiene T018 genérica | FR-007: una tarea de nota de diseño (`respuesta` sin dependencia de firma) o declararlo «sin trabajo» en tasks. FR-018: un caso en T044 o T050 (no existe ruta GET de consulta; la clave no es un parámetro de URL). FR-028: un caso explícito en T018 («un área sin derivación no lista las respuestas») |
| M6 | Cobertura (SC) | MEDIA | `spec.md:L392` (SC-002), L418 (SC-011); `tasks.md:L239` (T104), L243 (T108), L255 en adelante (fase 5) | SC-002 incluye «registra la conformidad» y SC-011 incluye la conformidad entre las acciones medidas, pero T108 solo prueba «responder y archivar» y T104 mide «respuestas, archivo y archivados». La fase 5 no agrega ninguna medición, así que si se construye, esos dos criterios quedan sin evidencia sobre la conformidad | Agregar una tarea final en la fase 5 (`[MANUAL]`) que mida SC-002 y SC-011 para la conformidad, o acotar los criterios en `validacion.md` con una nota si se recorta |
| M7 | Adelanto de dependencias | MEDIA | `tasks.md:L92` (T026), `tasks.md:L156` (T062), L172 (T072), L38 y L42; `data-model.md` §3.4 | Tareas de las fases 1 y 2 devuelven datos de archivo que **no existen** hasta la migración 012 (fase 3): `EstadoParaActuar.archivado` (T026) y `HechosDeArchivo` (T062). T072 manda verificar H3-E1 a E10, pero H3-E8 (consultar un archivado) no puede pasar antes de la fase 3. Ninguna tarea dice que en esas fases el valor es «siempre falso / nulo» | En T026 y T062 anotar «hasta la 012: `archivado=false` y `archivo=null`; T086 y T095 lo conectan». Excluir H3-E8 de T072 y moverlo a T101 |
| M8 | OpenAPI | MEDIA | `contracts/openapi.yaml` rutas `/derivacion/bandeja`, `/derivacion/enviados`, `/derivacion/expedientes/{expedienteId}`, `…/derivaciones`; `tasks.md:L214` (T094), L134 (T068) | La sección «Cambios en la 003» declara **las mismas rutas que ya existen** en el contrato de la 003 con respuestas incompletas (`'200': { description: Ver el contrato 003 }`). T094 manda «fusionar» ese bloque en `backend/openapi/openapi.yaml`: se duplicarían claves o se sobrescribirían las definiciones reales de 003, y las pruebas de contrato de 003 (Ajv) romperían. Además, el 409 de recepción y devolución solo aparece en una descripción, no como respuesta | T094: **no** fusionar ese bloque; aplicar a mano solo el campo `archivo` del detalle y los 409 a las respuestas existentes, y comprobar con T110. El bloque queda como documentación en el contrato 005 |
| M9 | Riesgo operativo | MEDIA | `research.md` D7 y D2; `spec.md:L344` (FR-026) | Cada intento fallido sobre código inexistente escribe un evento **inmutable** en el historial (FR-026, D7). El límite por origen acota a 20 por hora y origen, pero un atacante con muchos orígenes (o IPv6 en varios /64) crece el historial sin cota y sin posibilidad de purga, y alarga la verificación de integridad nocturna. El ajuste aprobado solo trata los *bloqueados* | Documentar el riesgo en ADR-016 («Resultado») y vigilar el tamaño con un indicador en `validacion.md`. No requiere cambio de diseño ahora; sí una nota para el instituto |
| B1 | Cobertura (campos) | BAJA | `data-model.md`; `tasks.md:L68` (T010), L151 (T059), L206 (T085), L257 (T124) | Campos con restricción sin cita explícita `data-model.md › Entidad.campo` en ninguna tarea: `documento_respuesta.nombre_original` (CHECK 1 a 255), `contador_intento.ventana_desde`, `archivo_expediente.area_id`, `archivo_expediente.archivado_por`, `archivo_expediente.archivador_rol`, `expediente.archivado_por` (CHECK en pareja con `archivado_en`), `respuesta.area_nombre`, `respuesta.responsable_id` | Añadir las citas en T010, T059, T085 y T124. Las restricciones de las citadas coinciden con el modelo (sin contradicciones) |
| B2 | Regresión 003 | BAJA | `tasks.md:L196-L199` (T081 a T084) | La regresión pedida está cubierta: bandejas y enviados (T082), `accesoDeArea` y `contarPendientesDeAccion` (T081), desactivar un área (T083), lista «por derivar» y marcar revisado (T084), disparadores (T073) y suite completa (T099). Huecos menores: (i) la **descarga de Mesa de Partes** (`tieneDerivacionVigente`, «sin cambio») no tiene caso con un expediente archivado; (ii) el **recorrido interno** de 003 (`ConsultarRecorrido`) tampoco; (iii) FR-025 dice «por defecto» pero no existe forma no predeterminada de ver archivados en enviados | Un caso en T081 para (i) y otro en T082 para (ii). Para (iii) aclarar «por defecto» en FR-025 o quitarlo |
| B3 | Documentación | BAJA | `docs/03-diseño-de-software/diseño-interno-de-modulos.md` línea 115; plan | El diseño interno afirma que Recepción y Administración no importan Derivación porque declaran puertos. Con 005 el mismo principio aplica a pares nuevos, pero el diseño no lo menciona hasta T112 (relacionado con C2) | Se resuelve con C2 |
| B4 | Seguridad (decisión) | BAJA | `tasks.md:L162` (T064); `contracts/api-publica-modulos.md` («Módulo Recepción») | Recepción expone por su `index.ts` el **hash Argon2id de la clave** (`claveHash`) a otro módulo, algo que 002 evitó. No es explotable (60 bits, Argon2id), pero amplía la superficie del dato y el contrato lo reconoce («único lugar que expone el hash») | Aceptable. Dejarlo explícito en ADR-016 («Resultado») y comprobar con una prueba que ningún otro método del `index.ts` devuelva el hash |
| B5 | Terminología | BAJA | `research.md` D7 (nota final) | Tras aprobar el ajuste, el texto sigue en tono de propuesta («Se propone registrar un `SEGUIMIENTO_BLOQUEADO`…»); el encabezado ya dice «aprobado». También en D4, la nota conserva «FR-016 decía» y «Si el responsable prefiere…» | Cambiar a presente y quitar la alternativa |
| B6 | Pruebas | BAJA | `tasks.md:L142` (T045) | La prueba estadística de tiempo (SC-005) corre en CI compartida y puede ser intermitente | Marcarla como prueba de integración etiquetada, con N grande y tolerancias en percentiles; la verificación definitiva queda en `[MANUAL]` con el k6 |
| B7 | Constitución (nota) | BAJA | `spec.md` (FR-021); Principio V | Mesa de Partes puede archivar un ingreso «que no requiere más curso». No es rechazar un ingreso (el cargo ya se emitió y queda el historial), y es decisión del 2026-11-20 ya aprobada; se anota para que el instituto la confirme con el resto de pendientes | Sin cambio. Mantener la nota en `validacion.md` |

---

## Revisión 1: cobertura de requisitos y criterios

**Tabla de cobertura** (tarea = implementa; prueba = verifica):

| Requisito | ¿Tarea? | Tareas | Pruebas | Notas |
|---|---|---|---|---|
| FR-001 competencia | Sí | T013, T022, T031 | T013, T014, T018 | |
| FR-002 datos de la respuesta | Sí | T010, T020, T022 | T014, T015 | |
| FR-003 documentos | Sí | T023, T027, T029 | T017, T018 | H1-E6 (archivo inválido) sin caso explícito, solo por T018 |
| FR-004 inmutable, corrección | Sí | T010, T020 | T015 | |
| FR-005 no cambia derivaciones | Sí | T022 | — | **Sin prueba automática** (M4) |
| FR-006 aviso por correo | Sí | T024, T028, T036 | T016 | |
| FR-007 sin firma | **No** | — | — | M5 |
| FR-008 conformidad | Sí | T125, T126, T128 | T119, T120 | Fase 5 |
| FR-009 inmutable, rige la última | Sí | T124, T126 | T118 a T120 | Fase 5 |
| FR-010 visible solo con atención | Sí (003) | T126, T130 | T120, T123 | |
| FR-011 no se muestra | Sí | T122 | T122 | |
| FR-012 código y clave | Sí | T056, T065 | T043, T044, T050 | |
| FR-013 estado, área, recorrido | Sí | T053, T056 | T039 | M2 |
| FR-014 lista blanca | Sí | T053, T062, T063 | T046 | |
| FR-015 descarga con huella | Sí | T057 | T049 | |
| FR-016 respuestas idénticas y 429 propio | Sí | T056, T065 | T044, T045 | M1 |
| FR-017 límites | Sí | T054, T060 | T040, T042, T047 | A2, A3 |
| FR-018 sin listas ni enlaces con clave | Parcial | T065, T069, T070 | T071, T048 | M5 (backend) |
| FR-019 ver archivado | Sí | T095 | T080, T102 | M7 |
| FR-020 archivar (área) | Sí | T074, T086, T090 | T074 | |
| FR-021 archivar (Mesa de Partes) | Sí | igual | T074, T080 | |
| FR-022 pendiente de recepción | Sí | T090 | T074 | |
| FR-023 solo lectura | Sí | T085, T090, T091 | T075, T076, T080 | A1, M4 |
| FR-024 no altera datos | Sí | T085 | T076 | |
| FR-025 vista de archivados | Sí | T088, T092, T093, T098 | T078, T081, T082 | B2 |
| FR-026 eventos | Sí | T003, T056, T090 | T002, T014, T048, T076, T120 | evento único por bloqueo: T048 |
| FR-027 verificación periódica | Sí | T029, T030 | T017 | |
| FR-028 no amplía el acceso | Parcial | T024 | T018 | M5 |
| SC-001 2 minutos | Sí | T105, T107 | T107 (manual) | |
| SC-002 usabilidad del personal | Parcial | T108 | T108 (manual) | M6 (no incluye la conformidad) |
| SC-003 consulta en 30 s | Sí | T072, T108 | manual | |
| SC-004 aviso en 15 min | Sí | T016, T109 | T016, T109 | |
| SC-005 sin diferencias, bloqueo antes de 25 | Sí | T044, T045, T047 | T044, T045, T047 | B6 |
| SC-006 bloqueo y recuperación | Sí | T042 | T042 | |
| SC-007 sin datos internos | Sí | T046 | T046 | |
| SC-008 todo con registro | Parcial | T048, T109 | T048; resto manual | excepción de bloqueados: T048 |
| SC-009 0 acciones sobre archivados | Parcial | T075, T076, T101 | T075, T076, manual | M4 |
| SC-010 acciones simultáneas | Sí | T077 | T077 | |
| SC-011 30 + 30 a la vez | Parcial | T103, T104, T106 | k6 (manual) | M6 |

**Resultado**: 38 de 39 requisitos y criterios tienen al menos una tarea (97,4 %). Con tarea **y** prueba
sin vacíos: 35 de 39 (89,7 %). Sin tarea: FR-007.

---

## Revisión 2: coherencia entre spec, plan y contratos

| Tema | spec.md | plan.md | research / data-model | openapi y contrato de módulos | ADR | Veredicto |
|---|---|---|---|---|---|---|
| **429 del bloqueo** (propio, mismo formato, distinto del genérico) | FR-016, H3-E5 | Fila III de la verificación | D4: tabla 401 / 429 | `ConsultaNoAutorizada` y `ConsultaBloqueada`, `ProblemaConsulta` con `status` 401 o 429 | ADR-016: «una 429 para el bloqueo» | **Alineado**. Matiz M1 (el tiempo revela el límite) |
| **Evento único por bloqueo** | FR-026, SC-008 | Fila I | D7: `SEGUIMIENTO_BLOQUEADO` «una vez por bloqueo»; data-model §6 | Sin evento en el contrato (correcto) | ADR-016: «y un evento» | **Alineado**. Matices A3 (la persistencia del contador) y M9 (crecimiento del historial); resto de redacción en B5 |
| **Estado «Archivado»** | FR-013, FR-019, H3-E8, H4-E2 | Resumen y fase 3 | D6 (precedencia), D5; data-model §5.5 | `SeguimientoPublico.estado` incluye `ARCHIVADO`; `PasoPublico` «Archivado» | — | **Alineado en el resultado**, con tres puntos abiertos: precedencia solo en research (M2), dato de archivo que llega recién en la fase 3 (M7) y la redacción de FR-023 frente a la marca en las derivaciones (A1) |
| Contrato de módulos frente a D1 | — | — | D1 | `api-publica-modulos.md` | — | Incoherencia A4 (tipo `ConsultaAcceso` en Respuestas) |
| Número de rutas | — | «12 nuevas (2 públicas)» | — | 12 operaciones nuevas contadas | — | Correcto |
| Plazos y fases | — | Fases 0 a 5 con fechas | — | — | — | Coinciden con `tasks.md` |

No se encontraron otras contradicciones de terminología (`Respuesta`, `Archivo`, `Intento de consulta`,
`Conformidad`) ni de valores (límites 5/15/15 y 20/60/60, texto 1 a 5000, motivo 1 a 2000).

---

## Revisión 3: fase 5 y migración 013

**Resultado: se cumple.** Ninguna tarea de las fases 0 a 4 menciona la conformidad, la tabla
`conformidad_voucher` ni la migración 013 como dependencia:

- T091 (fase 3) comprueba «archivado» en derivar, confirmar, devolver y responder; **no** en la conformidad.
- T021 y T027 definen `conCosto` y `sinVoucher` en el puerto `ConsultaExpedientes` de Respuestas (fase 1)
  aunque solo los usa T126. Es un adelanto de un campo, no una dependencia de la fase 5.
- La migración `013` aparece solo en T124 y T118 (más T131, de verificación).
- T122 (fase 5) **amplía** la prueba T046 (fase 2); la dirección de la dependencia es de 5 hacia 2.
- Si se recorta la fase 5: no se aplica `013`, sin hueco de numeración (011 y 012 ya están aplicadas).

Observaciones: M3 (la dependencia inversa está mal descrita), M6 (la evidencia de SC-002 y SC-011 para la
conformidad se pierde si se recorta) y B-nota: T112 y T113 (fase 4) no mencionan la conformidad, correcto.

---

## Revisión 4: regresión de 003

| Elemento de 003 | Tarea | Verificación | Estado |
|---|---|---|---|
| Bandeja (pendientes) | T082 | mismos resultados y conteos sin archivados; `EXPLAIN` con 20 000 derivaciones | **Cubierto** |
| Enviados | T082 | ídem | **Cubierto** (en la misma tarea; recomendable un caso separado, ver B2) |
| `ConsultaAcceso.accesoDeArea` | T081 | mismos `datos`, `documentos`, `voucher`, `motivo`; agrega `archivado` | **Cubierto** |
| `ConsultaAcceso.contarPendientesDeAccion` | T081, T083 | excluye lo archivado; desactivar un área | **Cubierto** |
| Disparadores y migraciones de 002 y 003 | T073 | `migraciones*.test.ts` siguen verdes | **Cubierto** |
| Lista «por derivar», marcar revisado | T084 | filtro y negación | **Cubierto** |
| Suite completa y E2E de 001 a 003 | T099 | comparación con la línea base de T001 | **Cubierto** |
| Rendimiento de 003 | T100 | `derivacion.k6.js` | **Cubierto** (manual) |
| Descarga de Mesa de Partes con archivado | — | — | **No cubierto** (B2) |
| Recorrido interno de 003 con archivado | — | — | **No cubierto** (B2) |

---

## Revisión 5: ADR-011, ADR-012, ADR-015 y módulos

| Regla | Tareas revisadas | Resultado |
|---|---|---|
| **ADR-011** (actuación y evento en una transacción) | T022, T056, T076, T090, T126, T060 | Cumple para respuesta, conformidad y archivo. **A3**: la reserva de contadores no debe quedar dentro de la unidad de trabajo y T060 no lo dice; **M9** sobre crecimiento. La reserva fuera de la transacción es una excepción **correcta** a ADR-011 (no es una actuación sobre el expediente) y debe quedar escrita |
| **ADR-012** (escritura única, huella, `link`) | T023, T027, T029, T030, T049, T057 | **Sin contradicciones.** Documentos de respuesta por el almacén de Recepción, huella antes de cada descarga, verificación con varias fuentes (T030, T017). Nota: T030 cambia la firma de `crearModuloRecepcion`; la prueba de FR-033 de 003 debe seguir pasando (cubierto por T017 y T099) |
| **ADR-015** (Derivación fuente única de la regla de acceso) | T026, T081, T086, T088 | La regla sigue en Derivación y `Acceso` solo gana un campo. **A4**: `respuestas` no declara su propio puerto de acceso y el contrato tipa con un tipo de Derivación |
| **Sin imports entre módulos** | T007, T008, T062, T063, T064, T087, T089 | La inyección está bien planteada en T026, T062, T063 y T087. **A5**: las reglas de T007 y T008 son insuficientes para hacerla cumplir. Los adaptadores de T027, T064 y T089 importan solo `index.ts` de proveedores sin ciclo, como en 003 |

Otras revisiones de arquitectura sin hallazgo: las migraciones 010, 012 modifican tablas de otros esquemas
(`notificaciones.envio`, `recepcion.expediente`, `derivacion.derivacion`); hay precedente en 003 (migración
008), así que no se marca. `consulta` no escribe ninguna tabla ajena.

---

## Verificación de campos con restricción (`data-model.md`)

| Campo | Ubicación canónica | Tareas que lo implementan | Notas |
|---|---|---|---|
| `respuesta.texto` (1 a 5000) | §1.1 | T010, T020 | Coincide con `NuevaRespuesta.texto` |
| `respuesta.corrige_id` | §1.1 | T010, T020 | |
| `respuesta.clave_idempotencia` | §1.1 | T010 | |
| `respuesta.envio_id` | §1.1 | T010 | |
| `respuesta.area_nombre`, `respuesta.responsable_id` | §1.1 | **sin cita** | B1 |
| `documento_respuesta.tipo_mime`, `.tamano_bytes`, `.sha256`, `.ruta`, `.expediente_id` | §1.2 | T010 | |
| `documento_respuesta.nombre_original` (1 a 255) | §1.2 | **sin cita** | B1 |
| `contador_intento.tipo`, `.clave`, `.intentos`, `.bloqueado_hasta` | §2.1 | T059 | |
| `contador_intento.ventana_desde` | §2.1 | **sin cita** | B1 |
| `archivo_expediente.expediente_id`, `.titulo`, `.motivo` (1 a 2000) | §3.1 | T085 | Coincide con el contrato |
| `archivo_expediente.area_id`, `.archivado_por`, `.archivador_rol` | §3.1 | **sin cita** | B1 |
| `derivacion.archivada_en` | §3.2 | T085 | A1 |
| `expediente.archivado_en` | §3.3 | T085 | |
| `expediente.archivado_por` (CHECK en pareja) | §3.3 | **sin cita** | B1 |
| `conformidad_voucher.resultado`, `.motivo`, `.sin_voucher`, `.clave_idempotencia` | §4.1 | T124 | Coincide con `NuevaConformidad` |

No se detectaron restricciones de las tareas que contradigan el modelo.

---

## Problemas de la constitución

| Principio | Estado | Detalle |
|---|---|---|
| I Trazabilidad | Cumple | Eventos para cada actuación; ver A3 y M9 |
| II Identidad del expediente | Cumple con reserva | A1 (marca en derivaciones frente a FR-023) |
| III Especificación primero | **No cumple** | C1; M2 (regla sin confirmar escrita fuera de la spec) |
| IV Protección de datos | Cumple | IP solo como HMAC; clave nunca en URL ni registros; A2 y M1 son refinamientos |
| V Legalidad | Cumple | B7 |
| VI Simplicidad | Cumple | Sin dependencias ni contenedores nuevos |
| VII Calidad verificable | Cumple con vacíos | M4, M5, M6, B6 |
| VIII Arquitectura viva | **No cumple** | C2 |

---

## Tareas sin requisito asociado

Ninguna tarea de las fases 1 a 5 carece de historia o requisito. Las tareas de base (T001 a T012) y cierre
(T102 a T117) dan soporte transversal. Las tareas que **no** tienen una historia de la spec pero son
necesarias: T030 (verificación con varias fuentes), T066 (limpieza de contadores) y T114 (nota de despliegue).

---

## Métricas

| Métrica | Valor |
|---|---|
| Requisitos totales (FR y SC) | 39 (28 FR y 11 SC) |
| Tareas totales | 131 |
| Cobertura (al menos una tarea) | 97,4 % (38 de 39) |
| Cobertura con tarea y prueba | 89,7 % (35 de 39) |
| Ambigüedades | 2 (M2, M1) |
| Duplicaciones | 0 |
| Hallazgos críticos | 2 |
| Hallazgos altos | 5 |
| Campos con restricción sin cita | 8 |

---

## Próximas acciones

1. **Antes de implementar** (bloquean): C1 (aprobar la spec), C2 (adelantar T112 y T113, o registrar la
   excepción), A1 (reconciliar FR-023 con la marca `archivada_en`), A2 y A3 (orden y alcance transaccional
   de las reservas), A4 y A5 (puerto de acceso de Respuestas y reglas de dependency-cruiser).
2. **Corrección rápida de `tasks.md`**: M3, M4, M5, M6, M7, M8, B1, B2 (texto y casos de prueba, sin cambiar
   el calendario).
3. **Decisiones pequeñas**: M1 (qué hacer con el tiempo en el 429), M2 (precedencia de estados en la spec),
   M9 (nota en ADR-016).
4. Sugerencias de comando: `/speckit-specify` (refinar FR-013, FR-023 y el estado), `/speckit-plan` (A4, A5 y
   M8 en D1 y el contrato) y edición manual de `tasks.md` para el resto.

¿Desea que proponga las ediciones concretas para los 8 hallazgos de mayor severidad (C1, C2, A1 a A5 y M1)?
Este informe no aplicó ninguna.


---

## Resolución

Fecha: 2026-12-11. Las correcciones se aplicaron solo sobre documentos (spec, plan, research, data-model, contratos, tareas); no se generó código de la funcionalidad ni se hizo commit. **Decisión del usuario: el 429 se queda sin hora** (sin `Retry-After`, sin `reintentarEn`, sin tiempo restante).

| Hallazgo | Qué se cambió | Dónde |
|----------|---------------|-------|
| **C1** | El estado de la spec pasa de «Borrador» a «Aprobada (2026-12-11)». | `spec.md:L7` |
| **C2** | La excepción de actualizar `docs/` en la fase 4 se registra en el seguimiento de complejidad. T116 (actualizar docs de arquitectura) queda **obligatoria y antes del PR**; solo T117 (diagramas SVG / componentes-arquitectonicos.md) queda opcional. | `plan.md` (seguimiento de complejidad); `tasks.md` T112, T113, T116, T117 y el resumen «(1 opcional: T117)» |
| **A1** | Se reformula FR-023: las derivaciones no cambian de estado ni de datos de negocio; solo se escribe una vez la marca `archivada_en`, única excepción al FR-006 de 003. | `spec.md` FR-023; `plan.md`; `research.md` D5; `data-model.md` §3.2 |
| **A2** | Orden de reservas: se reserva primero el contador de **origen**; si está bloqueado se responde 429 sin tocar el contador del código; si el bloqueado es el del código, se devuelve (refund) la reserva del origen. | `research.md` D2; `data-model.md` §2.1; `tasks.md` T042, T043 (caso «origen bloqueado») |
| **A3** | Las reservas son sentencias autónomas con `pool` (nunca `clienteActual`), fuera de la unidad de trabajo y sin bloqueo de fila durante Argon2id; deben persistir aunque falle el evento. | `research.md` D2; `data-model.md` §2.1; `tasks.md` T042, T043 (reserva autónoma, sin bloqueo, fallo del evento), T060 (reescrita) |
| **A4** | `respuestas` declara su propio puerto `AccesoDeArea` (lo satisface estructuralmente `crearConsultaAcceso(pool)`) en lugar de usar `ConsultaAcceso`. | `contracts/api-publica-modulos.md` (`acceso: AccesoDeArea`, tabla de puertos, grafo); `research.md` D1; `tasks.md` T021 (`acceso-de-area.port.ts`), T024, T032 |
| **A5** | Se amplía la regla: además de `consulta` → `respuestas`, se prohíben en dependency-cruiser `consulta` → `derivacion`, `respuestas` → `derivacion` y `derivacion` → `respuestas` / `consulta` (reglas `consulta-sin-respuestas`, `consulta-sin-derivacion`, `respuestas-sin-derivacion`, `derivacion-sin-respuestas-ni-consulta`), manteniendo la prueba de «dos `index.ts` a la vez» fuera de `aplicacion.ts`. **Verificación**: con las cuatro reglas añadidas en una configuración temporal (sin tocar `backend/.dependency-cruiser.cjs`), `depcruise src scripts` sobre el código real dio «no dependency violations found (264 modules, 1096 dependencies cruised)»; sobre un árbol de prueba con imports prohibidos, las reglas dispararon 5 violaciones esperadas y no marcaron los imports a `recepcion`. | `tasks.md` T007, T008; `contracts/api-publica-modulos.md` («Reglas de dependency-cruiser») |
| **M1** | El 429 no lleva `Retry-After` ni `reintentarEn` ni hora; mensaje «Vuelva a intentarlo más tarde». Se retira la cabecera y el campo del contrato. | `spec.md` FR-016 y H3-E5; `research.md` D4; `contracts/openapi.yaml` (respuesta `ConsultaBloqueada`); `tasks.md` T044, T065, T070 |
| **M3** | Se corrige la dependencia de la fase 5: depende de las fases 0, 1 y 3 y no se trabaja en paralelo con ellas. | `tasks.md` líneas 297 y 308 (sección de dependencias) |
| **M4** | Se añaden pruebas de integración de los 409 por expediente archivado (responder, registrar conformidad, archivar de nuevo, derivar, confirmar/devolver) y el caso H1-E8/FR-005. | `tasks.md` T015, T076; T101 |
| **M8** | Se eliminan del OpenAPI las cuatro rutas de 003 repetidas y la etiqueta «Cambios en la 003»; los cambios se describen en `info.description` y se añade `components.responses.ExpedienteArchivado`. T094 incorpora solo las rutas nuevas, sin repetir las de 003. | `contracts/openapi.yaml`; `tasks.md` T094 |

**Sin acción (quedan como observaciones):** M2, M5, M6, M7, M9 y B1 a B7. No se modificó ningún documento por ellos.
