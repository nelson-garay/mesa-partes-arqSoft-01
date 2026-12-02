# Informe de /speckit-analyze · 001-base-administracion · pasada 2

> Fecha: 2026-12-01 · Copia textual de la salida de Spec Kit, conservada como evidencia del criterio 4 (desarrollo basado en SDD).

Informe de análisis de la especificación — 001-base-administracion (segunda pasada)
No hay .specify/extensions.yml, así que no se revisaron hooks. No modifiqué ningún archivo.

Se resolvieron los 22 hallazgos de la primera pasada. Esta revisión encontró 11 problemas: los que crearon las correcciones y algunos que la primera pasada no detectó.

ID	Categoría	Severidad	Ubicación	Resumen	Recomendación
C1	Constitución	CRÍTICA	constitución, Principio IV; contracts/openapi.yaml:99-112, 154-160, 226-232; data-model.md (catálogo de acciones)	El Principio IV exige auditar los accesos a datos personales. GET /usuarios, GET /usuarios/{id} y GET /usuarios/{id}/asignaciones devuelven el nombre completo, el usuario y el historial del personal (datos personales según la Ley 29733), pero ninguna acción del catálogo ni ninguna tarea los registra. La primera pasada no lo detectó.	Agregar a la spec un requisito y una acción USUARIOS_CONSULTADOS / USUARIO_CONSULTADO (con actor, filtros e id), registrarla en T098 y probarla en T087.
A1	Ambigüedad (seguridad)	ALTA	spec.md FR-029; research.md D3; tasks.md:T069, T079	Solo una verificación ALTERADA crea alerta; un ERROR solo deja un evento. Quien borre o vacíe anclas.log (sin tocar la base de datos) consigue que todas las verificaciones terminen en ERROR sin que ningún administrador lo vea al iniciar sesión, y desde ese momento SC-002 queda sin protección.	Ampliar FR-029 para que un ERROR también alerte a los administradores, y ajustar T069 y T079.
I1	Inconsistencia	ALTA	tasks.md:T128 vs T043, T138	Ahora la protección CSRF es global e incluye POST /sesion y DELETE /sesion. T138 envía las cabeceras X-Requested-With y Origin, pero T128 no: el k6 de inicio de sesión recibiría 403 y fallaría el umbral de 0 % de errores.	Agregar las dos cabeceras a T128.
G1	Cobertura de campos	ALTA	data-model.md:58-191; tasks.md:T028, T029, T030	Varios campos con restricciones siguen citados solo con comodín (entidad.*): evento.id (UNIQUE), evento.fecha_hora, evento.actor_id (sin FK), evento.actor_nombre_usuario, evento.entidad_id, asignacion.usuario_id, sesion.usuario_id, condicion_tipo_tramite.tipo_tramite_id, condicion_tipo_tramite.registrada_por (FK obligatoria), alerta_integridad.verificacion_id, verificacion_integridad.solicitada_por, eventos_verificados, ultima_secuencia, iniciada_en y finalizada_en. La primera pasada no los detectó.	Citarlos de forma explícita en T030, T031, T075, T091 y T118.
U1	Subespecificación	MEDIA	tasks.md:T012, T127, T129; quickstart.md	--env-file perf/.env.k6 solo sustituye variables dentro de docker-compose.yml. Si el backend lee sus variables con env_file: .env, el RATE_LIMIT_SESION elevado no le llega y la corrección I1 de la primera pasada no surte efecto. T012 no dice cómo recibe el backend sus variables.	En T012, pasar cada variable al backend con environment: y la forma ${VAR:-valor por defecto}.
U2	Subespecificación	MEDIA	tasks.md:T127	perf/sembrar-usuarios.ts corre desde el anfitrión, pero PostgreSQL solo está en la red interna. No se dice si siembra por SQL (¿con qué conexión?) o por la API (¿con qué administrador, si el inicial debe cambiar su contraseña primero?).	Definirlo: por ejemplo, ejecutarlo con docker compose exec backend usando los repositorios y la política.
U3	Subespecificación	MEDIA	tasks.md:T013, T077; research.md D3	La ruta del ancla (/datos/historial/anclas.log) está fija en el código. Las pruebas de integración (T019, T070) necesitan una ruta temporal.	Agregar HISTORIAL_ANCLA_RUTA a T013 y T022.
I2	Inconsistencia (orden)	MEDIA	tasks.md:T135	La prueba E2E T135 altera el historial y lo deja así. Desde ese momento todas las verificaciones dan ALTERADA y los administradores ven alertas en las demás pruebas E2E y en T133.	Aislarla: restaurar el evento al terminar o ejecutarla al final con una base descartable, y anotarlo en T015 o T135.
U4	Subespecificación	BAJA	tasks.md:T013; plan.md	.env.example no incluye las variables de conexión (servidor y nombre de la base de datos, URL de Redis). Ya pasaba antes.	Agregarlas o declarar sus valores por defecto según los nombres de los servicios de Compose.
S1	Estilo	BAJA	spec.md SC-002	La spec usa términos de implementación (ERROR, "ancla externa").	Redactarlo en términos funcionales ("registro externo de control") y dejar el detalle en research.
S2	Estilo	BAJA	plan.md, tabla de verificación constitucional, fila III	La lista de valores configurables no incluye RATE_LIMIT_SESION, aunque es un valor técnico y no está pendiente de validación.	Mencionarlo como valor técnico configurable.
Cobertura de requisitos
Requisito	¿Tiene tarea?	Tareas	Notas
FR-001 a FR-008	Sí	T046 a T065	
FR-009 a FR-016	Sí	T085 a T099	C1 (consultas sin auditar)
FR-017 a FR-020	Sí	T102 a T111, T136	
FR-021 a FR-025	Sí	T113 a T125, T137	
FR-026, FR-027, FR-030	Sí	T019, T026, T031 a T034, T042	
FR-028	Sí	T019, T030, T033	Antes era parcial (G4)
FR-029	Sí	T069 a T084, T135	A1
FR-031	Sí	T020, T027, T072	Antes era parcial (G6)
FR-032, FR-033, FR-034	Sí	T044, T045, T048, T053, T062, T097	
SC-001, SC-003, SC-004, SC-005	Sí	T087, T050, T130, T110, T124	
SC-002	Sí	T070, T135	A1
SC-007	Sí	T128, T138, T129	I1, U1, U2
SC-008	Sí	T087, T114	Antes era parcial (G5)
SC-006	—	—	Meta de usabilidad; no se puede construir
Cobertura de campos restringidos
Campo	Ubicación canónica	Tareas que lo implementan	Notas
area.*, usuario.*, tipo_tramite.* (campos con reglas)	data-model.md:23-104	T028, T029, T039, T041, T091, T118	✓
asignacion.rol, area_id, vigente_*, registrada_por	data-model.md:64-68	T039, T091	✓
asignacion.usuario_id, sesion.usuario_id	data-model.md:63, 82	T028 (solo comodín)	G1
sesion.token_hash, ultima_actividad, expira_absoluta, cerrada_en, motivo_cierre	data-model.md:81-87	T028, T055	✓
condicion_tipo_tramite.* (salvo las dos claves de la fila siguiente)	data-model.md:110-115	T029, T118	✓
condicion_tipo_tramite.tipo_tramite_id, registrada_por	data-model.md:110, 116	T029 (solo comodín)	G1
evento.accion, actor_tipo, entidad_tipo, actor_rol, actor_area_*, entidad_etiqueta, detalle, evento_corregido_id, hash_anterior, hash, secuencia	data-model.md:127-142	T031, T032, T033	✓
evento.id, fecha_hora, actor_id, actor_nombre_usuario, entidad_id	data-model.md:128-136	T030 (solo comodín)	G1
verificacion_integridad.origen, estado, primera_secuencia_afectada, detalle	data-model.md:170-177	T075	✓
verificacion_integridad.solicitada_por, eventos_verificados, ultima_secuencia, iniciada_en, finalizada_en	data-model.md:171-176	T030 (solo comodín)	G1
alerta_integridad.revisada_por, revisada_en	data-model.md:186	T075, T076	✓
alerta_integridad.verificacion_id	data-model.md:184	T030 (solo comodín)	G1
No encontré restricciones en las tareas que contradigan data-model.md.

Problemas de alineación con la constitución
C1 (Principio IV): las consultas a datos personales del personal no quedan auditadas.
Tareas sin requisito asociado
Ninguna.

Métricas
Requisitos: 41 (34 FR y 7 SC que se pueden construir).
Tareas: 138.
Cobertura: 100 %, sin requisitos con cobertura parcial por falta de tareas.
Ambigüedades: 1 (A1).
Duplicaciones: 0.
Problemas críticos: 1.
Próximos pasos
Resolver C1 antes de /speckit-implement. Hay que agregar un requisito a la spec (por ejemplo, FR-035 "toda consulta de datos de usuarios se registra") y una acción en data-model.md, y ajustar T087 y T098. La otra opción es enmendar la constitución por separado para precisar qué cuenta como dato personal del personal, pero no puede resolverse reinterpretándola aquí.
Corregir las ALTAS: A1 en spec, research y tasks; I1 y G1 en tasks.md.
MEDIAS y BAJAS: U1, U2, U3 e I2 se arreglan editando tasks.md. Conviene hacerlo antes de llegar a la Fase 8, porque U1 y U2 bloquean la prueba k6.
¿Quieres que te sugiera ediciones concretas para los 4 problemas principales (C1, A1, I1 y G1)?