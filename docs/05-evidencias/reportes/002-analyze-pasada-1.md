# Análisis de coherencia de 002-recepcion-expedientes — pasada 1

**Fecha**: 2026-12-02 · **Comando**: `/speckit-analyze` · **Rama**: `002-recepcion-expedientes`
(commit `cf0195b`) · **Constitución**: v1.1.0

**Artefactos analizados**: `specs/002-recepcion-expedientes/` (`spec.md`, `plan.md`,
`research.md`, `data-model.md`, `contracts/openapi.yaml`, `contracts/api-publica-modulos.md`,
`quickstart.md`, `tasks.md`), `.specify/memory/constitution.md`, los documentos de `docs/` que
modifica el plan y los diagramas `img/componentes-arquitectonicos.drawio.svg` e
`img/nivel2-contenedores.drawio.svg`.

**Alcance**: análisis de solo lectura. No se modificó ningún archivo salvo este informe. No hay
`.specify/extensions.yml`, así que no hubo *hooks*.

**Severidad**: CRÍTICO (contradice un DEBE de la constitución o deja sin cobertura un requisito
básico), ALTO (conflicto entre artefactos o prueba que no se puede cumplir tal como está
escrita), MEDIO (cobertura incompleta, deriva de nombres, caso límite poco especificado), BAJO
(redacción o redundancia sin efecto en la ejecución).

---

## 1. Hallazgos

