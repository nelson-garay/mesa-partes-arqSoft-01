# `/speckit-analyze` · 003-derivacion-expedientes · pasada 2

**Fecha**: 2026-12-08 · **Artefactos**: `spec.md` (aprobada), `plan.md`, `tasks.md` (176 tareas),
`data-model.md`, `contracts/`, constitución v1.1.0 · **Antes**: [pasada 1](003-analyze-pasada-1.md),
con sus 13 correcciones aplicadas y verificadas.

**Resultado**: 0 críticas, 1 alta, 3 medias y 2 bajas. Cobertura: 40 de 40 requisitos (100 %).
Todas se corrigieron el mismo día.

## Hallazgos

| ID | Categoría | Severidad | Dónde | Resumen |
|---|---|---|---|---|
| H1 | Citas al modelo | ALTA | data-model › `derivacion.area_sugerida_id`, `derivacion.creada_en` · T017, T071 | Dos reglas del modelo sin cita en la tarea que las implementa |
| I1 | Inconsistencia | MEDIA | spec.md, H2-E2 | "Incluido el voucher" sin la condición de atención, contra la regla de research D5 |
| I2 | Inconsistencia | MEDIA | T001a, T163, T165, punto de control de US2 | El escenario nuevo del voucher no tenía número y los rangos decían QS-1 a QS-24 |
| U1 | Caso límite sin definir | MEDIA | spec.md, caso límite de devolver a un área desactivada | Una derivación de conocimiento recibida, sin poder derivar (FR-016) ni devolver, quedaba vigente para siempre y bloqueaba la desactivación del área |
| C1 | Cobertura | BAJA | T041, T134 | Sin prueba de concurrencia entre desactivar un área y devolver hacia ella |
| S1 | Redacción | BAJA | T014 | Faltaba una coma |

La constitución se cumple. U1 era el único punto cercano al Principio III; ahora queda marcado
[PENDIENTE].

## Correcciones aplicadas (2026-12-08)

| ID | Corrección |
|---|---|
| H1 | T017 cita `derivacion.area_sugerida_id` y `derivacion.creada_en`; T071 cita `area_sugerida_id` (solo en el ingreso) |
| I1 | H2-E2: "incluido el voucher, si la derivación es para atención" |
| I2 | El escenario del voucher es **QS-25**, en T001a, T163, T165 y la prueba independiente y el punto de control de US2 |
| U1 | **Decisión del responsable**: para desactivar un área solo cuentan las derivaciones que **requieren acción** (PENDIENTE_RECEPCION de cualquier finalidad, o RECIBIDA de ATENCION). Una de conocimiento ya recibida no bloquea, pero sigue vigente para el acceso (FR-026). Marcado **[PENDIENTE] de validación con el instituto**. Se renombró el puerto a `DerivacionesPendientesDeArea`, la consulta a `contarPendientesDeAccion` y el campo del 409 a `derivacionesPendientes`. Cambios en la spec (caso límite y Supuestos), research D16, plan, data-model, `api-publica-modulos.md`, la ADR-015 en `07-decisiones-arquitectonicas.md` y las tareas T001a a T001c, T009, T010, T012, T025 a T027 y T030 |
| C1 | T134 incluye desactivar el área de origen contra devolver hacia ella |
| S1 | T014 corregida |

**Después de corregir**: 176 tareas (sin tareas nuevas; solo ajustes), 40 de 40 requisitos con
tarea, 0 críticas. Listo para `/speckit-implement`.
