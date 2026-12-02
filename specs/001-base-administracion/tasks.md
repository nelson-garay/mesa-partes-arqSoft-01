---
description: "Lista de tareas de la funcionalidad 001-base-administracion"
---

# Tareas: Base y administración del sistema

**Entrada**: documentos de diseño de `specs/001-base-administracion/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)).

**Pruebas**: se incluyen por pedido expreso. En cada fase, **las pruebas se escriben primero y
deben fallar** antes de implementar.

**Organización**: una fase por historia de usuario de la spec. Cada fase termina en un
**punto de control** que se valida antes de pasar a la siguiente.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos y sin dependencias pendientes).
- **[USn]**: historia de usuario de la spec (US1 = Historia 1, …, US5 = Historia 5).
- **Hn-Ek**: escenario de aceptación *k* de la historia *n* de la spec (por ejemplo, H1-E8). No
  confundir con HU18 y HU19, que son historias de `docs/`.
- Rutas del backend relativas a `backend/`; del frontend, a `frontend/`.
- **Citas al modelo**: `data-model.md › entidad.campo` remite a la definición canónica del campo
  (tipo, longitud, enumeración, restricciones). La tarea no repite esas reglas.
- **IDs estables**: los IDs no se renumeran. T045, T053, T056, T057 (política de contraseñas) y
  T077 (ancla) se movieron a la Fase 2 conservando su ID; las tareas nuevas van de T134 en
  adelante.

---

## Fase 1: Preparación (infraestructura compartida)

**Propósito**: esqueleto del repositorio, herramientas y contenedores (plan, "Estructura del
proyecto" y "Docker Compose y CI").

- [X] T001 Crear la estructura de carpetas del plan (`backend/`, `frontend/`, `e2e/`, `perf/`, `postgres/initdb/`, `.github/workflows/`) y el `.gitignore` de la raíz que excluya `.env`, `node_modules/`, `dist/`, `coverage/`, los informes de Playwright y `perf/credenciales.json`, en `.gitignore`
- [X] T002 Inicializar el backend con TypeScript 5 y `"engines": { "node": ">=26" }`; dependencias: express@5, pg, node-pg-migrate, pg-boss, argon2, zod, canonicalize, helmet, express-rate-limit, pino, pino-http, redis; dependencias de desarrollo: jest, ts-jest, supertest, jest-openapi, @testcontainers/postgresql, @testcontainers/redis, eslint, typescript-eslint, prettier, dependency-cruiser; scripts `dev`, `build`, `start`, `migrar`, `crear-admin-inicial`, `sembrar-perf`, `typecheck`, `lint`, `depcruise`, `test:unit`, `test:integration`, `test:contract`, en `backend/package.json`
- [X] T003 [P] Configurar TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `module` NodeNext) en `backend/tsconfig.json`
- [X] T004 [P] Configurar ESLint (typescript-eslint) y Prettier en `backend/eslint.config.js` y `.prettierrc`
- [X] T005 [P] Configurar Jest con tres proyectos (`unit`, `integration`, `contract`) y ts-jest en `backend/jest.config.ts`
- [X] T006 [P] Escribir las seis reglas de dependencia del plan (`dominio-puro`, `aplicacion-solo-dominio`, `presentacion-sin-infraestructura`, `modulos-por-index`, `shared-no-conoce-modulos`, `sin-ciclos`) en `backend/.dependency-cruiser.cjs`
- [X] T007 [P] Inicializar el frontend con React 19, Vite, TypeScript y React Router; `"engines": { "node": ">=26" }`, en `frontend/package.json`, `frontend/vite.config.ts` y `frontend/tsconfig.json`
- [X] T008 [P] Configurar ESLint, Jest y Testing Library (jsdom) en el frontend, en `frontend/eslint.config.js` y `frontend/jest.config.ts`
- [X] T009 [P] Crear la imagen multietapa del backend basada en `node:26`, con `TZ=America/Lima` y un arranque que ejecute las migraciones (rol `migrador`) antes de iniciar la API, en `backend/Dockerfile`
- [X] T010 [P] Crear la imagen del frontend (compilación con Vite → archivos estáticos) en `frontend/Dockerfile`
- [X] T011 [P] Configurar Caddy: HTTPS, `/` → archivos del frontend, `/api` → `backend:3000` en la red interna; `reverse_proxy` sin `trusted_proxies`, para que Caddy reemplace `X-Forwarded-For` con la IP real del cliente (research D2), en `Caddyfile`
- [X] T012 Definir los 5 servicios (postgres 18, redis 8, backend, frontend, caddy): red interna, solo Caddy publica los puertos 80 y 443, `restart: unless-stopped`, `healthcheck`, volúmenes `pg-datos`, `redis-datos`, `archivos` y `caddy-datos`, `postgres/initdb/` montado en `/docker-entrypoint-initdb.d` y `TZ=America/Lima`; el backend recibe **cada** variable de `.env.example` con `environment:` y la forma `${VAR:-valor por defecto}` (no con `env_file:`), para que un `--env-file` adicional como `perf/.env.k6` llegue al contenedor; además, `PERF_SIEMBRA: ${PERF_SIEMBRA:-0}` (solo la usa T127), en `docker-compose.yml`
- [X] T134 [P] Crear el script de inicialización de PostgreSQL que, como superusuario y solo con el volumen nuevo, crea los roles `migrador` (dueño de los esquemas, con `CREATE` sobre la base) y `app_mesa_partes` con `DB_MIGRADOR_PASSWORD` y `DB_APP_PASSWORD`, y el esquema `pgboss` con `app_mesa_partes` como dueño (research D4), en `postgres/initdb/01-roles.sh`
- [X] T013 [P] Listar todas las variables del plan **sin valores secretos** (`POSTGRES_PASSWORD=`, `DB_APP_PASSWORD=`, `DB_MIGRADOR_PASSWORD=`, `DB_SERVIDOR=postgres`, `DB_PUERTO=5432`, `DB_NOMBRE=mesa_partes`, `REDIS_URL=redis://redis:6379`, `SESION_INACTIVIDAD_MINUTOS=30`, `SESION_DURACION_MAXIMA_HORAS=12`, `RATE_LIMIT_SESION=30`, `BLOQUEO_INTENTOS=5`, `BLOQUEO_MINUTOS=15`, `CONTRASENA_MINIMO=15`, `ARGON2_MEMORIA_KIB=19456`, `ARGON2_ITERACIONES=2`, `HISTORIAL_VERIFICACION_CRON=0 2 * * *`, `HISTORIAL_ANCLA_RUTA=/datos/historial/anclas.log`, `DOMINIO=`, `ORIGEN_PERMITIDO=`) en `.env.example`
- [X] T014 [P] Crear el pipeline de la CI con Node 26: `npm ci` (backend y frontend), `typecheck`, `lint`, `depcruise`, pruebas unitarias, de integración y de contrato, construcción de imágenes, `docker compose up` + Playwright, y `gitleaks`; job manual `workflow_dispatch` que levanta el sistema con `perf/.env.k6`, siembra los usuarios de prueba (T127) y ejecuta los dos scripts de k6, en `.github/workflows/ci.yml`
- [X] T015 [P] Configurar Playwright para que apunte a `https://localhost` (certificado local de Caddy), con dos proyectos: `general` (todas las pruebas salvo `alerta-integridad.spec.ts`) y `historial-alterado` (solo `alerta-integridad.spec.ts`), que declara `dependencies: ['general']` para ejecutarse **al final**, en `e2e/package.json` y `e2e/playwright.config.ts`
- [X] T016 [P] Copiar el contrato `specs/001-base-administracion/contracts/openapi.yaml` a `backend/openapi/openapi.yaml`

**Punto de control 1**: `npm run typecheck`, `npm run lint` y `npm run depcruise` terminan sin
errores en backend y frontend; `docker compose config` es válido; con un volumen nuevo,
PostgreSQL arranca con los roles `migrador` y `app_mesa_partes`; la CI corre (aunque todavía no
haya pruebas).

---

## Fase 2: Fundamentos (prerrequisitos bloqueantes)

**Propósito**: configuración, unidad de trabajo (ADR-011), migraciones, registro de eventos del
Historial con la cadena de huellas y el ancla por evento, middlewares comunes, entidades base de
Administración, política de contraseñas (FR-033) y el administrador inicial. Todas las
historias dependen de esta fase.

**⚠️ CRÍTICO**: ninguna historia puede empezar hasta terminar esta fase.

### Pruebas de los fundamentos (escribir primero; deben fallar)