| ID | Categoría | Severidad | Ubicación | Resumen | Recomendación |
|---|---|---|---|---|---|
| C1 | Constitución (IV) · Cobertura | **CRÍTICO** | spec.md FR-019 ("El formulario DEBE informar la finalidad del tratamiento de los datos (Ley N.° 29733)"); plan.md, verificación constitucional, fila IV ("Datos mínimos con la finalidad informada"); tasks.md T065, T080, T081, T085, T092 | Ninguna tarea implementa ni prueba el aviso de finalidad del tratamiento de datos personales en el portal ni en el registro presencial. El plan afirma cumplirlo, pero no hay nada que lo construya. El Principio IV exige cumplir la Ley 29733 | Agregar a T080 (componente `DatosAdministrado`) el aviso de finalidad, con texto configurable y marcado como pendiente de validación por el instituto; agregar su comprobación a T065 y T085, y una línea en T066 |
| C2 | Constitución (VIII) · Cobertura de docs | **CRÍTICO** | `img/componentes-arquitectonicos.drawio.svg`; docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md y docs/02-arquitectura-software/componentes-arquitectonicos.md (ya actualizados); plan.md, tabla "Actualización de `docs/`"; tasks.md T113 | El texto del C4 nivel 3 y de componentes ya tiene las relaciones nuevas **Recepción → Administración** (catálogo y condición ofrecible) y **Notificaciones → Historial**, y **Recepción → Notificaciones** con "código de verificación y cargo". El diagrama que esos mismos documentos incrustan no tiene esas flechas y sigue diciendo "Envía el cargo". El plan no lista el `.drawio.svg` y T113 solo nombra los `.md`. El Principio VIII exige actualizar la arquitectura en cada plan, y el diagrama queda contradiciendo a su propio texto | Agregar `img/componentes-arquitectonicos.drawio.svg` a la tabla de `docs/` del plan y a T113 (o una tarea nueva de la Fase 6): dos flechas nuevas y el rótulo de Recepción → Notificaciones actualizado |
| F1 | Inconsistencia · Principio III | ALTO | spec.md, Supuestos ("Reintentos del correo: hasta 8 intentos con esperas crecientes durante 24 horas"); research.md D7 (12,3 a 18,2 h); plan.md; data-model.md (estados de `envio`); tasks.md T002, T020, T112 | La revisión del plan cambió el tiempo total de reintentos (360 s con tope de 6 h, de 12,3 a 18,2 h) sin actualizar la spec, que sigue diciendo 24 horas. El Principio III pide actualizar primero la especificación | Actualizar el supuesto de la spec ("hasta 8 intentos con esperas crecientes durante unas 12 a 18 horas, configurable") o ajustar la configuración inicial para acercarse a 24 h. Decidirlo antes de implementar |
| F2 | Inconsistencia (contrato ↔ tareas) | ALTO | tasks.md T061 ("sin voucher → 422"); contracts/openapi.yaml, `POST /publico/expedientes`, respuesta `409` (`VOUCHER_OBLIGATORIO \| SIN_DOCUMENTOS`) | La prueba de integración espera 422 y el contrato define 409 para el voucher faltante. T060 (contrato) y T061 no pueden pasar a la vez | Elegir un estado. 422 encaja mejor con un dato faltante del formulario y 409 con un estado; luego alinear el contrato o T061 |
| F3 | Inconsistencia (contrato ↔ tareas) | ALTO | tasks.md T061 ("`POST .../cargo` … con una incorrecta → 422"); contracts/openapi.yaml, `POST /publico/expedientes/{id}/cargo`, `404` ("El expediente no existe o la clave no corresponde, mismo mensaje") | El contrato responde 404, con el mismo mensaje para no revelar si el expediente existe (Principio IV). La tarea espera 422 | Corregir T061 a 404 con el mismo cuerpo para expediente inexistente y clave incorrecta, y probar las dos respuestas idénticas |
| F4 | Inconsistencia (contrato ↔ tareas) | ALTO | tasks.md T061 ("el mismo token con otra clave → 409"); contracts/openapi.yaml, `TokenInvalido` (401, "ya se usó", `TOKEN_INVALIDO`) | Un token ya consumido con otra `Idempotency-Key` es, según el contrato, un 401 `TOKEN_INVALIDO`, no un 409 | Corregir T061 a 401 `TOKEN_INVALIDO` |
| F5 | Inconsistencia (configuración) | MEDIO | tasks.md T002 (`RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP=30`, `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN=20`); plan.md, tabla "Límites (FR-022)" (solo `…_CODIGOS_IP`, `…_CODIGOS_CORREO`, `…_ADJUNTOS_IP`, `…_ENVIOS_IP`); research.md D8 (los valores 30 y 20 están, sin el nombre de la variable) | Dos variables de las tareas no figuran en la tabla de configuración del plan. Es la **única** diferencia: todas las demás variables de T002 están en el plan, y todas las del plan están en las tareas | Agregar las dos variables a la tabla "Límites (FR-022)" del plan y nombrarlas en la tabla de límites de research D8 |
| F6 | Inconsistencia · Seguridad | MEDIO | contracts/openapi.yaml, `POST /publico/expedientes/{id}/cargo` (responde `429`); research.md D8 (tabla de límites); tasks.md T002, T062, T075 | El contrato promete 429 en la descarga del cargo con clave, pero ni research D8 ni las tareas definen ese límite. Es la única ruta pública que compara una clave y no tiene un límite propio contra intentos repetidos | Definir `RATE_LIMIT_PUBLICO_CARGO_IP` en D8, en el plan y en T002, aplicarlo en T075 y probarlo en T062, o quitar el 429 del contrato y justificarlo con la entropía de la clave |
| E1 | Cobertura (SC) | MEDIO | spec.md SC-001 (presentación en 10 min o menos; el 90 % de 5 a 8 participantes al primer intento); tasks.md | Ninguna tarea prepara ni registra la prueba de usabilidad con personas | Agregar a la Fase 6 una tarea con el guion de la prueba, el registro de tiempos y el resultado en `specs/002-recepcion-expedientes/validacion.md` |
| E2 | Cobertura (FR) | MEDIO | spec.md FR-025 (filtros por fecha de recepción, tipo de trámite y estado de revisión; búsqueda por código); contracts/openapi.yaml (`desde`, `hasta`, `tipoTramiteId`, `codigo`); tasks.md T093, T095, T097 | Las pruebas solo nombran los filtros `canal` y `revision`. Faltan pruebas de rango de fechas, tipo de trámite y búsqueda por código | Ampliar T093 y T095 con esos tres filtros y T097 con sus controles |
| E3 | Cobertura (caso límite) | MEDIO | spec.md, Casos límite ("Correo caído al pedir el código … El formulario lo explica e indica que se puede reintentar más tarde o presentar en ventanilla"); research.md D6 (envío del código en segundo plano, respuesta 202); tasks.md | El código se envía de forma asíncrona y la API responde 202 aunque el SMTP esté caído, así que el formulario no tiene cómo saber que el código no salió. Ninguna tarea cubre el mensaje que exige la spec | Definir el comportamiento: por ejemplo, el formulario muestra siempre "si el código no llega en unos minutos, vuelva a pedirlo o presente en ventanilla", o consulta el estado del envío del código. Agregarlo a T065, T080 y al contrato si hace falta |
| E4 | Cobertura (FR) | MEDIO | spec.md FR-019 ("razón social y RUC, tanto en ventanilla como por la web"); tasks.md T061, T065 (portal) y T084, T085 (presencial) | Razón social y RUC solo se prueban en el registro presencial. Por la web no hay prueba de componente ni de integración | Agregar a T065 y T061 un "Otro documento" presentado por una entidad, con razón social y RUC |
| C3 | Constitución (III) · Pendientes | MEDIO | spec.md, Supuestos (valores "configurables … pendientes de validación por el instituto"); tasks.md T002 y T112 | Las tareas no dan por decidido ningún pendiente: el modo de la fecha (D-01), el horario, los tamaños y el formato del código figuran como **valores iniciales** configurables, igual que en la spec, y la cuenta SMTP figura como PENDIENTE en T112 y T114. Pero solo T006 (feriados) y la cuenta SMTP exigen marcarlos como "pendiente de validación". T002 (`.env.example`) y T112 (README) no lo exigen para D-01, el horario, los tamaños, el formato ni los reintentos | En T002, comentar en `.env.example` cada grupo pendiente ("pendiente de validación por el instituto"; D-01 para `FECHA_PRESENTACION_MODO`). En T112, agregar al README una sección de valores pendientes |
| C4 | Constitución (VIII) · Docs | MEDIO | `img/nivel2-contenedores.drawio.svg` (nota "El worker de notificaciones corre dentro del proceso de la API Backend [PENDIENTE: se confirma en el plan]"); docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md (actualizado: áreas `documentos/` y `temporal/`); plan.md, tabla de `docs/`; tasks.md T113 | El diagrama de nivel 2 conserva un PENDIENTE que el plan ya resolvió: el worker corre en el proceso de la API (plan 001, ADR-005, y research D7 de 002). Tampoco muestra las áreas `documentos/` y `temporal/` que ahora describe su texto. No está en la tabla del plan ni en T113 | Agregar `img/nivel2-contenedores.drawio.svg` a la tabla del plan y a T113: quitar el PENDIENTE y, si se quiere, rotular el almacenamiento con sus dos áreas. Mailpit **no** va en el diagrama, porque no es parte de producción |
| E5 | Cobertura (SC) | BAJO | spec.md SC-002 ("medido en 10 registros cronometrados"); tasks.md T086 (una medición automática), T115 | La E2E mide un solo registro. La spec pide 10 registros cronometrados por una persona | Agregar a T115 los 10 registros cronometrados y su tabla de tiempos |
| I1 | Deriva de nombres | BAJO | research.md D7 (`reintentos-pgboss.int.test.ts`) y D12 (`rutas-publicas-sin-sesion.int.test.ts`); tasks.md T024, T063 (`*.test.ts` en `tests/integration/`) | Las tareas siguen la convención de 001, que distingue las pruebas por carpeta y no por sufijo; research usa `.int.test.ts` | Alinear research con los nombres de tasks.md |
| I2 | Deriva de estructura | BAJO | plan.md, estructura (`tests/fixtures/archivos/` con archivos binarios); tasks.md T011 (`fabrica.ts`, archivos generados en memoria) | El plan describe archivos de prueba guardados; las tareas los generan en memoria, sin binarios en el repositorio | Actualizar la línea de la estructura del plan |
| I3 | Deriva de estructura | BAJO | tasks.md T039 (`intervalo-reintentos.ts`); plan.md, estructura del dominio de Notificaciones | El archivo nuevo no está en la estructura del plan | Agregarlo a la estructura del plan |
| I4 | Inconsistencia menor | BAJO | tasks.md T094 ("la lista de envíos"); contracts/openapi.yaml (los envíos van dentro del detalle; solo existe la ruta de reenvío) | La tarea nombra una ruta que el contrato no tiene | Redactar T094 como "los envíos dentro del detalle" |
| A1 | Ambigüedad | BAJO | spec.md FR-027 ("cada envío de correo (programado, enviado, fallido o reintentado)"); research.md D11 (sin acción `…_REINTENTADA`) | "Reintentado" se registra como `NOTIFICACION_FALLIDA` con `definitivo: false`, no como una acción propia. Es correcto, pero no está escrito en un solo lugar | Anotar en D11 que cada reintento queda como `NOTIFICACION_FALLIDA` no definitiva más el intento siguiente |
| A2 | Ambigüedad | BAJO | research.md D8 ("30 por IP cada 15 minutos" para confirmar el código); tasks.md T002 | La ventana de 15 minutos no tiene variable, a diferencia de las demás, que son por hora | Indicar la ventana de cada límite en la tabla de configuración del plan, o fijarla en el código con un comentario |

