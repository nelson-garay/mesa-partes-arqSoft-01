# Análisis de coherencia de 002-recepcion-expedientes — pasada 2

**Fecha**: 2026-12-02 · **Comando**: `/speckit-analyze` · **Rama**: `002-recepcion-expedientes`
(sobre `cf0195b` más las correcciones sin confirmar de esta pasada) · **Constitución**: v1.1.0 ·
**Pasada anterior**: [002-analyze-pasada-1.md](002-analyze-pasada-1.md)

**Alcance**: los mismos artefactos que la pasada 1. Este informe verifica cómo quedó cada
hallazgo de la pasada 1 tras las correcciones, con las decisiones del responsable, y repite las
comprobaciones automáticas. No hay `.specify/extensions.yml`, así que no hubo *hooks*.

---

## 1. Decisiones del responsable aplicadas

| Hallazgo | Decisión |
|---|---|
| C1 | Tareas de FR-019: aviso de finalidad configurable, marcado "pendiente de validación institucional" y sin texto legal definitivo; prueba E2E; pruebas de razón social y RUC por la web |
| C2 y C4 | Los dos `.drawio.svg` se agregan a la tabla de `docs/` del plan y a una tarea de pulido; los SVG los regenera el responsable aparte |
| F1 | Spec: "hasta 8 intentos con esperas crecientes, en un plazo máximo de 24 horas"; la configuración (12,3 a 18,2 h) se mantiene |
| F2 | Falta el voucher → 422 |
| F3 | Clave incorrecta al pedir el cargo → 404 con el mismo mensaje que "no existe" |
| F4 | Token ya usado → 401 `TOKEN_INVALIDO` |
| MEDIOS | Todos se corrigen. SC-002 pasa a un escenario manual del quickstart con 10 registros cronometrados; SC-001 pasa a una tarea manual de pulido con la fecha PENDIENTE con el instituto |
| BAJOS | Se corrigen solo si no cambian ninguna decisión |

## 2. Estado de los hallazgos de la pasada 1

| ID | Sev. (pasada 1) | Estado | Cómo quedó |
|---|---|---|---|
| C1 | CRÍTICO | ✅ Resuelto | T117 (archivo `backend/config/aviso-finalidad-datos.txt` con texto **provisional** "PENDIENTE DE VALIDACIÓN INSTITUCIONAL", sin redacción legal), T119 (lector), T076 (`GET /publico/aviso-datos`), T080 (`AvisoFinalidadDatos`), T060 (contrato), T061 (integración), T065 y T085 (componentes), **T118 (E2E)** y T086. Variables `AVISO_DATOS_RUTA` y `AVISO_DATOS_VALIDADO=false` en T002 y en el plan. Contrato: ruta y esquema `AvisoDatos` con `pendienteValidacion`. Research D12 documenta la decisión. Razón social y RUC por la web: T061, T065 y QS-6 |
| C2 | CRÍTICO | ✅ Resuelto en la planificación | `img/componentes-arquitectonicos.drawio.svg` está en la tabla de `docs/` del plan, con los cambios que debe tener, y en la tarea de pulido **T120**. El SVG sigue desactualizado hasta que se ejecute T120 (lo regenera el responsable) |
| C4 | MEDIO | ✅ Resuelto en la planificación | `img/nivel2-contenedores.drawio.svg` está en la tabla del plan y en T120. **Nota**: la frase "[PENDIENTE: se confirma en el plan]" solo existe **dentro del SVG**; `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` no la contiene, así que no había texto que quitar fuera del diagrama. Se quita al regenerarlo (T120) |
| F1 | ALTO | ✅ Resuelto | spec.md, Supuestos: "hasta 8 intentos con esperas crecientes, en un plazo máximo de 24 horas". La configuración de 12,3 a 18,2 h cumple ese máximo |
| F2 | ALTO | ✅ Resuelto | Contrato: `VOUCHER_OBLIGATORIO` pasa a un `422` propio; el `409` queda para `TIPO_NO_OFRECIBLE` y `SIN_DOCUMENTOS`. T060 y T061 esperan 422 `VOUCHER_OBLIGATORIO` |
| F3 | ALTO | ✅ Resuelto | T061: clave incorrecta y expediente inexistente → **404 con el mismo cuerpo**. El contrato ya lo definía así y ahora lo dice explícitamente ("mismo estado y mismo cuerpo") |
| F4 | ALTO | ✅ Resuelto | T061: token ya usado con otra `Idempotency-Key` → 401 `TOKEN_INVALIDO`; T060 lo incluye |
| F5 | MEDIO | ✅ Resuelto | Plan, tabla "Límites (FR-022)": `RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP` y `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN`. Research D8: la tabla de límites tiene una columna con el nombre de cada variable |
| F6 | MEDIO | ✅ Resuelto | `RATE_LIMIT_PUBLICO_CARGO_IP=20` por hora en research D8, en el plan, en T002 y en el contrato (descripción de `POST /publico/expedientes/{id}/cargo`); se aplica en T075 y se prueba en T062 |
| E1 | MEDIO | ✅ Resuelto | **T121**: prueba de usabilidad manual de SC-001, con la fecha PENDIENTE con el instituto; no bloquea la integración |
| E2 | MEDIO | ✅ Resuelto | T093, T095 y T097: filtros por rango de fechas (con el borde de medianoche en Lima), tipo de trámite y estado de revisión, y búsqueda por código |
| E3 | MEDIO | ✅ Resuelto | Research D6: el formulario muestra **siempre** el aviso "si el código no llega en unos minutos, … pida otro código más tarde o presente su trámite en ventanilla". Se implementa en T080, se prueba en T065 y se verifica en QS-23. No cambia el contrato ni el envío asíncrono |
| E4 | MEDIO | ✅ Resuelto | T061 (entidad con razón social y RUC por la web; solo uno de los dos → 400), T065 y QS-6 |
| C3 | MEDIO | ✅ Resuelto | T002: cada grupo pendiente lleva en `.env.example` el comentario "Valor inicial PENDIENTE DE VALIDACIÓN por el instituto" (con D-01 para el modo de la fecha). T112: sección "Valores pendientes de validación por el instituto" en el README |
| E5 | BAJO | ✅ Resuelto | Quickstart §2.1: 10 registros presenciales cronometrados (SC-002), incluidos en T115 |
| I1 | BAJO | ✅ Resuelto | Research D7 y D12 usan los nombres de tasks.md (`tests/integration/…/*.test.ts`) |
| I2 | BAJO | ✅ Resuelto | Plan, estructura: `tests/fixtures/archivos/fabrica.ts`, que genera los archivos en memoria |
| I3 | BAJO | ✅ Resuelto | Plan, estructura: `intervalo-reintentos.ts` |
| I4 | BAJO | ✅ Resuelto | T094: "el detalle (con los envíos y su `causa`)", sin una ruta de envíos que no existe |
| A1 | BAJO | ✅ Resuelto | Research D11: "envío reintentado" = `NOTIFICACION_FALLIDA` con `definitivo: false` e `intento: n`, seguido del registro del intento `n + 1` |
| A2 | BAJO | ✅ Resuelto | Plan y research D8: las ventanas son fijas (una hora; 15 minutos para confirmar) y lo configurable es el máximo |