- [X] T017 [P] Prueba de integración de la unidad de trabajo: confirma y revierte; reutiliza la transacción abierta en llamadas anidadas; `despuesDeConfirmar` se ejecuta solo después de un commit exitoso y nunca tras una reversión, en `backend/tests/integration/shared/unidad-de-trabajo.test.ts`
- [X] T018 [P] Prueba unitaria de la huella: JSON canónico RFC 8785 estable ante el orden de las claves; el primer evento usa 32 bytes en cero como `hash_anterior`; `hash = SHA-256(hash_anterior ‖ JCS(evento))` (`data-model.md › evento.hash`, `evento.hash_anterior`), en `backend/tests/unit/historial/huella.test.ts`
- [X] T019 [P] Prueba de integración de `registrarEvento`: 20 escrituras simultáneas producen `evento.secuencia` sin huecos y una cadena válida; si falla el evento se revierte también la operación del llamador (FR-027); `UPDATE`, `DELETE` y `TRUNCATE` sobre `historial.evento` fallan con el rol `app_mesa_partes` (FR-028); el `detalle` nunca contiene claves `contrasena*` (`data-model.md › evento.detalle`); un `evento_corregido_id` inexistente se rechaza (FR-028; `data-model.md › evento.evento_corregido_id`); tras confirmar se anexa al ancla (con `HISTORIAL_ANCLA_RUTA` en un directorio temporal) una línea `fecha|secuencia|hash` por evento, y tras revertir no se anexa nada (research D3), en `backend/tests/integration/historial/registrar-evento.test.ts`
- [X] T020 [P] Prueba de integración de las migraciones: unicidad normalizada de `area.nombre_normalizado`, `usuario.nombre_usuario_normalizado` y `tipo_tramite.nombre_normalizado`; exclusión temporal de `asignacion` y `condicion_tipo_tramite`; los `CHECK` de `condicion_tipo_tramite.costo` y `plazo_dias_habiles` (todo según `data-model.md`); `DELETE` y `TRUNCATE` sobre `area`, `usuario`, `asignacion`, `sesion`, `tipo_tramite` y `condicion_tipo_tramite` fallan con el rol `app_mesa_partes` (FR-031), en `backend/tests/integration/migraciones.test.ts`
- [X] T021 [P] Pruebas unitarias de los middlewares comunes: `validar` responde 400 problem+json con `errores[]` en español; `manejadorErrores` traduce `ReglaNegocioError` a 409, `NoEncontradoError` a 404, `ConflictoVersionError` a 412, falta de If-Match a 428 y `ContrasenaRechazadaError` a 422; `proteccionCsrf` responde 403 sin `X-Requested-With` o con un `Origin` ajeno; el `requerirRol` que crea `crearRequerirRol(registrar)` responde 403 y llama a `registrar` con el usuario, el método y la ruta (`ACCESO_DENEGADO`), en `backend/tests/unit/shared/http.test.ts`
- [X] T045 [P] Prueba unitaria de la política de contraseña: rechaza 14 caracteres y acepta 15 (H1-E8); mínimo configurable; máximo de 128 (FR-033); acepta espacios y tildes; normaliza a NFKC antes de comparar; rechaza contraseñas de la lista común y términos del instituto con o sin tildes y mayúsculas (H1-E9); rechaza contraseñas iguales al usuario o que lo contienen (FR-033); rechaza la contraseña asignada al elegir una nueva (FR-033), en `backend/tests/unit/administracion/politica-contrasena.test.ts`

### Implementación de los fundamentos