**Total**: 21 hallazgos. CRÍTICO 2 · ALTO 4 · MEDIO 8 · BAJO 7.

---

## 2. Revisiones pedidas expresamente

### 2.1 Cada requisito y criterio de éxito con al menos una tarea y una prueba

Ver la tabla de cobertura (sección 3). Los 28 requisitos funcionales tienen tarea. Hay huecos
en tres:

- **FR-019**: falta el aviso de finalidad (C1) y la prueba de razón social y RUC por la web (E4);
- **FR-025**: faltan pruebas de tres filtros (E2).

De los 10 criterios de éxito, **SC-001** no tiene tarea (E1) y **SC-002** está cubierto solo en
parte (E5).

### 2.2 Variables de configuración de tasks.md frente a la tabla del plan

Comparación automática de todos los identificadores en mayúsculas de `tasks.md` y `plan.md`:

- **en `tasks.md` y no en `plan.md`**: solo `RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP` y
  `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN` (F5). Las variables de Mailpit (`MP_SMTP_AUTH`,
  `MP_SMTP_ALLOWED_RECIPIENTS`) son de las pruebas, no de la aplicación, y no tienen por qué
  estar en la tabla;
- **en `plan.md` y no en `tasks.md`**: ninguna.

Falta además un límite para la descarga del cargo con clave (F6).