Ningún BAJO cambiaba una decisión, así que no hubo que consultar ninguno.

## 3. Comprobaciones automáticas repetidas

| Comprobación | Resultado |
|---|---|
| Formato de las tareas (casilla, ID, [P], [USn], ruta) | 121/121 correctas; sin IDs repetidos |
| Variables de configuración de `tasks.md` que no están en `plan.md` | **0** de 35 |
| Campos de `data-model.md` sin cita `data-model.md › entidad.campo` en una tarea | **0** de 84 |
| Contrato `contracts/openapi.yaml` con `@redocly/cli lint` | Válido, 0 errores (solo avisos de estilo, igual que en 001) |
| Estados de T061 frente al contrato (422 voucher, 404 cargo, 401 token) | Coinciden |
| Diagramas `.drawio.svg` en la tabla de `docs/` del plan y en una tarea | Sí (plan y T120) |
| Restos de valores viejos ("13 rutas", "6 públicas", "durante 24 horas", `.int.test.ts`) | Ninguno |

## 4. Hallazgos nuevos de la pasada 2

| ID | Categoría | Severidad | Ubicación | Resumen | Recomendación |
|---|---|---|---|---|---|
| N1 | Trazabilidad | BAJO | tasks.md | FR-003, FR-006, FR-021, SC-003, SC-004, SC-006, SC-009 y SC-010 tienen tareas y pruebas (sección 5), pero ninguna tarea los nombra por su ID; se reconocen por el contenido | Opcional: agregar el ID entre paréntesis en las tareas que los cubren (por ejemplo, T034 → SC-003, SC-010; T025 → SC-009) |
| N2 | Operación | BAJO | research.md D9 y D12; `backend/Dockerfile` (`COPY config ./config`); quickstart QS-22 | `dias-no-habiles.txt` y `aviso-finalidad-datos.txt` van dentro de la imagen del backend, igual que las listas de contraseñas de 001. Cambiarlos no requiere tocar el código, pero sí reconstruir la imagen (`docker compose build backend`). QS-22 ya lo dice | Que T112 lo diga explícitamente en el README, dentro de "dónde se cambia cada uno". No cambia ninguna decisión |

No hay hallazgos CRÍTICOS, ALTOS ni MEDIOS nuevos.

## 5. Cobertura de requisitos (actualizada)