- [X] T022 Leer y validar con zod todas las variables de `.env.example`, con sus valores por defecto (incluidas `HISTORIAL_ANCLA_RUTA` y las de conexión a PostgreSQL y Redis), en `backend/src/shared/config.ts`
- [X] T023 [P] Crear los errores del dominio (`ReglaNegocioError`, `NoEncontradoError`, `ConflictoVersionError`, `ContrasenaRechazadaError` con `motivos[]`) en `backend/src/shared/errores.ts`
- [X] T024 [P] Crear el puerto `Reloj` y su implementación con la hora del sistema, en `backend/src/shared/reloj.ts`
- [X] T025 Crear el pool de `pg` y `clienteActual()` (cliente de la transacción vigente o, si no hay, el pool) en `backend/src/shared/db/pool.ts`
- [X] T026 Implementar `UnidadDeTrabajo` con `AsyncLocalStorage` (`ejecutar`, `despuesDeConfirmar`) según ADR-011 y research D8, en `backend/src/shared/db/unidad-de-trabajo.ts`
- [X] T027 Crear la migración inicial (corre como `migrador`; los roles ya existen por T134): extensiones `btree_gist` y `unaccent`, esquemas `administracion` e `historial`, `USAGE` para `app_mesa_partes` y `ALTER DEFAULT PRIVILEGES` que le dan solo `SELECT`, `INSERT` y `UPDATE` sobre las tablas de `administracion` (sin `DELETE` ni `TRUNCATE`, FR-031), en `backend/migrations/001_esquemas-y-permisos.sql`
- [X] T028 Crear las tablas de Administración `area`, `usuario`, `asignacion` y `sesion` con todos sus campos, restricciones e índices según `data-model.md › area.*`, `usuario.*`, `asignacion.*` (incluida la exclusión `EXCLUDE USING gist`) y `sesion.*`; las claves `data-model.md › area.id`, `usuario.id`, `asignacion.id` y `sesion.id` con `DEFAULT uuidv7()` (nativo de PostgreSQL 18); `data-model.md › area.creada_en` y `area.actualizada_en` con `DEFAULT now()`; en particular `data-model.md › area.nombre_normalizado`, `usuario.nombre_usuario_normalizado`, `usuario.hash_contrasena`, `usuario.hash_contrasena_asignada`, `asignacion.usuario_id`, `asignacion.registrada_por`, `sesion.usuario_id` y `sesion.token_hash` (UNIQUE), en `backend/migrations/002_administracion.sql`
- [X] T029 Crear las tablas del catálogo según `data-model.md › tipo_tramite.*` (con `data-model.md › tipo_tramite.id` y `condicion_tipo_tramite.id` como `DEFAULT uuidv7()`; incluido `data-model.md › tipo_tramite.nombre_normalizado`) y `condicion_tipo_tramite.*` (incluidos `data-model.md › condicion_tipo_tramite.requisitos`, los CHECK de `condicion_tipo_tramite.costo` y `condicion_tipo_tramite.plazo_dias_habiles`, el UNIQUE de `condicion_tipo_tramite.numero_version` por tipo y la exclusión de `condicion_tipo_tramite.vigente_desde` y `vigente_hasta`), en `backend/migrations/003_catalogo.sql`
- [X] T030 Crear las tablas del Historial según `data-model.md › evento.*`, `verificacion_integridad.*` y `alerta_integridad.*`, en particular `data-model.md › evento.id` (UNIQUE), `evento.fecha_hora`, `evento.actor_id` (sin FK), `evento.actor_nombre_usuario`, `evento.entidad_id`, `verificacion_integridad.solicitada_por`, `verificacion_integridad.eventos_verificados`, `verificacion_integridad.ultima_secuencia`, `verificacion_integridad.iniciada_en`, `verificacion_integridad.finalizada_en` y `alerta_integridad.verificacion_id` (FK); y `data-model.md › verificacion_integridad.id` y `alerta_integridad.id` con `DEFAULT uuidv7()`; el disparador `BEFORE UPDATE OR DELETE` que lanza un error sobre `historial.evento`; y los permisos `INSERT` y `SELECT` para `app_mesa_partes` (sin `UPDATE`, `DELETE` ni `TRUNCATE`), en `backend/migrations/004_historial.sql`
- [X] T031 [P] Crear la entidad `Evento` con su catálogo de acciones (`data-model.md › evento.accion`, `evento.actor_tipo`, `evento.entidad_tipo`) y sus datos de identificación, del actor y de la entidad (`data-model.md › evento.id`, `evento.fecha_hora`, `evento.actor_id`, `evento.actor_nombre_usuario`, `evento.entidad_id`, `evento.actor_rol`, `evento.actor_area_id`, `evento.actor_area_nombre`, `evento.entidad_etiqueta`, `evento.detalle`, `evento.evento_corregido_id`; incluidas las acciones `USUARIOS_CONSULTADOS`, `USUARIO_CONSULTADO` e `INTEGRIDAD_ERROR`), el cálculo de la cadena (`data-model.md › evento.hash_anterior`, `evento.hash`), el puerto `RepositorioEventos` y el puerto `Ancla` (`anexar`, `leerPorSecuencia`), en `backend/src/modules/historial/domain/evento.ts`, `huella.ts`, `evento.repository.ts` y `ancla.port.ts`
- [X] T077 Implementar `ArchivoAncla`: anexa `fecha|secuencia|hash` en `HISTORIAL_ANCLA_RUTA` (por defecto `/datos/historial/anclas.log`) con una cola dentro del proceso; nunca reescribe ni borra líneas; si la escritura falla, lo registra en el log de la aplicación; ofrece la lectura indexada por secuencia para la verificación (research D3), en `backend/src/modules/historial/infrastructure/archivo-ancla.ts`
- [X] T032 Implementar `PostgresEventoRepository`: `pg_advisory_xact_lock`, leer el último par (`data-model.md › evento.secuencia`, `evento.hash`) e insertar el siguiente con `clienteActual()`; comprobar que existe un evento por id (para `evento_corregido_id`), en `backend/src/modules/historial/infrastructure/postgres-evento.repository.ts`
- [X] T033 Implementar `RegistrarEventoUseCase`: rechaza un `detalle` con claves de contraseña o hash (`data-model.md › evento.detalle`) y un `evento_corregido_id` inexistente (`data-model.md › evento.evento_corregido_id`); tras insertar, programa con `despuesDeConfirmar` la línea del ancla (`Ancla.anexar`), en `backend/src/modules/historial/application/registrar-evento.use-case.ts`
- [X] T034 Crear la raíz de composición del Historial (con `ArchivoAncla`) y su API pública con `historial.registrarEvento` (contracts/api-publica-modulos.md), en `backend/src/modules/historial/historial.module.ts` y `backend/src/modules/historial/index.ts`
- [X] T035 Crear la aplicación Express (`trust proxy` = 1 para Caddy; helmet; `pino-http` con `redact` de `*.contrasena*`; JSON; `GET /api/v1/salud` para el `healthcheck`), los puertos `VerificadorSesion` y `UsuarioEnSesion` y el contexto de la petición con `AsyncLocalStorage` (`usuarioActual()`, `ipActual()`; contracts/api-publica-modulos.md), en `backend/src/shared/http/app.ts` y `backend/src/shared/http/sesion.ts`
- [X] T036 [P] Implementar los middlewares `validar(esquema)` y `manejadorErrores` (problem+json, RFC 9457), en `backend/src/shared/http/validacion.middleware.ts` y `backend/src/shared/http/errores.middleware.ts`
- [X] T037 [P] Implementar `proteccionCsrf` (`X-Requested-With: mesa-partes` y `Origin` igual a `ORIGEN_PERMITIDO` en `POST/PUT/PATCH/DELETE`) en `backend/src/shared/http/csrf.middleware.ts`
- [X] T038 [P] Implementar la fábrica `crearRequerirRol(registrar)`, que devuelve `requerirRol(...roles)` y recibe por inyección la función que registra `ACCESO_DENEGADO` (sin importar módulos), en `backend/src/shared/http/autorizacion.middleware.ts`
- [X] T039 [P] Crear las entidades base de Administración: `Rol` (`data-model.md › asignacion.rol`), `Area` con `estado` y `version` (`data-model.md › area.nombre`, `area.estado`, `area.version`), `Usuario` con su normalización (`data-model.md › usuario.nombre_usuario`, `usuario.nombre_completo`, `usuario.estado`, `usuario.version`) y `Asignacion` (`data-model.md › asignacion.area_id`, `asignacion.vigente_desde`, `asignacion.vigente_hasta`), en `backend/src/modules/administracion/domain/rol.ts`, `area.ts`, `usuario.ts` y `asignacion.ts`
- [X] T040 [P] Crear los puertos de Administración: `RepositorioUsuarios`, `RepositorioAreas`, `RegistroHistorial` y `HashContrasena`, en `backend/src/modules/administracion/domain/usuario.repository.ts`, `area.repository.ts`, `registro-historial.port.ts` y `hash-contrasena.port.ts`
- [X] T041 Implementar `PostgresUsuarioRepository` (buscar por `data-model.md › usuario.nombre_usuario_normalizado`, obtener con la asignación vigente, crear con su primera asignación, actualizar con bloqueo optimista por `usuario.version`) y `PostgresAreaRepository` (crear, obtener, listar activas), en `backend/src/modules/administracion/infrastructure/postgres-usuario.repository.ts` y `postgres-area.repository.ts`
- [X] T042 [P] Implementar `HistorialAdapter` (puerto `RegistroHistorial` → `modules/historial/index.ts`; arma el actor `USUARIO` con el id, el rol y el área de `usuarioActual()`, o usa el actor `SISTEMA` o `ANONIMO` que recibe explícitamente, FR-013 y FR-026) y `Argon2HashContrasena` (normalización NFKC, parámetros de `config`, `necesitaRecalculo`), en `backend/src/modules/administracion/infrastructure/historial.adapter.ts` y `argon2-hash-contrasena.ts`
- [X] T053 [P] Implementar la política de contraseña (FR-033, incluidos el máximo de 128 y el rechazo de contraseñas que contienen el nombre de usuario) y el puerto `ListaBloqueadas` (research D1), en `backend/src/modules/administracion/domain/politica-contrasena.ts` y `backend/src/modules/administracion/domain/lista-bloqueadas.port.ts`
- [X] T056 [P] Crear la lista inicial de contraseñas comunes y de términos institucionales (nombre del IES, "hierro pozo", "ayacucho", "mesa de partes", etc.), en `backend/config/contrasenas-comunes.txt` y `backend/config/terminos-institucionales.txt`
- [X] T057 Implementar `ArchivoListaBloqueadas`, que carga y normaliza los dos archivos al arrancar, en `backend/src/modules/administracion/infrastructure/archivo-lista-bloqueadas.ts`
- [X] T043 Crear la raíz de composición y la API pública de Administración, y `main.ts`: configuración, pool, unidad de trabajo, Redis y pg-boss; crea `requerirRol` con `crearRequerirRol`, inyectándole una función que registra `ACCESO_DENEGADO` con `historial.registrarEvento`, y lo pasa a los módulos; registra `proteccionCsrf` **una sola vez y de forma global** sobre `/api/v1`, antes de las rutas; junta los módulos y registra los demás middlewares comunes en el orden de contracts/api-publica-modulos.md, en `backend/src/modules/administracion/administracion.module.ts`, `backend/src/modules/administracion/index.ts` y `backend/src/main.ts`
- [X] T044 Crear el comando `crear-admin-inicial`: pide el usuario, el nombre completo, el nombre del área inicial y la contraseña, validada con la **política completa** de FR-033 (T053 y T057); crea el área y el usuario `ADMINISTRADOR_SISTEMA` con `usuario.debe_cambiar_contrasena = true` (`data-model.md › usuario.debe_cambiar_contrasena`) y registra `AREA_CREADA` y `USUARIO_CREADO` con el actor `SISTEMA`; falla si ya existe un administrador, en `backend/scripts/crear-admin-inicial.ts`

**Punto de control 2**: T017 a T021 y T045 pasan; `docker compose up -d --build` deja los 5
servicios en estado *healthy*; `npm run crear-admin-inicial` rechaza una contraseña de la lista
de bloqueadas, crea el administrador y los dos eventos encadenados, y el ancla tiene sus dos
líneas; dependency-cruiser no reporta violaciones; la CI está en verde.

---

## Fase 3: Historia de usuario 1 — Acceso del personal al sistema (Prioridad: P1) 🎯 MVP

**Objetivo**: iniciar y cerrar sesión con una cookie segura; bloqueo por intentos; cierre por
inactividad y por duración máxima; cambio obligatorio de la contraseña asignada; registro de
cada intento (FR-001 a FR-008, FR-032 a FR-034). La política de contraseñas (FR-033) ya existe
desde la Fase 2.

**Prueba independiente**: con el administrador inicial de la Fase 2, comprobar que puede
ingresar y debe cambiar su contraseña, que una contraseña errónea o un usuario desactivado no
ingresa, que cerrar sesión impide seguir operando y que cada intento queda en el historial
(quickstart, escenarios 1 a 3 y 7).

### Pruebas de la historia 1 (escribir primero; deben fallar)