### 2.3 Tabla de `docs/` del plan frente a la fase de pulido

| Documento (tabla del plan) | ¿Actualizado? | Tarea de pulido |
|---|---|---|
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Sí (commit `584bbf4`) | T113 |
| `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` | Sí | T113 |
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | Sí | T113 |
| `docs/02-arquitectura-software/componentes-arquitectonicos.md` | Sí | T113 |
| `docs/03-diseño-de-software/patrones-de-diseño.md` | Sí | T113 |
| `img/componentes-arquitectonicos.drawio.svg` | **No**: contradice el texto de Nivel3 y de componentes | **Ninguna** (C2) |
| `img/nivel2-contenedores.drawio.svg` | **No**: conserva un PENDIENTE ya resuelto | **Ninguna** (C4) |

Los dos diagramas no están en la tabla del plan. Los `.md` que los incrustan sí están.

### 2.4 Datos PENDIENTES de la spec en las tareas

| Pendiente | En la spec | En las tareas | Resultado |
|---|---|---|---|
| Modo de la fecha de presentación (D-01) | Configurable; inicial "misma fecha", pendiente del Director | T002 (`FECHA_PRESENTACION_MODO=MISMA_FECHA`), T028 (prueba los dos modos) | ✅ Valor inicial, no decisión. Falta marcarlo como pendiente en `.env.example` (C3) |
| Horario de atención | Configurable; L-V 8:00–16:00 | T002, T049 | ✅ Igual que C3 |
| Feriados | Configurables | T006 ("marcado como pendiente de validación") | ✅ |
| Tamaños (10 / 30 MB; ZIP 50 archivos y 50 MB) | Configurables | T002, T030, T032 | ✅ Igual que C3 |
| Formato del código | Configurable; `EXP-AAAA-NNNNNN` | T002, T027 (prueba otros formatos) | ✅ Igual que C3 |
| Cuenta SMTP institucional | Pendiente | T112 y T114 ("PENDIENTE con el instituto"); Mailpit solo en pruebas | ✅ |
| Reintentos del correo | Configurable; "durante 24 horas" | T002, T020, T112 (de 12,3 a 18,2 h) | ⚠️ **Distinto de la spec** (F1) |

