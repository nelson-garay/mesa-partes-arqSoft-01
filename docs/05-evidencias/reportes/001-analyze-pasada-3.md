# Informe de /speckit-analyze · 001-base-administracion · pasada 3

> Fecha: 2026-12-01 · Copia textual de la salida de Spec Kit, conservada como evidencia del criterio 4 (desarrollo basado en SDD).

Informe de análisis de la especificación — 001-base-administracion (tercera pasada)
No hay .specify/extensions.yml, así que no se revisaron hooks. No modifiqué ningún archivo.

Se resolvieron los 11 hallazgos de la segunda pasada. No quedan problemas críticos. Hay 2 nuevos de severidad ALTA que conviene corregir: H1 deja sin efecto la siembra de usuarios para k6, y H2 deja una consulta de datos del personal sin registrar. Además, 1 hallazgo pendiente de las pasadas anteriores (G1) y algunos menores.

ID	Categoría	Severidad	Ubicación	Resumen	Recomendación
H1	Inconsistencia	ALTA	tasks.md:T012 vs T127; plan.md:148, 170	T012 pasa al backend solo las variables de .env.example, pero PERF_SIEMBRA está únicamente en perf/.env.k6. No llegaría al contenedor, así que sembrar-perf se negaría a correr y la prueba k6 (SC-007) no podría ejecutarse.	En T012, agregar PERF_SIEMBRA: ${PERF_SIEMBRA:-0}, o en T127 invocarlo con docker compose exec -e PERF_SIEMBRA=1.
H2	Ambigüedad (seguridad)	ALTA	spec.md FR-035, FR-020; contracts/openapi.yaml:864-873; tasks.md:T103	Cuando un área está en uso, el 409 devuelve en detalle.usuarios los nombres de usuario del personal asignado. Es una operación que falla, así que no deja evento (H2-E2), y FR-035 solo cubre "listado, detalle y asignaciones". Es una consulta de datos del personal sin registrar.	Decidir: ampliar FR-035 para incluir este caso (con un evento AREA_EN_USO_CONSULTADA o similar), o devolver solo la cantidad de usuarios y remitir al listado, que ya queda registrado.
G1	Cobertura de campos	ALTA	data-model.md:7, 15-20 y los id de cada tabla; tasks.md:T028 a T030	Siguen citados solo con comodín los id (PK, uuid v7) de area, usuario, asignacion, sesion, tipo_tramite, condicion_tipo_tramite, verificacion_integridad y alerta_integridad, y area.creada_en y area.actualizada_en ("Del servidor"). Ninguna tarea dice cómo se generan los uuid v7. Las pasadas anteriores no lo detectaron.	En T028 a T030, citar data-model.md › <tabla>.id con DEFAULT uuidv7() (nativo en PostgreSQL 18) y area.creada_en y area.actualizada_en con DEFAULT now().
T1	Deriva de terminología	MEDIA	spec.md:348, 384 vs research.md D3, tasks.md	La spec dice "registro externo de control" (cambio S1) y los demás documentos dicen "ancla".	Agregar a research D3 una línea: "el registro externo de control de FR-029 y SC-002 es el ancla".
U1	Subespecificación	MEDIA	spec.md, Historia 3	FR-035 no tiene escenario de aceptación en la Historia 3, aunque T087 lo prueba. Tampoco hay uno para la alerta por ERROR en la Historia 2.	Agregar los escenarios H3-E8 (consulta registrada) y H2-E7 (alerta por error).
I1	Inconsistencia	BAJA	spec.md:31-34 (Clarificaciones) vs FR-029	La clarificación del 2026-12-01 dice que se alerta solo "si se detecta una alteración"; FR-029 ahora también alerta con ERROR.	Agregar una nota de que FR-029 lo amplía por decisión del responsable, sin reescribir el registro histórico.
U2	Subespecificación	BAJA	tasks.md:T127	No se dice qué rol tienen los 30 usuarios de prueba.	Indicarlo (por ejemplo, OPERADOR_MESA_PARTES).
Cobertura de requisitos
Requisito	¿Tiene tarea?	Tareas	Notas
FR-001 a FR-008, FR-032 a FR-034	Sí	T044 a T065	
FR-009 a FR-016	Sí	T085 a T099	
FR-035	Sí	T031, T087, T098	Nuevo; H2, U1
FR-017 a FR-020	Sí	T102 a T111, T136	H2
FR-021 a FR-025	Sí	T113 a T125, T137	
FR-026 a FR-031	Sí	T019 a T034, T069 a T084, T135	
SC-001 a SC-005, SC-008	Sí	T050, T070, T087, T110, T114, T124, T130	
SC-007	Sí	T127, T128, T129, T138	Bloqueado por H1
SC-006	—	—	Meta de usabilidad; no se puede construir
Cobertura de campos restringidos
Campo	Ubicación canónica	Tareas que lo implementan	Notas
Campos de area, usuario, asignacion y sesion con reglas	data-model.md:15-95	T028, T039, T041, T055, T091	✓, salvo los de las dos filas siguientes
<tabla>.id (PK, uuid v7), en las 8 tablas	data-model.md:7 y cada tabla	T028 a T030 (solo comodín)	G1
area.creada_en, area.actualizada_en	data-model.md:27	T028 (solo comodín)	G1
tipo_tramite.*, condicion_tipo_tramite.*	data-model.md:97-122	T029, T118	✓ (salvo id)
evento.*	data-model.md:129-147	T030, T031, T032, T033	✓ (secuencia es la PK)
verificacion_integridad.*, alerta_integridad.*	data-model.md:168-195	T030, T075, T076	✓ (salvo id)
No encontré restricciones en las tareas que contradigan data-model.md.

Problemas de alineación con la constitución
Ninguno. H2 tiene que ver con el Principio IV, pero no lo clasifico como violación: FR-035 delimita su alcance de forma explícita y el 409 solo expone nombres de usuario a un administrador. Esa delimitación conviene que la confirme el responsable.

Tareas sin requisito asociado
Ninguna.

Métricas
Requisitos: 42 (35 FR y 7 SC que se pueden construir).
Tareas: 138.
Cobertura: 100 %.
Ambigüedades: 1 (H2).
Duplicaciones: 0.
Problemas críticos: 0.
Próximos pasos
Puedes pasar a /speckit-implement. Antes de la Fase 8 conviene corregir H1, que se arregla con una línea en T012 y si no bloquea la prueba k6.
Decidir H2 antes de implementar US4 (T103 y T107).
G1 se resuelve agregando las citas y los valores por defecto en T028 a T030. Conviene hacerlo antes de la Fase 2, porque esas son sus migraciones.
T1, U1, I1 y U2 son ediciones manuales de spec.md, research.md y tasks.md.
¿Quieres que te sugiera ediciones concretas para los 3 problemas principales (H1, H2 y G1)?