- [X] T046 [P] [US1] Prueba unitaria de la política de bloqueo: el quinto fallo seguido fija `usuario.bloqueado_hasta` en ahora + 15 min; durante el bloqueo no se verifica la contraseña; un inicio exitoso pone `usuario.intentos_fallidos` en 0; los valores son configurables (FR-007; `data-model.md › usuario.intentos_fallidos`, `usuario.bloqueado_hasta`), en `backend/tests/unit/administracion/politica-bloqueo.test.ts`
- [X] T047 [P] [US1] Prueba unitaria de `IniciarSesionUseCase` con repositorios en memoria: el mismo error para usuario inexistente, desactivado, bloqueado o con contraseña incorrecta (FR-006); se calcula un hash de relleno si el usuario no existe; registra `INICIO_SESION_FALLIDO` con su motivo, `CUENTA_BLOQUEADA`, `CUENTA_DESBLOQUEADA` (en el primer intento posterior al vencimiento, con `bloqueadoHasta` en el detalle) e `INICIO_SESION_EXITOSO` con el usuario intentado (FR-004); recalcula el hash si cambian los parámetros, en `backend/tests/unit/administracion/iniciar-sesion.use-case.test.ts`
- [X] T048 [P] [US1] Pruebas unitarias de `VerificarSesionUseCase`, `CerrarSesionUseCase` y `CambiarContrasenaUseCase`: la sesión vence a los 30 min de inactividad (FR-003) y a las 12 h aunque haya actividad (FR-034), con su `sesion.motivo_cierre`; `sesion.ultima_actividad` se actualiza como máximo una vez por minuto; un usuario desactivado invalida la sesión; cambiar la contraseña vacía `usuario.hash_contrasena_asignada`, pone `usuario.debe_cambiar_contrasena` en false, cierra las demás sesiones y registra `CONTRASENA_CAMBIADA` sin la contraseña (FR-032), en `backend/tests/unit/administracion/sesion.use-cases.test.ts`
- [X] T049 [P] [US1] Prueba de contrato de `POST`, `GET` y `DELETE /sesion` y `PUT /sesion/contrasena` contra `backend/openapi/openapi.yaml`, en `backend/tests/contract/sesion.contract.test.ts`
- [X] T050 [P] [US1] Prueba de integración del flujo de sesión: la cookie `__Host-sesion` lleva HttpOnly, Secure, SameSite=Strict y Path=/; solo se guarda `sesion.token_hash`; 401 después de cerrar sesión; un usuario desactivado no puede ingresar (H1-E3); con el cambio pendiente, las demás rutas responden 403 `CAMBIO_CONTRASENA_REQUERIDO` (H1-E7); ninguna contraseña aparece en `administracion.usuario`, `historial.evento` ni en los registros de la aplicación (SC-004); 429 al superar `RATE_LIMIT_SESION` desde una IP, mientras otra IP (distinto `X-Forwarded-For`, con `trust proxy` = 1) todavía puede ingresar, en `backend/tests/integration/administracion/sesion.test.ts`
- [X] T051 [P] [US1] Prueba de los componentes `InicioSesion` (mensaje genérico ante un fallo) y `CambioContrasena` (muestra los motivos de rechazo, el mínimo y el máximo), en `frontend/tests/sesion.test.tsx`
- [X] T052 [P] [US1] Prueba end-to-end del inicio de sesión: exitoso, fallido con el mensaje genérico, bloqueo tras 5 intentos, cambio obligatorio de contraseña y cierre de sesión, en `e2e/inicio-sesion.spec.ts`

### Implementación de la historia 1

- [X] T054 [P] [US1] Implementar la política de bloqueo sobre `usuario.intentos_fallidos` y `usuario.bloqueado_hasta` (`data-model.md`), en `backend/src/modules/administracion/domain/politica-bloqueo.ts`
- [X] T055 [P] [US1] Crear la entidad `Sesion` (validez según `data-model.md › sesion.ultima_actividad`, `sesion.expira_absoluta`, `sesion.cerrada_en`, `sesion.motivo_cierre`) y el puerto `RepositorioSesiones`, en `backend/src/modules/administracion/domain/sesion.ts` y `backend/src/modules/administracion/domain/sesion.repository.ts`
- [X] T058 [US1] Implementar `PostgresSesionRepository`: crear la sesión guardando el SHA-256 del token en `sesion.token_hash`; validar sesión, usuario y asignación vigente en una sola consulta; tocar `sesion.ultima_actividad`; cerrar una sesión o todas las de un usuario; en `backend/src/modules/administracion/infrastructure/postgres-sesion.repository.ts`
- [X] T059 [US1] Implementar `IniciarSesionUseCase` (bloqueo, `CUENTA_DESBLOQUEADA` con `bloqueadoHasta`, hash de relleno, eventos, token de 32 bytes) en `backend/src/modules/administracion/application/iniciar-sesion.use-case.ts`
- [X] T060 [P] [US1] Implementar `CerrarSesionUseCase` (evento `SESION_CERRADA`) en `backend/src/modules/administracion/application/cerrar-sesion.use-case.ts`
- [X] T061 [US1] Implementar `VerificarSesionUseCase` como `VerificadorSesion` (inactividad, duración máxima, estado del usuario y rol y área vigentes en cada petición) en `backend/src/modules/administracion/application/verificar-sesion.use-case.ts`
- [X] T062 [US1] Implementar `CambiarContrasenaUseCase` (verifica la actual, aplica la política de T053 y cierra las demás sesiones) en `backend/src/modules/administracion/application/cambiar-contrasena.use-case.ts`
- [X] T063 [US1] Implementar los middlewares `autenticacion` (cookie → `req.usuario` y contexto de la petición para `usuarioActual()`; 401) y `cambioContrasenaObligatorio` (FR-032), en `backend/src/shared/http/autenticacion.middleware.ts` y `backend/src/shared/http/cambio-contrasena.middleware.ts`
- [X] T064 [US1] Implementar las rutas de `/sesion` con esquemas zod, controlador, cookie `__Host-sesion` y `express-rate-limit` en `POST /sesion` (`RATE_LIMIT_SESION` intentos por IP cada 15 min, leído de `config`), en `backend/src/modules/administracion/presentation/sesion.schema.ts`, `sesion.controller.ts` y `sesion.routes.ts`
- [X] T065 [US1] Conectar los casos de uso de la sesión en `administracion.module.ts`, exponer `administracion.verificadorSesion` en `index.ts` y registrar `autenticacion` y `cambioContrasenaObligatorio` en `backend/src/main.ts`
- [X] T066 [P] [US1] Crear el cliente HTTP: `credentials: 'include'`, `X-Requested-With`, `If-Match` a partir del ETag y lectura de problem+json, en `frontend/src/api/cliente.ts`
- [X] T067 [P] [US1] Crear el contexto de sesión, las guardas por rol y la redirección obligatoria al cambio de contraseña, en `frontend/src/sesion/ContextoSesion.tsx` y `frontend/src/sesion/Guardas.tsx`
- [X] T068 [US1] Crear el punto de entrada y el armazón de la aplicación (`main.tsx` monta `App` con el contexto de sesión y el enrutador), las páginas de inicio de sesión y de cambio de contraseña y sus rutas, en `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/paginas/InicioSesion.tsx`, `frontend/src/paginas/CambioContrasena.tsx` y `frontend/src/rutas.tsx`

**Punto de control 3 (MVP)**: T046 a T052 pasan; quickstart, escenarios 1 a 3 y 7, se cumplen a
mano; el historial muestra cada intento con su motivo y ninguna contraseña legible.

---

## Fase 4: Historia de usuario 2 — Historial inalterable de actuaciones (Prioridad: P1)

**Objetivo**: verificación de integridad diaria y a pedido contra el ancla por evento, alertas a
los administradores hasta que una se marque como revisada (FR-028 a FR-030, SC-002). El registro
de eventos y el ancla ya existen desde la Fase 2.

**Prueba independiente**: hacer operaciones, ejecutar una verificación a pedido (`CORRECTA`),
alterar un evento por fuera del sistema y comprobar que se detecta con la secuencia afectada y
que la alerta aparece al iniciar sesión hasta que se revisa (quickstart, escenarios 14 y 15).

### Pruebas de la historia 2 (escribir primero; deben fallar)