Ninguna tarea trata un pendiente como requisito definitivo. Las dos observaciones son la
diferencia de los reintentos (F1) y la falta de la marca "pendiente" en la configuración (C3).

---

## 3. Cobertura de requisitos

| Requisito | ¿Tarea? | Implementación | Pruebas | Notas |
|---|---|---|---|---|
| FR-001 Catálogo público | Sí | T076, T081 | T061, T065, T066 | |
| FR-002 Sin datos internos | Sí | T076 | T061 | |
| FR-003 Presentar sin cuenta | Sí | T073, T081 | T059, T061, T066 | |
| FR-004 Verificación del correo | Sí | T068, T069, T071 | T058, T059, T061 | |
| FR-005 Voucher obligatorio (virtual) | Sí | T048, T073 | T030, T061 | Código de estado en conflicto (F2) |
| FR-006 Voucher como documento | Sí | T048, T054 | T030, T097 | |
| FR-007 Validación de archivos | Sí | T051, T075 | T011, T032, T061, T065, T067 | Incluye contenido activo, `/J#61vaScript` y *zip bomb* |
| FR-008 Guardado con huella | Sí | T014, T053, T056 | T012, T033, T034 | |
| FR-009 Comprobación de la huella | Sí | T100, T103 | T093, T096 | Huella antes de servir y huérfanos |
| FR-010 Registro presencial | Sí | T087, T089, T092 | T082, T084, T086 | |
| FR-011 Fuera del catálogo | Sí | T048, T073, T087 | T030, T061, T084 | |
| FR-012 Sin rechazo; sin voucher en ventanilla | Sí | T087, T089 | T030, T084, T095, T097 | |
| FR-013 Código único | Sí | T048, T054, T056 | T027, T034 | 20 registros simultáneos |
| FR-014 Fecha y hora del servidor | Sí | T048, T089 | T082, T084 | |
| FR-015 Fecha de presentación | Sí | T049, T048 | T028 | |
| FR-016 Cargo | Sí | T052, T088 | T031, T084 | |
| FR-017 Clave de consulta | Sí | T050, T056, T088 | T029, T031, T034, T061, T084 | Código de estado en conflicto (F3) |
| FR-018 Condiciones congeladas | Sí | T038, T056 | T018, T034 | |
| FR-019 Datos del administrado | **Parcial** | T048, T076, T080 | T084, T085 | Falta el aviso de finalidad (C1) y la prueba por la web (E4) |
| FR-020 Acceso y auditoría | Sí | T099, T100 | T095, T096 | |
| FR-021 Configurables | Sí | T035 | T026 | Marca de pendiente (C3) |
| FR-022 Protección del formulario | Sí | T075 | T062 | Variables (F5); límite del cargo (F6) |
| FR-023 Correo asíncrono | Sí | T039–T047 | T019–T024, T061 | Tiempo total distinto de la spec (F1) |
| FR-024 Estado y reenvío | Sí | T045, T102, T104 | T022, T095, T097 | |
| FR-025 Bandeja | **Parcial** | T099, T106 | T093, T095, T097, T098 | Faltan pruebas de filtros (E2) |
| FR-026 Abrir, descargar y revisar | Sí | T099–T101 | T093, T095, T098 | |
| FR-027 Eventos | Sí | T037, T044, T055, T056 | T016, T022, T034, T061 | Redacción de "reintentado" (A1) |
| FR-028 Actor del administrado | Sí | T013, T037, T055 | T017, T063 | |
| SC-001 Usabilidad (10 min; 90 %) | **No** | — | — | E1 |
| SC-002 Presencial ≤ 60 s | Parcial | — | T086 | 10 registros cronometrados (E5) |
| SC-003 Código único | Sí | T054 | T034 | |
| SC-004 Fecha y hora del servidor | Sí | T048 | T082, T084 | |
| SC-005 Sin rechazo | Sí | T089, T104 | T095, T097, T098 | |
| SC-006 Archivos inválidos y huella | Sí | T051, T100 | T032, T096 | |
| SC-007 Cargo en ≤ 5 min | Sí | T111 | T023, T061, T111 | |
| SC-008 k6 | Sí | T107–T110 | T111 | |
| SC-009 Eventos sin la clave | Sí | T036, T056 | T025, T034, T061 | |
| SC-010 Condiciones congeladas | Sí | T056 | T034, QS-8 en T115 | |