| Requisito | Tareas (implementación · pruebas) | Cambios desde la pasada 1 |
|---|---|---|
| FR-001, FR-002 | T076, T081 · T061, T065, T066 | — |
| FR-003 | T073, T081 · T059, T061, T066 | — |
| FR-004 | T068–T071 · T058, T059, T061 | Aviso si el código no llega (T080, T065) |
| FR-005 | T048, T073 · T030, T060, T061 | 422 `VOUCHER_OBLIGATORIO` |
| FR-006 | T048, T054 · T030, T097 | — |
| FR-007 | T051, T075, T078 · T011, T032, T061, T065, T067 | — |
| FR-008, FR-009 | T014, T053, T056, T100, T103 · T012, T033, T034, T093, T096 | — |
| FR-010 a FR-012 | T087, T089, T092 · T082, T084, T086, T095 | — |
| FR-013, FR-014 | T048, T054, T056 · T027, T034, T082, T084 | — |
| FR-015 | T048, T049 · T028 | — |
| FR-016, FR-017 | T050, T052, T088 · T029, T031, T061, T084 | 404 con el mismo cuerpo |
| FR-018 | T038, T056 · T018, T034 | — |
| **FR-019** | **T117, T119, T076, T080**, T048, T092 · **T118**, T061, T065, T085, T086 | ✅ Completo (antes parcial) |
| FR-020 | T099, T100 · T095, T096 | — |
| FR-021 | T035 · T026 | Marca de pendiente (T002, T112) |
| FR-022 | T075 · T062 | Límite del cargo; variables en el plan |
| FR-023, FR-024 | T039–T047, T102 · T019–T024, T061, T095 | Spec alineada (F1) |
| **FR-025** | T099, T106 · T093, T095, T097, T098 | ✅ Completo (antes parcial) |
| FR-026 | T099–T101 · T093, T095, T098 | — |
| FR-027, FR-028 | T013, T037, T044, T055, T056 · T016, T017, T022, T034, T061, T063 | Redacción de reintentos (A1) |
| **SC-001** | **T121** (manual; fecha PENDIENTE) | ✅ Con tarea (antes sin cobertura) |
| **SC-002** | Quickstart §2.1 en T115 · T086 | ✅ Completo (antes parcial) |
| SC-003 a SC-010 | Igual que en la pasada 1 | — |

## 6. Alineación con la constitución (actualizada)

| Principio | Pasada 1 | Pasada 2 | Motivo |
|---|---|---|---|
| I. Trazabilidad total | ✅ | ✅ | A1 aclarado |
| II. Identidad del expediente | ✅ | ✅ | — |
| III. Especificación primero | ⚠️ | ✅ | La spec se actualizó antes que el resto (F1); los pendientes se marcan en `.env.example` y en el README (C3); el aviso de datos es provisional y no redacta texto legal |
| IV. Protección de datos y seguridad | ❌ | ✅ | Aviso de finalidad (Ley 29733) con tareas y pruebas; límite contra intentos repetidos en el cargo con clave; el 404 no revela si el expediente existe |
| V. Legalidad del procedimiento | ✅ | ✅ | El 422 del voucher se describe como requisito del formulario, no como rechazo del ingreso |
| VI. Simplicidad operable | ✅ | ✅ | Sin contenedores ni servicios nuevos |
| VII. Calidad verificable | ⚠️ | ✅ | Pruebas alineadas con el contrato; filtros, RUC por la web, SC-001 y SC-002 cubiertos |
| VIII. Arquitectura documentada y viva | ❌ | ✅ | Los dos diagramas están en la tabla de `docs/` del plan y en T120. Al cerrar la funcionalidad hay que comprobar que T120 se ejecutó, porque hoy los SVG siguen desactualizados |

## 7. Métricas

| Métrica | Pasada 1 | Pasada 2 |
|---|---|---|
| Requisitos (FR + SC) | 38 | 38 |
| Tareas | 116 | 121 (T117 a T121 nuevas) |
| Requisitos con al menos una tarea | 37/38 (97,4 %) | **38/38 (100 %)** |
| Requisitos con cobertura parcial | 3 | 0 |
| Campos del modelo citados | 84/84 | 84/84 |
| Hallazgos CRÍTICOS / ALTOS / MEDIOS / BAJOS | 2 / 4 / 8 / 7 | **0 / 0 / 0 / 2** |

## 8. Archivos modificados para esta pasada (sin confirmar)

- `specs/002-recepcion-expedientes/spec.md` (Supuestos: reintentos)
- `specs/002-recepcion-expedientes/plan.md`
- `specs/002-recepcion-expedientes/research.md` (D6, D7, D8, D11, D12)
- `specs/002-recepcion-expedientes/contracts/openapi.yaml`
- `specs/002-recepcion-expedientes/quickstart.md` (QS-6, QS-22, QS-23 y §2.1)
- `specs/002-recepcion-expedientes/tasks.md`
- `docs/05-evidencias/reportes/002-analyze-pasada-2.md` (este informe)

No se editaron los `.drawio.svg` ni `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md`, que no
contiene la nota a quitar.

## 9. Próximas acciones

No quedan hallazgos CRÍTICOS, ALTOS ni MEDIOS: se puede pasar a `/speckit-implement`
(Fase 1). Los dos BAJOS (N1 y N2) son opcionales y pueden resolverse durante la implementación.
Antes de cerrar la funcionalidad hay que regenerar los diagramas (T120) y fijar con el instituto
la fecha de la prueba de usabilidad (T121).