- [X] T069 [P] [US2] Prueba unitaria de `VerificarIntegridadUseCase` con repositorios y ancla en memoria: detecta `HUELLA_INVALIDA`, `SECUENCIA_FALTANTE` y `NO_COINCIDE_CON_ANCLA` (comparando cada evento con su línea del ancla) e informa `primera_secuencia_afectada`; recorre en lotes de 5 000; un evento sin línea en el ancla, o el ancla ausente, da `SIN_ANCLA` y resultado `ERROR`, nunca `CORRECTA`; crea la alerta si es `ALTERADA` o `ERROR` (FR-029), con la primera secuencia afectada o el motivo del error, y registra `INTEGRIDAD_VERIFICADA`, `INTEGRIDAD_ALTERADA` o `INTEGRIDAD_ERROR` (FR-029; `data-model.md › verificacion_integridad.estado`, `verificacion_integridad.detalle`), en `backend/tests/unit/historial/verificar-integridad.use-case.test.ts`
- [X] T070 [P] [US2] Prueba de integración de la verificación: con el disparador desactivado como superusuario, alterar un evento → `ALTERADA` con la secuencia afectada (H2-E4); alterar un evento **y recalcular toda la cadena** → `ALTERADA` por `NO_COINCIDE_CON_ANCLA` en esa secuencia; **insertar** un evento en medio renumerando y recalculando la cadena → `ALTERADA` con la primera secuencia afectada; borrar los últimos eventos → `ALTERADA` por el ancla; un evento cuya línea del ancla falta, o el ancla vaciada → `ERROR`, `INTEGRIDAD_ERROR` y alerta a los administradores (FR-029); la verificación a pedido responde 202 y luego `CORRECTA`; 409 si ya hay una en curso; la tarea diaria queda programada con `HISTORIAL_VERIFICACION_CRON` en America/Lima, en `backend/tests/integration/historial/verificacion.test.ts`
- [X] T071 [P] [US2] Prueba de integración de las alertas: la respuesta de `POST /sesion` y `GET /sesion` incluye `alertasIntegridad` solo para `ADMINISTRADOR_SISTEMA`; al revisarla, ya no aparece para ningún administrador y se registra `ALERTA_INTEGRIDAD_REVISADA` (H2-E6; `data-model.md › alerta_integridad.revisada_por`, `alerta_integridad.revisada_en`), en `backend/tests/integration/historial/alertas.test.ts`
- [X] T072 [P] [US2] Prueba de integración de la identificación persistente: un evento conserva `evento.entidad_etiqueta`, `evento.actor_rol` y `evento.actor_area_nombre` del momento de la actuación aunque luego cambien (H2-E5, FR-013, FR-031), en `backend/tests/integration/historial/identificacion-evento.test.ts`
- [X] T073 [P] [US2] Prueba de contrato de `POST /historial/verificaciones`, `GET /historial/verificaciones/{id}` y `POST /historial/alertas/{id}/revision`, en `backend/tests/contract/historial.contract.test.ts`
- [X] T074 [P] [US2] Prueba del componente `AlertaIntegridad` (muestra la secuencia afectada, o el motivo si la verificación terminó en `ERROR`, y permite marcarla como revisada), en `frontend/tests/alerta-integridad.test.tsx`
- [X] T135 [P] [US2] Prueba end-to-end de la alerta de integridad: el administrador pide una verificación desde la página y ve `CORRECTA`; la prueba altera un evento como superusuario (`docker compose exec -T postgres psql`, con el disparador desactivado) y pide otra; al volver a iniciar sesión, otro administrador ve la alerta con la secuencia afectada; uno la marca como revisada y deja de mostrarse a ambos (H2-E4, H2-E6). **Aislamiento**: guarda el valor original del evento antes de alterarlo y, en un `afterAll` que corre aunque la prueba falle, lo restaura como superusuario, vuelve a activar el disparador, pide una verificación que debe dar `CORRECTA` y marca como revisadas las alertas que quedaran; además corre al final, en el proyecto `historial-alterado` (T015), en `e2e/alerta-integridad.spec.ts`

### Implementación de la historia 2

- [X] T075 [P] [US2] Crear las entidades `VerificacionIntegridad` (`data-model.md › verificacion_integridad.origen`, `verificacion_integridad.estado`, `verificacion_integridad.primera_secuencia_afectada`, `verificacion_integridad.detalle`, `verificacion_integridad.solicitada_por`, `verificacion_integridad.eventos_verificados`, `verificacion_integridad.ultima_secuencia`, `verificacion_integridad.iniciada_en`, `verificacion_integridad.finalizada_en`) y `AlertaIntegridad` (`data-model.md › alerta_integridad.verificacion_id`, `alerta_integridad.revisada_por`, `alerta_integridad.revisada_en`), y los puertos `RepositorioVerificaciones` y `PlanificadorTareas`, en `backend/src/modules/historial/domain/verificacion-integridad.ts`, `alerta-integridad.ts`, `verificacion.repository.ts` y `planificador-tareas.port.ts`
- [X] T076 [P] [US2] Implementar `PostgresVerificacionRepository` (verificaciones, alertas pendientes, marcar como revisada según `data-model.md › alerta_integridad.revisada_por` y `alerta_integridad.revisada_en`, leer eventos por lotes) en `backend/src/modules/historial/infrastructure/postgres-verificacion.repository.ts`
- [X] T078 [P] [US2] Implementar `PgBossPlanificador` (tarea `historial.verificar-integridad` programada con `HISTORIAL_VERIFICACION_CRON` en America/Lima y encolado a pedido) en `backend/src/modules/historial/infrastructure/pgboss-planificador.ts`
- [X] T079 [US2] Implementar `VerificarIntegridadUseCase` (recorrido por lotes, comparación de cada evento con su línea del ancla, resultado `CORRECTA`, `ALTERADA` o `ERROR`, alerta si es `ALTERADA` o `ERROR` (FR-029) y evento `INTEGRIDAD_VERIFICADA`, `INTEGRIDAD_ALTERADA` o `INTEGRIDAD_ERROR`) en `backend/src/modules/historial/application/verificar-integridad.use-case.ts`
- [X] T080 [US2] Implementar `SolicitarVerificacionUseCase` (409 si hay una en curso) y `RevisarAlertaUseCase` (evento `ALERTA_INTEGRIDAD_REVISADA`), en `backend/src/modules/historial/application/solicitar-verificacion.use-case.ts` y `revisar-alerta.use-case.ts`
- [X] T081 [US2] Implementar las rutas de `/historial/verificaciones` y `/historial/alertas/{id}/revision` con el `requerirRol('ADMINISTRADOR_SISTEMA')` que recibe el módulo por inyección, en `backend/src/modules/historial/presentation/historial.schema.ts`, `historial.controller.ts` y `historial.routes.ts`
- [X] T082 [US2] Completar `historial.module.ts` e `index.ts` con `alertasPendientes()`, `rutas` y `registrarTareas()`; registrar el worker de pg-boss dentro del proceso de la API en `backend/src/main.ts`
- [X] T083 [US2] Incluir `alertasIntegridad` en la respuesta de sesión para los administradores, consultando `historial.alertasPendientes()` a través de `HistorialAdapter`, en `backend/src/modules/administracion/application/iniciar-sesion.use-case.ts`, `backend/src/modules/administracion/presentation/sesion.controller.ts` y `backend/src/modules/administracion/infrastructure/historial.adapter.ts`
- [X] T084 [P] [US2] Crear el aviso de alertas (secuencia afectada o motivo del error) y la página de verificación a pedido, en `frontend/src/componentes/AlertaIntegridad.tsx` y `frontend/src/paginas/historial/Verificacion.tsx`

**Punto de control 4**: T069 a T074 y T135 pasan; quickstart, escenarios 14 y 15, se cumplen;
SC-002 queda demostrado por T070 (alteración, cadena recalculada, inserción y borrado).

---

## Fase 5: Historia de usuario 3 — Gestión de usuarios, roles y áreas asignadas (Prioridad: P2)

**Objetivo**: el administrador crea, edita, activa y desactiva usuarios, cambia su asignación de
rol y área con historial, reasigna contraseñas y protege al último administrador (FR-009 a
FR-016).

**Prueba independiente**: crear un usuario con su rol y área (sobre el área inicial de la
Fase 2), comprobar que solo ve las funciones de su rol, cambiar su área, desactivarlo con la
sesión abierta y verificar los eventos (quickstart, escenarios 5, 6, 8, 12 y 13).

### Pruebas de la historia 3 (escribir primero; deben fallar)

- [X] T085 [P] [US3] Prueba unitaria de las reglas de usuario y asignación: formato de `usuario.nombre_usuario` y longitud de `usuario.nombre_completo` (`data-model.md`); área obligatoria y activa (`asignacion.area_id`); cambiar la asignación cierra la vigente y abre otra; no se puede desactivar ni quitar el rol al último administrador activo ni desactivarse a uno mismo (FR-016), en `backend/tests/unit/administracion/usuario.test.ts`
- [X] T086 [P] [US3] Pruebas unitarias de `CrearUsuarioUseCase`, `EditarUsuarioUseCase`, `CambiarAsignacionUseCase`, `CambiarEstadoUsuarioUseCase` y `ReasignarContrasenaUseCase`: eventos con los valores anteriores y nuevos y sin contraseñas; la reasignación pone `usuario.debe_cambiar_contrasena` en true, guarda `usuario.hash_contrasena_asignada` y cierra las sesiones; desactivar cierra las sesiones con `USUARIO_DESACTIVADO`, en `backend/tests/unit/administracion/usuarios.use-cases.test.ts`
- [X] T087 [P] [US3] Prueba de integración de la gestión de usuarios: 409 por nombre duplicado aunque el existente esté desactivado (H3-E2); exclusión temporal de `asignacion`; dos administradores que se desactivan a la vez no dejan el sistema sin administradores (`FOR UPDATE`); 412 y 428 por bloqueo optimista; un usuario desactivado con la sesión abierta recibe 401 en su siguiente petición (FR-008); tras cambiarle el rol con la sesión abierta se aplican los permisos vigentes; un no administrador recibe 403 y se registra `ACCESO_DENEGADO` (H3-E6, FR-015); los eventos guardan el rol y el área del actor (FR-013); tras dos cambios de asignación, `GET /usuarios/{id}/asignaciones` permite obtener el rol y el área vigentes en una fecha anterior a cada cambio, y `asignacionVigenteEn(usuario, fecha)` los devuelve (SC-008); `GET /usuarios` registra `USUARIOS_CONSULTADOS` con los filtros y la página, y `GET /usuarios/{id}` y `GET /usuarios/{id}/asignaciones` registran `USUARIO_CONSULTADO` con el id consultado, sin los datos devueltos en el `detalle` (FR-035), en `backend/tests/integration/administracion/usuarios.test.ts`
- [X] T088 [P] [US3] Prueba de contrato de `/usuarios`, `/usuarios/{id}`, `/usuarios/{id}/asignacion`, `/usuarios/{id}/asignaciones`, `/usuarios/{id}/estado` y `/usuarios/{id}/contrasena`, en `backend/tests/contract/usuarios.contract.test.ts`
- [X] T089 [P] [US3] Pruebas de los componentes de usuarios (lista con filtros, formulario con validación, aviso de 412 "Otro administrador modificó este registro", historial de asignaciones), en `frontend/tests/usuarios.test.tsx`
- [X] T090 [P] [US3] Prueba end-to-end de la gestión de usuarios: crear, cambiar asignación, desactivar con la sesión abierta en otro contexto y acceso denegado al operador, en `e2e/gestion-usuarios.spec.ts`