## 4. Cobertura de campos con restricciones (`data-model.md`)

Comprobación automática: cada campo de las tablas de `data-model.md` aparece citado como
`data-model.md › entidad.campo` en al menos una tarea de implementación. No hay citas que no
resuelvan.

| Entidad | Campos | Tareas que los citan | Notas de coherencia |
|---|---|---|---|
| `expediente` | 20/20 | T014 (todos); T048, T054, T076, T093 | Sin contradicciones; el formato de `codigo` y la longitud de `asunto` coinciden |
| `administrado` | 12/12 | T014; T048, T076, T082 | T082 fija `correo_verificado = false` en el presencial, igual que el modelo |
| `documento` | 11/11 | T014; T048, T033, T082 | |
| `correlativo` | 2/2 | T014 | El orden "lo más tarde posible" de T056 coincide |
| `adjunto_temporal` | 11/11 | T014; T054 | |
| `verificacion_correo` | 12/12 | T014; T058, T068 | 10 min y 5 intentos coinciden |
| `envio` | 16/16 | T015; T020, T021, T039, T040 | El recorte de `ultimo_error` a 500 caracteres coincide |
| `evento` (cambios) | 3/3 | T013, T016, T037 | 13 acciones, sin `VERIFICACION_CORREO_CONFIRMADA` |

## 5. Alineación con la constitución

| Principio | Estado | Hallazgos |
|---|---|---|
| I. Trazabilidad total | ✅ | A1 (redacción) |
| II. Identidad del expediente | ✅ | — |
| III. Especificación primero | ⚠️ | F1 (reintentos distintos de la spec), C3 (marca de pendientes) |
| IV. Protección de datos y seguridad | ❌ | **C1** (finalidad, Ley 29733), F6 (límite del cargo) |
| V. Legalidad del procedimiento | ✅ | — |
| VI. Simplicidad operable | ✅ | — |
| VII. Calidad verificable | ⚠️ | F2 a F4 (pruebas que contradicen el contrato), E1, E2, E4, E5 |
| VIII. Arquitectura documentada y viva | ❌ | **C2** (diagrama de componentes), C4 (diagrama de nivel 2) |

## 6. Tareas sin requisito asociado

Ninguna. Las tareas de infraestructura (T001 a T011, T035, T036, T047, T057) sostienen
requisitos de varias historias, y las de pulido (T107 a T116) cubren SC-007, SC-008 y los
Principios VII y VIII.

## 7. Métricas

| Métrica | Valor |
|---|---|
| Requisitos (FR + SC) | 38 (28 + 10) |
| Tareas | 116 |
| Requisitos con al menos una tarea | 37/38 (**97,4 %**); sin tarea: SC-001 |
| Requisitos con cobertura parcial | 3 (FR-019, FR-025, SC-002) |
| Campos del modelo citados | 84/84 + 3 catálogos del historial |
| Ambigüedades | 2 |
| Duplicaciones | 0 |
| Hallazgos CRÍTICOS | 2 |

---

## 8. Próximas acciones

Hay **2 hallazgos CRÍTICOS**: conviene resolverlos antes de `/speckit-implement`, junto con los
4 ALTOS, que harían fallar pruebas escritas tal como están.

1. **C1**: agregar a `tasks.md` el aviso de finalidad (Ley 29733) en T080, T065, T085 y T066.
2. **C2 y C4**: agregar los dos `.drawio.svg` a la tabla de `docs/` del plan y a T113 (o a una
   tarea nueva de la Fase 6). Lo de C2 puede hacerse ya, porque las relaciones están decididas.
3. **F1**: decidir el tiempo de reintentos y actualizar la spec (o la configuración). Como toca
   la spec, el cambio lo aprueba el responsable.
4. **F2 a F4**: alinear los códigos de estado de T061 con el contrato.
5. **F5 y F6**: completar la tabla de límites del plan y de research D8.
6. Los MEDIOS y BAJOS pueden resolverse en la misma edición de `tasks.md` y `plan.md`, sin
   rehacer el plan.

Comandos sugeridos: edición manual de `spec.md` (solo F1), `plan.md`, `research.md` y
`tasks.md`; después, `/speckit-analyze` (pasada 2) para confirmar que quedan cero CRÍTICOS.
