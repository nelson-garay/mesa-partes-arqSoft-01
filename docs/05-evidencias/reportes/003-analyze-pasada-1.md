# `/speckit-analyze` · 003-derivacion-expedientes · pasada 1

**Fecha**: 2026-12-08 · **Artefactos**: `spec.md`, `plan.md`, `tasks.md` (168 tareas),
`data-model.md`, `contracts/`, constitución v1.1.0 · **Resultado**: 1 crítica, 3 altas, 5 medias y
4 bajas. Todas corregidas el mismo día (sección final).

## Hallazgos

| ID | Categoría | Severidad | Dónde | Resumen |
|---|---|---|---|---|
| C1 | Constitución (III) | CRÍTICA | spec.md:7 | La spec estaba en "Borrador"; la constitución exige una spec aprobada antes de implementar |
| H1 | Cobertura / seguridad | ALTA | Clarificación 4, FR-013, research D5, T091 | El voucher debía verse solo con una derivación de **atención**, pero `Acceso` no lo distinguía: un área de conocimiento lo habría descargado. Sin tareas ni pruebas; T091 era ambigua |
| H2 | Citas al modelo | ALTA | data-model › `derivacion`, T017 | Sin cita: `operacion_id`, `responsable_id`, `responsable_area_id`, `recibida_por`, `cerrada_por` y `deriva_desde_id` |
| H3 | Subespecificación | ALTA | T026, T027 | La dependencia obligatoria de Administración rompía `crear-admin-inicial.ts`, `sembrar-usuarios-perf.ts` y `crear-administrador-inicial.test.ts`, que no tenían tarea |
| M1 | Inconsistencia | MEDIA | Punto de control de US1 | Exigía el recorrido (QS-22), que se construye en US3 |
| M2 | Subespecificación | MEDIA | T032, `ResumenExpediente` | RN-04 se probaba con un expediente "archivado" que no existe en la 003 |
| M3 | Cobertura (Principio I) | MEDIA | T042, T135 | Sin prueba de atomicidad al confirmar la recepción |
| M4 | Cobertura | MEDIA | FR-029 | Sin tarea explícita |
| M5 | Subespecificación | MEDIA | T155 | La precarga de rendimiento no indicaba rol, eventos ni el efecto en la verificación del historial |
| L1 | Inconsistencia | BAJA | plan.md | "ADR-015 propuesta", "RN-03 y RN-04 como propuesta" y "D1–D15" |
| L2 | Inconsistencia | BAJA | data-model › Relaciones | Faltaban `bloquearActivas` y `contarVigentesDeArea` |
| L3 | Constitución (III) | BAJA | T044, T061, T069 | Implementan el aviso de área sin personal, que sigue siendo propuesta, sin marcarlo |
| L4 | Estilo | BAJA | T001 | Una sola tarea tocaba unos 10 archivos |

**Métricas antes de corregir**: 40 requisitos (32 FR y 8 SC); 39 con al menos una tarea (97,5 %);
FR-029 sin tarea explícita y FR-013 parcial; 0 duplicaciones; 2 ambigüedades.

## Correcciones aplicadas (2026-12-08)

Decisiones del responsable y cambios hechos solo en los artefactos de la 003:

| ID | Corrección |
|---|---|
| C1 | `spec.md`: **Aprobada (2026-12-08)**; los [PENDIENTE] siguen marcados |
| H1 | Decisión: el voucher y la constancia "recibido sin voucher" solo con una derivación vigente de ATENCION; con solo conocimiento, 403 `VOUCHER_SOLO_ATENCION` y `ACCESO_DENEGADO`. En research D5, `Acceso.voucher` en data-model y api-publica, y openapi. Tareas: T012, T014, T020, T088, T089, T100, T101, T106 ajustadas; T091 aclarada; nuevas T172 (integración) y T173 (componentes) |
| H2 | T017 cita los seis campos |
| H3 | T169, T170 y T171, una por archivo; los scripts usan `crearConsultaAcceso(pool)`, nunca un 0 fijo |
| M1 | El punto de control de US1 verifica QS-22 sin el recorrido, que se comprueba en US3 |
| M2 | RN-04 **pospuesta a la 005**, sin campo reservado: FR-007, research D16, plan, data-model y T032 |
| M3 | Nueva T174 en `atomicidad.test.ts` |
| M4 | T008 incluye el caso de FR-029 |
| M5 | T155 y el plan: precarga solo para la base de rendimiento, con `postgres`, sin eventos, y sin evaluar ahí la verificación de integridad |
| L1 | plan.md: ADR-015 aprobada, RN-03 y RN-04 al día, D1–D16 |
| L2 | data-model: `bloquearActivas` y `contarVigentesDeArea` |
| L3 | T044, T061 y T069 marcados "propuesta, pendiente de validación" |
| L4 | T001 dividida en T001a (quickstart), T001b (diseño interno) y T001c (C4 nivel 3) |

**Después de corregir**: 176 tareas (US1 56, US2 24, US3 22, US4 17, US5 7), 40 de 40 requisitos
con tarea. Pendiente: una segunda pasada de `/speckit-analyze` para confirmar.