### Implementación de la historia 3

- [X] T091 [US3] Completar la entidad `Usuario` (crear, editar, activar, desactivar, reasignar la contraseña según `data-model.md › usuario.hash_contrasena_asignada` y `usuario.debe_cambiar_contrasena`) y la regla de asignación (`data-model.md › asignacion.usuario_id`, `asignacion.rol`, `asignacion.area_id`, `asignacion.vigente_desde`, `asignacion.vigente_hasta`, `asignacion.registrada_por`), en `backend/src/modules/administracion/domain/usuario.ts` y `backend/src/modules/administracion/domain/asignacion.ts`
- [X] T092 [US3] Ampliar `PostgresUsuarioRepository`: listado con filtros y paginación, historial de asignaciones, `asignacionVigenteEn(usuarioId, fecha)` (SC-008), cierre e inserción de una asignación, bloqueo `FOR UPDATE` de los administradores vigentes y actualización condicionada por `usuario.version`, en `backend/src/modules/administracion/infrastructure/postgres-usuario.repository.ts`
- [X] T093 [P] [US3] Implementar `CrearUsuarioUseCase` y su comando, en `backend/src/modules/administracion/application/crear-usuario.use-case.ts` y `crear-usuario.command.ts`
- [X] T094 [P] [US3] Implementar `EditarUsuarioUseCase` y su comando, en `backend/src/modules/administracion/application/editar-usuario.use-case.ts` y `editar-usuario.command.ts`
- [X] T095 [P] [US3] Implementar `CambiarAsignacionUseCase` y su comando, en `backend/src/modules/administracion/application/cambiar-asignacion.use-case.ts` y `cambiar-asignacion.command.ts`
- [X] T096 [P] [US3] Implementar `CambiarEstadoUsuarioUseCase` (cierra las sesiones al desactivar) y su comando, en `backend/src/modules/administracion/application/cambiar-estado-usuario.use-case.ts` y `cambiar-estado-usuario.command.ts`
- [X] T097 [P] [US3] Implementar `ReasignarContrasenaUseCase` (política de contraseña de T053, cierre de sesiones y evento `CONTRASENA_REASIGNADA`) y su comando, en `backend/src/modules/administracion/application/reasignar-contrasena.use-case.ts` y `reasignar-contrasena.command.ts`
- [X] T098 [US3] Implementar las rutas de `/usuarios` con zod, `requerirRol('ADMINISTRADOR_SISTEMA')` (inyectado), `ETag` e `If-Match` (la protección CSRF es global, T043); `GET /usuarios` registra `USUARIOS_CONSULTADOS` (filtros y página) y `GET /usuarios/{id}` y `GET /usuarios/{id}/asignaciones` registran `USUARIO_CONSULTADO` (id consultado), en la misma unidad de trabajo que la consulta y sin los datos devueltos (FR-035), en `backend/src/modules/administracion/presentation/usuarios.schema.ts`, `usuarios.controller.ts` y `usuarios.routes.ts`
- [X] T099 [US3] Conectar los casos de uso de usuarios en `backend/src/modules/administracion/administracion.module.ts`
- [X] T100 [P] [US3] Crear las páginas de usuarios (lista, formulario de creación y edición, cambio de asignación, activar o desactivar, reasignar contraseña, historial de asignaciones), en `frontend/src/paginas/usuarios/Lista.tsx`, `Formulario.tsx` y `Asignaciones.tsx`
- [X] T101 [P] [US3] Crear los componentes comunes `Tabla`, `MensajeError` (problem+json, 412) y `ConfirmarAccion`, en `frontend/src/componentes/Tabla.tsx`, `MensajeError.tsx` y `ConfirmarAccion.tsx`

**Punto de control 5**: T085 a T090 pasan; quickstart, escenarios 5, 6, 8, 12 y 13, se cumplen;
SC-003 y la parte de usuarios de SC-008 quedan demostrados por T087.

---

## Fase 6: Historia de usuario 4 — Gestión de áreas de la institución (Prioridad: P2)

**Objetivo**: registrar, editar, activar y desactivar áreas sin cambiar código; no desactivar un
área en uso (FR-017 a FR-020, AC07).

**Prueba independiente**: registrar un área, asignarla a un usuario, intentar desactivarla (409
con la cantidad de usuarios), reasignar al usuario y desactivarla; comprobar que ya no se ofrece y
que sigue en el historial (quickstart, escenarios 4 y 9).

### Pruebas de la historia 4 (escribir primero; deben fallar)

- [X] T102 [P] [US4] Prueba unitaria de las reglas de área: longitud y recorte de `area.nombre` (`data-model.md`); un área desactivada no se asigna; un área en uso no se desactiva y se informa cuántos usuarios activos y cuántos tipos de trámite activos la usan, sin nombres (FR-020), en `backend/tests/unit/administracion/area.test.ts`
- [X] T103 [P] [US4] Prueba de integración de áreas: 409 ante "mesa de partes " si existe "Mesa de Partes" (`area.nombre_normalizado`); 409 `ProblemaAreaEnUso` con `detalle.usuariosActivos` y `detalle.tiposTramiteActivos` (cantidades) y **sin** nombres de usuario ni de tipos en la respuesta (FR-020, minimización de datos); `GET /usuarios?areaId=` y `GET /tipos-tramite?areaDestinoId=` devuelven exactamente esos registros; el `FOR UPDATE` evita una carrera entre desactivar el área y asignarla; 412 por `area.version`; eventos `AREA_*` con los valores anteriores y nuevos, en `backend/tests/integration/administracion/areas.test.ts`
- [X] T104 [P] [US4] Prueba de contrato de `/areas`, `/areas/{id}` y `/areas/{id}/estado`, en `backend/tests/contract/areas.contract.test.ts`
- [X] T105 [P] [US4] Pruebas de los componentes de áreas (lista, formulario y aviso de área en uso con las cantidades recibidas y enlaces al listado de usuarios filtrado por el área y al de tipos de trámite filtrado por área destino), en `frontend/tests/areas.test.tsx`
- [X] T136 [P] [US4] Prueba end-to-end de la gestión de áreas: crear un área; intentar otra con el mismo nombre en minúsculas y con espacios (rechazo); asignarla a un usuario; intentar desactivarla y ver el aviso con la cantidad de usuarios que la usan (sin nombres), y seguir el enlace al listado filtrado para ver quién es; reasignar al usuario y desactivarla; comprobar que ya no se ofrece en el formulario de usuarios (H4-E1 a H4-E4), en `e2e/gestion-areas.spec.ts`

### Implementación de la historia 4

- [X] T106 [US4] Completar la entidad `Area` (crear, renombrar, activar, desactivar con la comprobación de uso) en `backend/src/modules/administracion/domain/area.ts`
- [X] T107 [US4] Ampliar `PostgresAreaRepository`: listar por `area.estado`, bloquear con `FOR UPDATE`, **contar** los usuarios con asignación vigente y los tipos activos cuya condición vigente apunta al área (sin devolver sus nombres, FR-020), y actualizar condicionado por `area.version`, en `backend/src/modules/administracion/infrastructure/postgres-area.repository.ts`
- [X] T108 [P] [US4] Implementar `CrearAreaUseCase` y `EditarAreaUseCase` en `backend/src/modules/administracion/application/crear-area.use-case.ts` y `editar-area.use-case.ts`
- [X] T109 [P] [US4] Implementar `CambiarEstadoAreaUseCase` en `backend/src/modules/administracion/application/cambiar-estado-area.use-case.ts`
- [X] T110 [US4] Implementar las rutas de `/areas` (listar: cualquier usuario autenticado; modificar: solo el administrador, con el `requerirRol` inyectado), con `ETag` e `If-Match` en la edición y el cambio de estado (la protección CSRF es global, T043), y conectarlas en el módulo, en `backend/src/modules/administracion/presentation/areas.schema.ts`, `areas.controller.ts`, `areas.routes.ts` y `backend/src/modules/administracion/administracion.module.ts`
- [X] T111 [US4] Exponer `administracion.areas.existeActiva()` y `obtener()` (contracts/api-publica-modulos.md) en `backend/src/modules/administracion/index.ts`
- [X] T112 [P] [US4] Crear las páginas de áreas en `frontend/src/paginas/areas/Lista.tsx` y `frontend/src/paginas/areas/Formulario.tsx`

