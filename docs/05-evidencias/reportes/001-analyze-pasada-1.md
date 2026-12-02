# Informe de /speckit-analyze · 001-base-administracion · pasada 1

> Fecha: 2026-12-01 · Copia textual de la salida de Spec Kit, conservada como evidencia del criterio 4 (desarrollo basado en SDD).

Informe de análisis de la especificación — 001-base-administracion
No hay .specify/extensions.yml, así que no se revisaron hooks. Revisé spec.md, plan.md, tasks.md, data-model.md y la constitución v1.1.0, y consulté research.md y quickstart.md para confirmar algunos hallazgos. No modifiqué ningún archivo.

ID	Categoría	Severidad	Ubicación	Resumen	Recomendación
C1	Constitución	CRÍTICA	tasks.md:T052, T090; plan.md:304	El Principio VII exige pruebas end-to-end para toda funcionalidad entregada. Solo US1 (T052) y US3 (T090) tienen Playwright. US2 (verificación y alertas), US4 (áreas) y US5 (catálogo) no tienen ninguna; T133 es validación manual.	Agregar tareas E2E para US2, US4 y US5 (por ejemplo e2e/areas.spec.ts, e2e/tipos-tramite.spec.ts, e2e/alerta-integridad.spec.ts), o registrar la excepción en "Seguimiento de complejidad" del plan.
C2	Constitución	CRÍTICA	spec.md:7 vs plan.md:91	Según el Principio III, no se implementa sin especificación aprobada. La spec dice "Estado: Borrador", pero el plan la da por aprobada.	Si el responsable ya la aprobó, cambiar el estado a "Aprobada" con fecha. Se arregla con una línea.
I1	Inconsistencia	ALTA	tasks.md:T064, T128; research.md:90	El límite de 30 inicios de sesión por IP cada 15 minutos choca con la prueba k6: 30 usuarios virtuales repitiendo el inicio de sesión durante 5 min desde una sola IP reciben 429, y el umbral de "0 % de errores" falla. Además, ninguna tarea configura trust proxy: detrás de Caddy todo el personal comparte la IP del proxy y el límite pasaría a ser global para la institución.	Configurar app.set('trust proxy', …) en T035. Hacer el límite configurable (RATE_LIMIT_SESION) y subirlo o desactivarlo en el entorno k6, o tomar la IP de X-Forwarded-For en k6.
G1	Cobertura	ALTA	spec.md:383 (SC-007); tasks.md:T128; quickstart.md:76	SC-007 cubre inicios de sesión y operaciones de administración. T128 solo mide el inicio de sesión. El quickstart habla de "pruebas de integración con carga", pero ninguna tarea las crea. La puerta 5 queda incompleta.	Agregar un escenario k6 con operaciones de administración (crear/editar usuario o área) con p95 < 2 s, o una tarea explícita de carga.
A1	Ambigüedad (seguridad)	ALTA	spec.md:371 (SC-002); research.md:128-137; tasks.md:T070	SC-002 promete detectar el 100 % de alteraciones, eliminaciones e inserciones. Pero el ancla solo se escribe tras cada verificación correcta. Si alguien altera eventos posteriores al último ancla y recalcula las huellas siguientes, la cadena queda válida y no se detecta (ventana de hasta 24 h). T070 tampoco prueba la inserción.	Precisar SC-002 ("hasta el último ancla"), o anclar con más frecuencia (por ejemplo en cada evento o cada N eventos). Agregar a T070 el caso de inserción.
G2	Cobertura de campos	ALTA	tasks.md:T028, T029, T030, T091, T118	Algunos campos restringidos solo se citan con comodín (entidad.*), no con data-model.md › entidad.campo. Ver la tabla de campos.	Citar los campos de forma explícita en las tareas que los implementan.
G3	Cobertura de campos	ALTA	tasks.md:T018, T019, T069, T071, T072	Varios campos con reglas solo se citan en pruebas. Las tareas que los implementan (T031, T032, T033, T075, T076, T079) no los citan: evento.detalle, evento.hash_anterior, evento.actor_rol, evento.actor_area_*, evento.entidad_etiqueta, verificacion_integridad.detalle, alerta_integridad.revisada_por y revisada_en.	Agregar las citas a T031, T033, T075 y T076.
I2	Inconsistencia (orden)	MEDIA	tasks.md:313-320, 340	Las dependencias dicen que US2, US4 y US5 solo dependen de la Fase 2 y pueden avanzar en paralelo con US1. Pero sus rutas y pruebas (T070, T071, T073, T103, T114) necesitan autenticación, que se construye en US1 (T063, T065). Además, US3 (T097) usa la política de contraseña de US1 (T053, T057).	Corregir la sección de dependencias: US2 a US5 dependen de T063 y T065, y US3 depende de T053 y T057.
U1	Subespecificación	MEDIA	spec.md:337 (FR-029); data-model.md:140-148; tasks.md:T069	FR-029 exige registrar cada verificación con su resultado. El estado ERROR (por ejemplo, sin ancla) no tiene evento en el catálogo de acciones.	Agregar una acción INTEGRIDAD_ERROR (o usar INTEGRIDAD_VERIFICADA con resultado ERROR) y probarla en T069.
G4	Cobertura	MEDIA	spec.md:332 (FR-028)	"Las correcciones se registran como eventos nuevos que referencian al anterior" (evento_corregido_id). Ninguna tarea lo implementa ni lo prueba.	Ampliar T019 y T033 para validar eventoCorregidoId (que el evento exista).
G5	Cobertura	MEDIA	spec.md:385 (SC-008); tasks.md:285	SC-008 también pide el rol y el área de un usuario en cualquier fecha. Solo se demuestra la parte del catálogo (T114).	Agregar a T087 una consulta de la asignación vigente en una fecha pasada.
I3	Inconsistencia	MEDIA	tasks.md:T044 vs spec.md:261 (FR-033)	crear-admin-inicial solo valida la longitud. FR-033 se aplica también a contraseñas asignadas: lista de bloqueadas y distinta del usuario.	T044 debe usar la política de contraseña completa (T053, así que depende de US1, o adelantarla a la Fase 2).
I4	Inconsistencia / Principio III	MEDIA	tasks.md:T045; research.md:26, 30	T045 aplica reglas que no están en FR-033: un máximo de 128 caracteres y el rechazo de contraseñas que contienen el nombre de usuario (la spec solo dice "distinta"). La nota de tasks.md:403 afirma que no se agregan reglas.	Incorporar ambas reglas a FR-033 (con la justificación de NIST) o quitarlas de T045.
U2	Subespecificación (seguridad)	MEDIA	tasks.md:T064, T081, T110, T124 vs T098	Solo T098 menciona proteccionCsrf y ETag/If-Match. No queda claro si se aplican a sesión, historial, áreas y catálogo, aunque T103 y T114 prueban 412.	Registrar proteccionCsrf de forma global en T043 o T065, y mencionar ETag e If-Match en T110 y T124.
U3	Subespecificación	MEDIA	tasks.md:T038, T042, T043	No se dice cómo llegan el rol y el área del actor a HistorialAdapter (FR-013, FR-026), ni quién conecta el registrador de ACCESO_DENEGADO que recibe requerirRol.	Precisar en T042 y T043 el contexto del actor (por ejemplo, AsyncLocalStorage con UsuarioEnSesion) y el cableado.
U4	Subespecificación	MEDIA	tasks.md:T009, T027	T027 crea los roles migrador y app_mesa_partes en la migración 001, pero T009 ejecuta las migraciones como migrador. Ninguna tarea define el arranque inicial con el superusuario.	Agregar un script initdb de PostgreSQL (montado en docker-entrypoint-initdb.d) que cree los roles.
T1	Deriva de terminología	MEDIA	tasks.md:T045, T050, T071; data-model.md:32 vs spec.md:14	"HU1-8" (historia 1, escenario 8) se confunde con HU18 y HU19, que son los identificadores de historias de docs/.	Usar otra notación, por ejemplo "H1·E8" o "US1-E8".
U5	Subespecificación	BAJA	data-model.md:92	tipo_tramite.nombre_normalizado no define su fórmula (área usa lower(unaccent(trim)) y usuario lower(trim)).	Definir la fórmula.
U6	Ambigüedad	BAJA	spec.md:223; research.md:86	CUENTA_DESBLOQUEADA se registra en el siguiente intento, no cuando vence el bloqueo, así que su hora no es la del fin real.	Guardar bloqueado_hasta en el detalle del evento y aclararlo en la spec.
G6	Cobertura	BAJA	spec.md:345 (FR-031); tasks.md:T027	Nada impide ni prueba un DELETE del rol de la aplicación sobre las tablas de administracion.	Revocar DELETE en T027 y probarlo en T020.
U7	Subespecificación	BAJA	plan.md:237; tasks.md	Ninguna tarea crea frontend/src/main.tsx ni App.tsx. resultados-rendimiento.md y checklists/seguridad.md no figuran en la estructura del plan.	Agregarlos a T068 y al árbol del plan.
D1	Duplicación	BAJA	spec.md:289 (FR-013), 325 (FR-026)	Los dos requisitos exigen el rol y el área del actor en el evento.	Dejar que FR-013 remita a FR-026.
Cobertura de requisitos
Requisito	¿Tiene tarea?	Tareas	Notas
FR-001, FR-002	Sí	T050, T060, T063	
FR-003, FR-034	Sí	T048, T061	
FR-004, FR-006	Sí	T047, T059	
FR-005	Sí	T042, T050, T130	
FR-007	Sí	T046, T054	U6
FR-008	Sí	T048, T087, T096	
FR-009 a FR-012	Sí	T085, T086, T091 a T095	
FR-013	Sí	T072, T087	U3
FR-014, FR-015	Sí	T038, T087, T098	U3
FR-016	Sí	T085, T087, T096	
FR-017 a FR-020	Sí	T102 a T111	
FR-021 a FR-023, FR-025	Sí	T113, T114, T118 a T124	
FR-024	Parcial	T125	Se cumple en Recepción
FR-026, FR-027, FR-030	Sí	T019, T026, T031 a T034	
FR-028	Parcial	T019, T030	G4
FR-029	Parcial	T069 a T083	U1, A1
FR-031	Parcial	T072	G6
FR-032, FR-033	Sí	T045, T048, T053, T062, T063, T097	I3, I4
SC-001, SC-003, SC-004, SC-005	Sí	distribuidas, T087, T050, T130, T110, T124	
SC-002	Parcial	T070	A1
SC-007	Parcial	T128	G1 (solo inicio de sesión)
SC-008	Parcial	T114	G5 (falta la parte de usuarios)
SC-006	—	—	Meta de usabilidad del proyecto; no se puede construir, queda fuera del cálculo
Cobertura de campos restringidos
Campo (Entidad.campo)	Ubicación canónica	Tareas que lo implementan	Notas
area.nombre, area.estado, area.version	data-model.md:16-19	T039	✓
area.nombre_normalizado	data-model.md:17	T028 (solo area.*)	G2
usuario.nombre_usuario, nombre_completo, estado, version	data-model.md:31-40	T039	✓
usuario.nombre_usuario_normalizado, hash_contrasena	data-model.md:32, 34	T028 (solo usuario.*)	G2
usuario.hash_contrasena_asignada	data-model.md:35	T091 (solo se menciona; la cita es de asignacion.*)	G2
usuario.debe_cambiar_contrasena	data-model.md:36	T044	✓
usuario.intentos_fallidos, bloqueado_hasta	data-model.md:38-39	T054 (data-model.md genérico), T046	✓
asignacion.rol, area_id, vigente_desde, vigente_hasta	data-model.md:57-60	T039	✓
asignacion.registrada_por	data-model.md:61	T028 (solo asignacion.*)	G2
sesion.token_hash	data-model.md:74	T028	✓
sesion.ultima_actividad, expira_absoluta, cerrada_en, motivo_cierre	data-model.md:77-80	T055	✓
tipo_tramite.nombre, estado, version	data-model.md:91-94	T118	✓
tipo_tramite.nombre_normalizado	data-model.md:92	T029 (solo tipo_tramite.*)	G2, U5
condicion_tipo_tramite.costo, plazo_dias_habiles, numero_version	data-model.md:103-106	T029	✓
condicion_tipo_tramite.requisitos (de 1 a 500 caracteres cada uno)	data-model.md:104	T118 (solo condicion_tipo_tramite.*)	G2; ninguna tarea menciona el límite de 500
evento.accion, actor_tipo, entidad_tipo	data-model.md:123-129	T031	✓
evento.secuencia, evento.hash	data-model.md:120, 135	T032 (sin el prefijo data-model.md)	G2
evento.hash_anterior, detalle, actor_rol, actor_area_*, entidad_etiqueta	data-model.md:125-134	Solo pruebas (T018, T019, T072)	G3
verificacion_integridad.origen, estado, primera_secuencia_afectada	data-model.md:155-161	T075	✓
verificacion_integridad.detalle	data-model.md:162	Solo prueba (T069)	G3
alerta_integridad.revisada_por, revisada_en	data-model.md:171	Solo prueba (T071)	G3
No encontré tareas que contradigan las restricciones de data-model.md. Por ejemplo, el "recorte" de area.nombre en T102 es compatible con "sin espacios al inicio ni al final".