**Punto de control 6**: T102 a T105 y T136 pasan; quickstart, escenarios 4 y 9, se cumplen;
agregar un área no requiere cambiar código (SC-005, parte 1).

---

## Fase 7: Historia de usuario 5 — Catálogo de tipos de trámite (Prioridad: P3)

**Objetivo**: registrar y mantener tipos de trámite con versiones de sus condiciones, la lista de
ofrecibles y la caché de Redis (FR-021 a FR-025, SC-005, SC-008).

**Prueba independiente**: registrar un tipo sin requisitos y gratuito, cambiar su costo,
consultar las condiciones vigentes en una fecha anterior, desactivarlo y comprobar la lista de
ofrecibles (quickstart, escenarios 10 y 11).

### Pruebas de la historia 5 (escribir primero; deben fallar)

- [X] T113 [P] [US5] Prueba unitaria de las reglas del catálogo: `condicion_tipo_tramite.requisitos` con cero o más elementos; `condicion_tipo_tramite.costo` ≥ 0 con dos decimales (0 = gratuito); `condicion_tipo_tramite.plazo_dias_habiles` > 0; `condicion_tipo_tramite.area_destino_id` activa; una nueva versión cierra la vigente e incrementa `condicion_tipo_tramite.numero_version`; renombrar no crea versión; es ofrecible solo si el tipo está activo y su área destino también (FR-025) (todo según `data-model.md`), en `backend/tests/unit/administracion/tipo-tramite.test.ts`
- [X] T114 [P] [US5] Prueba de integración del catálogo: la exclusión impide versiones superpuestas; `condicionesVigentesEn(tipo, fechaPasada)` devuelve la versión de esa fecha (SC-008, H5-E3); 409 al activar un tipo cuya área destino está desactivada; 409 por `tipo_tramite.nombre_normalizado` duplicado; 412 por `tipo_tramite.version`; eventos `TIPO_TRAMITE_*` y `CONDICIONES_TIPO_TRAMITE_CAMBIADAS` con los valores anteriores y nuevos, en `backend/tests/integration/administracion/catalogo.test.ts`
- [X] T115 [P] [US5] Prueba de integración de la caché: los ofrecibles y las áreas activas se leen de Redis; las claves se borran solo después de confirmar el cambio; si Redis no responde, se consulta PostgreSQL sin error, en `backend/tests/integration/administracion/cache-catalogo.test.ts`
- [X] T116 [P] [US5] Prueba de contrato de `/tipos-tramite`, `/tipos-tramite/ofrecibles`, `/tipos-tramite/{id}`, `/tipos-tramite/{id}/condiciones` y `/tipos-tramite/{id}/estado`, en `backend/tests/contract/tipos-tramite.contract.test.ts`
- [X] T117 [P] [US5] Pruebas de los componentes del catálogo (formulario con requisitos opcionales y costo "gratuito"; lista de versiones con su vigencia), en `frontend/tests/tipos-tramite.test.tsx`
- [X] T137 [P] [US5] Prueba end-to-end del catálogo: registrar un tipo gratuito y sin requisitos; intentar guardar otro con costo negativo o plazo 0 (se indica qué falta); cambiar su costo y ver las dos versiones con su vigencia; desactivarlo y comprobar con `GET /api/v1/tipos-tramite/ofrecibles` (contexto `request` de Playwright) que ya no aparece; reactivarlo y que vuelve (H5-E1 a H5-E4), en `e2e/tipos-tramite.spec.ts`

### Implementación de la historia 5

- [X] T118 [P] [US5] Crear las entidades `TipoTramite` (`data-model.md › tipo_tramite.nombre`, `tipo_tramite.estado`, `tipo_tramite.version`) y `CondicionesTipoTramite` (`data-model.md › condicion_tipo_tramite.tipo_tramite_id`, `condicion_tipo_tramite.registrada_por`, `condicion_tipo_tramite.requisitos`, `condicion_tipo_tramite.costo`, `condicion_tipo_tramite.plazo_dias_habiles`, `condicion_tipo_tramite.area_destino_id`, `condicion_tipo_tramite.numero_version`, `condicion_tipo_tramite.vigente_desde`, `condicion_tipo_tramite.vigente_hasta`), y el puerto `RepositorioTiposTramite`, en `backend/src/modules/administracion/domain/tipo-tramite.ts`, `condiciones-tipo-tramite.ts` y `tipo-tramite.repository.ts`
- [X] T119 [US5] Implementar `PostgresTipoTramiteRepository`: crear el tipo con la versión 1, cerrar la versión vigente e insertar la nueva, condiciones vigentes en una fecha, ofrecibles, listado filtrable por estado y por área destino de la condición vigente (`areaDestinoId`, FR-020), y actualizar condicionado por `tipo_tramite.version`, en `backend/src/modules/administracion/infrastructure/postgres-tipo-tramite.repository.ts`
- [X] T120 [US5] Implementar el Decorator `CachedCatalogoRepository` con Redis (TTL de 5 min para ofrecibles y áreas activas, borrado de claves con `despuesDeConfirmar`, respaldo en PostgreSQL si Redis falla) según ADR-006, en `backend/src/modules/administracion/infrastructure/cached-catalogo.repository.ts`
- [X] T121 [P] [US5] Implementar `CrearTipoTramiteUseCase` y `EditarTipoTramiteUseCase` (solo el nombre) en `backend/src/modules/administracion/application/crear-tipo-tramite.use-case.ts` y `editar-tipo-tramite.use-case.ts`
- [X] T122 [P] [US5] Implementar `CambiarCondicionesUseCase` en `backend/src/modules/administracion/application/cambiar-condiciones.use-case.ts`
- [X] T123 [P] [US5] Implementar `CambiarEstadoTipoTramiteUseCase` y `ConsultarCatalogoUseCase` (lista con filtros `estado` y `areaDestinoId`, detalle, versiones, `vigenteEn`, ofrecibles), en `backend/src/modules/administracion/application/cambiar-estado-tipo-tramite.use-case.ts` y `consultar-catalogo.use-case.ts`
- [X] T124 [US5] Implementar las rutas de `/tipos-tramite` (ofrecibles: cualquier usuario autenticado; el resto: solo el administrador, con el `requerirRol` inyectado), con `ETag` e `If-Match` en la edición, el cambio de condiciones y el cambio de estado (la protección CSRF es global, T043), y conectarlas, con el Decorator, en el módulo, en `backend/src/modules/administracion/presentation/tipos-tramite.schema.ts`, `tipos-tramite.controller.ts`, `tipos-tramite.routes.ts` y `backend/src/modules/administracion/administracion.module.ts`
- [X] T125 [US5] Exponer `administracion.catalogo.tiposOfrecibles()` y `condicionesVigentesEn()` (contracts/api-publica-modulos.md) en `backend/src/modules/administracion/index.ts`
- [X] T126 [P] [US5] Crear las páginas del catálogo en `frontend/src/paginas/tipos-tramite/Lista.tsx`, `Formulario.tsx` y `Versiones.tsx`

**Punto de control 7**: T113 a T117 y T137 pasan; quickstart, escenarios 10 y 11, se cumplen;
agregar un tipo de trámite no requiere cambiar código (SC-005, parte 2); la parte del catálogo
de SC-008 queda demostrada por T114.

---

## Fase 8: Pulido y aspectos transversales

**Propósito**: rendimiento, seguridad, documentación operativa y validación final.

- [X] T127 [P] Crear el comando `sembrar-perf`, que se ejecuta **dentro del contenedor** con `docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json`: usa los repositorios de Administración, la política de contraseña (T053) y el hash Argon2id; crea 30 usuarios de prueba con el rol `OPERADOR_MESA_PARTES` y 5 con el rol `ADMINISTRADOR_SISTEMA`, con contraseñas aleatorias distintas y sin cambio pendiente, en el área inicial; registra `USUARIO_CREADO` con el actor `SISTEMA`; escribe las credenciales en JSON por la salida estándar; y se niega a correr si `PERF_SIEMBRA` no vale `1`, en `backend/scripts/sembrar-usuarios-perf.ts`; y el entorno de la prueba con `RATE_LIMIT_SESION=100000` (k6 sale de una sola IP) y `PERF_SIEMBRA=1`, en `perf/.env.k6`
- [X] T128 Escribir la prueba k6 del inicio de sesión: 30 usuarios virtuales durante 5 min con las credenciales de `perf/credenciales.json` (iniciar, `GET /sesion`, cerrar), enviando en cada petición las cabeceras `X-Requested-With: mesa-partes` y `Origin` (la protección CSRF es global, T043), umbrales `http_req_duration{p(95)} < 2000` y 0 % de errores (SC-007), en `perf/inicio-sesion.k6.js`
- [X] T138 Escribir la prueba k6 de administración: 5 usuarios virtuales, uno por administrador de prueba de `perf/credenciales.json`, durante 5 min; cada uno inicia sesión una vez y repite crear usuario, editar usuario (con `If-Match`), crear área y editar área, con nombres únicos por usuario virtual e iteración y las cabeceras `X-Requested-With` y `Origin`; umbrales `http_req_duration{p(95)} <= 2000` y 0 % de errores (SC-007), en `perf/administracion.k6.js`
- [X] T129 Levantar el sistema con `perf/.env.k6`, sembrar los usuarios (T127), ejecutar los dos scripts de k6 (T128 y T138) y registrar los resultados (p95, errores, memoria del backend); si p95 supera 2 s, abrir una revisión de los parámetros de Argon2 o del bloqueo del historial (plan, riesgos), en `specs/001-base-administracion/resultados-rendimiento.md`
- [X] T130 [P] Revisión de seguridad: helmet y CSP activos; `proteccionCsrf` registrada de forma global; `trust proxy` = 1 y `X-Forwarded-For` reemplazado por Caddy; ningún `console.log` con datos personales; `gitleaks` sin hallazgos; contraseñas de prueba ausentes de la base de datos y de los registros (SC-004), y anotar el resultado en `specs/001-base-administracion/checklists/seguridad.md`
- [X] T131 [P] Documentar la instalación (incluido el script de roles de `postgres/initdb/`), el administrador inicial, las variables configurables (con los valores pendientes de validación por el instituto, y `HISTORIAL_ANCLA_RUTA`), el respaldo de `pg-datos` y `archivos` (que incluye el ancla del historial, que debe respaldarse junto con la base de datos) y la actualización, para el personal de TI (Principio VI), en `README.md`
- [X] T132 Comprobar que `docs/` sigue alineado con lo construido (ADR-010, ADR-011, Unit of Work en patrones, worker en C4 nivel 2) y corregir cualquier diferencia indicándola en `specs/001-base-administracion/plan.md`
- [X] T133 Ejecutar la validación completa de `specs/001-base-administracion/quickstart.md` (los 15 escenarios, todas las suites y las cinco pruebas end-to-end) con la CI en verde — validación local completa en `specs/001-base-administracion/validacion.md`; la ejecución en GitHub Actions ocurre al hacer push

**Punto de control 8 (final)**: todas las suites y la CI en verde; quickstart validado; los dos
scripts de k6 cumplen SC-007; puertas de la constitución 1 a 5 satisfechas.

---

## Dependencias y orden de ejecución

### Dependencias entre fases

- **Preparación (Fase 1)**: no depende de nada. T134 (roles de la base) es necesario para que
  las migraciones de la Fase 2 corran.
- **Fundamentos (Fase 2)**: dependen de la Fase 1 y **bloquean todas las historias**. Incluyen
  la política de contraseñas (T045, T053, T056, T057), que usan T044, US1 y US3, y el ancla
  (T077), que usa T033.
- **US1 (Fase 3)**: depende de la Fase 2. Construye la autenticación (T063, T065) y la página de
  inicio de sesión (T068), que necesitan todas las rutas protegidas y todas las pruebas end-to-end
  de las demás historias.
- **US2 (Fase 4)**: el dominio, los casos de uso y la infraestructura (T069, T075 a T080)
  dependen solo de la Fase 2. Las rutas, las pruebas de contrato y de integración por HTTP y la
  prueba end-to-end (T070, T071, T073, T081 a T084, T135) dependen además de US1 (T063, T065,
  T068). T083 modifica archivos de US1.
- **US3 (Fase 5)**: depende de la Fase 2 y de US1 (autenticación; sesión abierta para T087 y
  T090).
- **US4 (Fase 6)**: el dominio y los casos de uso dependen de la Fase 2; las rutas y sus pruebas,
  de US1. La comprobación de tipos de trámite en uso (FR-020) usa la tabla de la Fase 2 y se
  prueba con datos sembrados aunque US5 no esté terminada. La prueba end-to-end T136 necesita las
  páginas de usuarios de US3 (T100) para asignar el área.
- **US5 (Fase 7)**: el dominio y los casos de uso dependen de la Fase 2; las rutas y sus pruebas,
  de US1. Usa áreas activas (el área inicial de la Fase 2 o las creadas en US4).
- **Pulido (Fase 8)**: depende de todas las historias.

### Orden recomendado

Fase 1 → Fase 2 → **US1 (MVP)** → US2 → US3 → US4 → US5 → Fase 8.

### Dentro de cada historia

- Las pruebas se escriben primero y **deben fallar** antes de implementar.
- Dominio → infraestructura → casos de uso → presentación → composición → frontend.
- Cada fase cierra con su punto de control antes de pasar a la siguiente.

### Oportunidades de paralelismo

- Fase 1: T003 a T011, T013 a T016 y T134 en paralelo, después de T001 y T002.
- Fase 2: las pruebas T017 a T021 y T045 en paralelo; luego T023, T024, T031, T036 a T040, T042,
  T053 y T056 en paralelo (archivos distintos); T077 después de T031 y T057 después de T053.
- Mientras se hace US1, pueden avanzar en paralelo el dominio y los casos de uso de US2, US4 y
  US5 (sin rutas). Terminada US1, US2, US3, US4 y US5 pueden avanzar en paralelo si hay más de
  una persona (respetando lo anotado sobre T083 y T136).
- Cada historia: todas sus pruebas marcadas [P] en paralelo; las entidades del dominio y los
  casos de uso marcados [P] en paralelo.

---

## Ejemplo de paralelismo: historia 1

```bash
# Pruebas de la US1 a la vez (deben fallar):
Tarea: "T046 Prueba unitaria de la política de bloqueo en backend/tests/unit/administracion/politica-bloqueo.test.ts"
Tarea: "T047 Prueba unitaria de IniciarSesionUseCase en backend/tests/unit/administracion/iniciar-sesion.use-case.test.ts"
Tarea: "T049 Prueba de contrato de /sesion en backend/tests/contract/sesion.contract.test.ts"
Tarea: "T052 Prueba end-to-end del inicio de sesión en e2e/inicio-sesion.spec.ts"

# Dominio de la US1 a la vez:
Tarea: "T054 Política de bloqueo en backend/src/modules/administracion/domain/politica-bloqueo.ts"
Tarea: "T055 Entidad Sesion en backend/src/modules/administracion/domain/sesion.ts"
```

## Ejemplo de paralelismo: historia 3

```bash
Tarea: "T093 CrearUsuarioUseCase"
Tarea: "T094 EditarUsuarioUseCase"
Tarea: "T095 CambiarAsignacionUseCase"
Tarea: "T096 CambiarEstadoUsuarioUseCase"
Tarea: "T097 ReasignarContrasenaUseCase"
```

---

## Estrategia de implementación

### Primero el MVP (solo la historia 1)

1. Fase 1: preparación → punto de control 1.
2. Fase 2: fundamentos → punto de control 2 (el sistema arranca con el administrador inicial, el
   historial encadenado y el ancla).
3. Fase 3: US1 → **punto de control 3: detenerse y validar** el acceso del personal de forma
   independiente.
4. Hacer una demostración si está listo.

### Entrega incremental

1. Preparación + fundamentos → base lista.
2. \+ US1 → acceso seguro (MVP).
3. \+ US2 → integridad verificable del historial.
4. \+ US3 → gestión del personal.
5. \+ US4 → áreas configurables.
6. \+ US5 → catálogo oficial de trámites. Con esto, el sistema queda listo para la spec de
   Recepción.
7. Pulido → rendimiento, seguridad y documentación operativa.

---

## Notas

- [P] = archivos distintos y sin dependencias pendientes.
- [USn] = trazabilidad con la historia de la spec.
- Hacer un commit por tarea o por grupo lógico. Integrar a `main` solo con la CI en verde
  (constitución, puertas 1 a 5).
- Ninguna tarea agrega reglas de negocio no especificadas. Los valores pendientes de validación
  (30 min, 12 h, 5 intentos y 15 min, 15 caracteres) quedan en variables de entorno, igual que
  el límite técnico `RATE_LIMIT_SESION`.