Problemas de alineación con la constitución
C1 (Principio VII): faltan pruebas end-to-end para US2, US4 y US5.
C2 (Principio III): la spec sigue en estado "Borrador".
I4 (Principio III, en menor grado): hay reglas de contraseña que no están en la spec.
Tareas sin requisito asociado
Ninguna. Todas las tareas de las Fases 1, 2 y 8 son de infraestructura o transversales y tienen justificación en el plan.

Métricas
Requisitos: 41 (34 FR y 7 SC que se pueden construir).
Tareas: 133.
Cobertura: 100 % de los requisitos tiene al menos una tarea; 8 la tienen solo en parte.
Ambigüedades: 2 (A1, U6).
Subespecificaciones: 6 (U1 a U5, U7).
Duplicaciones: 1.
Problemas críticos: 2.
Próximos pasos
Resolver C1 y C2 antes de /speckit-implement. C2 es una sola línea en spec.md. C1 son 3 tareas E2E nuevas en tasks.md, o una excepción justificada en el plan.
Corregir las ALTAS: I1 y G1 en tasks.md y research.md (límite por IP, trust proxy y k6 con operaciones de administración); A1 en la spec (precisar SC-002) y en research D3; G2 y G3 agregando las citas data-model.md › entidad.campo.
MEDIAS: I4 requiere /speckit-specify o una edición manual de FR-033. I2, U1 a U4, G4, G5 e I3 son ediciones manuales de tasks.md y data-model.md.
¿Quieres que te sugiera ediciones concretas para los 9 problemas principales (C1, C2, I1, G1, A1, G2, G3, I2 e I4)? No aplicaré nada sin tu aprobación.