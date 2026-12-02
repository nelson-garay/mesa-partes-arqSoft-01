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
- Rutas del backend relativas a `backend/`; del frontend, a `frontend/`.
- **Citas al modelo**: `data-model.md › entidad.campo` remite a la definición canónica del campo
  (tipo, longitud, enumeración, restricciones). La tarea no repite esas reglas.

---

## Fase 1: Preparación (infraestructura compartida)

**Propósito**: esqueleto del repositorio, herramientas y contenedores (plan, "Estructura del
proyecto" y "Docker Compose y CI").

- [ ] T001 Crear la estructura de carpetas del plan (`backend/`, `frontend/`, `e2e/`, `perf/`, `.github/workflows/`) y el `.gitignore` de la raíz que excluya `.env`, `node_modules/`, `dist/`, `coverage/` y los informes de Playwright, en `.gitignore`
- [ ] T002 Inicializar el backend con TypeScript 5 y `"engines": { "node": ">=26" }`; dependencias: express@5, pg, node-pg-migrate, pg-boss, argon2, zod, canonicalize, helmet, express-rate-limit, pino, pino-http, redis; dependencias de desarrollo: jest, ts-jest, supertest, jest-openapi, @testcontainers/postgresql, @testcontainers/redis, eslint, typescript-eslint, prettier, dependency-cruiser; scripts `dev`, `build`, `start`, `migrar`, `crear-admin-inicial`, `typecheck`, `lint`, `depcruise`, `test:unit`, `test:integration`, `test:contract`, en `backend/package.json`
- [ ] T003 [P] Configurar TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `module` NodeNext) en `backend/tsconfig.json`
- [ ] T004 [P] Configurar ESLint (typescript-eslint) y Prettier en `backend/eslint.config.js` y `.prettierrc`
- [ ] T005 [P] Configurar Jest con tres proyectos (`unit`, `integration`, `contract`) y ts-jest en `backend/jest.config.ts`
- [ ] T006 [P] Escribir las seis reglas de dependencia del plan (`dominio-puro`, `aplicacion-solo-dominio`, `presentacion-sin-infraestructura`, `modulos-por-index`, `shared-no-conoce-modulos`, `sin-ciclos`) en `backend/.dependency-cruiser.cjs`
- [ ] T007 [P] Inicializar el frontend con React 19, Vite, TypeScript y React Router; `"engines": { "node": ">=26" }`, en `frontend/package.json`, `frontend/vite.config.ts` y `frontend/tsconfig.json`
- [ ] T008 [P] Configurar ESLint, Jest y Testing Library (jsdom) en el frontend, en `frontend/eslint.config.js` y `frontend/jest.config.ts`
- [ ] T009 [P] Crear la imagen multietapa del backend basada en `node:26`, con `TZ=America/Lima` y un arranque que ejecute las migraciones (rol `migrador`) antes de iniciar la API, en `backend/Dockerfile`
- [ ] T010 [P] Crear la imagen del frontend (compilación con Vite → archivos estáticos) en `frontend/Dockerfile`
- [ ] T011 [P] Configurar Caddy: HTTPS, `/` → archivos del frontend, `/api` → `backend:3000` en la red interna, en `Caddyfile`
- [ ] T012 Definir los 5 servicios (postgres 18, redis 8, backend, frontend, caddy): red interna, solo Caddy publica los puertos 80 y 443, `restart: unless-stopped`, `healthcheck`, volúmenes `pg-datos`, `redis-datos`, `archivos` y `caddy-datos`, y `TZ=America/Lima`, en `docker-compose.yml`
- [ ] T013 [P] Listar todas las variables del plan **sin valores secretos** (`POSTGRES_PASSWORD=`, `DB_APP_PASSWORD=`, `DB_MIGRADOR_PASSWORD=`, `SESION_INACTIVIDAD_MINUTOS=30`, `SESION_DURACION_MAXIMA_HORAS=12`, `BLOQUEO_INTENTOS=5`, `BLOQUEO_MINUTOS=15`, `CONTRASENA_MINIMO=15`, `ARGON2_MEMORIA_KIB=19456`, `ARGON2_ITERACIONES=2`, `HISTORIAL_VERIFICACION_CRON=0 2 * * *`, `DOMINIO=`, `ORIGEN_PERMITIDO=`) en `.env.example`
- [ ] T014 [P] Crear el pipeline de la CI con Node 26: `npm ci` (backend y frontend), `typecheck`, `lint`, `depcruise`, pruebas unitarias, de integración y de contrato, construcción de imágenes, `docker compose up` + Playwright, y `gitleaks`; job manual `workflow_dispatch` para k6, en `.github/workflows/ci.yml`
- [ ] T015 [P] Configurar Playwright para que apunte a `https://localhost` (certificado local de Caddy), en `e2e/package.json` y `e2e/playwright.config.ts`
- [ ] T016 [P] Copiar el contrato `specs/001-base-administracion/contracts/openapi.yaml` a `backend/openapi/openapi.yaml`

**Punto de control 1**: `npm run typecheck`, `npm run lint` y `npm run depcruise` terminan sin
errores en backend y frontend; `docker compose config` es válido; la CI corre (aunque todavía no
haya pruebas).

---

## Fase 2: Fundamentos (prerrequisitos bloqueantes)

**Propósito**: configuración, unidad de trabajo (ADR-011), migraciones, registro de eventos del
Historial con la cadena de huellas, middlewares comunes, entidades base de Administración y el
administrador inicial. Todas las historias dependen de esta fase.

**⚠️ CRÍTICO**: ninguna historia puede empezar hasta terminar esta fase.

### Pruebas de los fundamentos (escribir primero; deben fallar)

- [ ] T017 [P] Prueba de integración de la unidad de trabajo: confirma y revierte; reutiliza la transacción abierta en llamadas anidadas; `despuesDeConfirmar` se ejecuta solo después de un commit exitoso y nunca tras una reversión, en `backend/tests/integration/shared/unidad-de-trabajo.test.ts`
- [ ] T018 [P] Prueba unitaria de la huella: JSON canónico RFC 8785 estable ante el orden de las claves; el primer evento usa 32 bytes en cero como `hash_anterior`; `hash = SHA-256(hash_anterior ‖ JCS(evento))` (`data-model.md › evento.hash`, `evento.hash_anterior`), en `backend/tests/unit/historial/huella.test.ts`
- [ ] T019 [P] Prueba de integración de `registrarEvento`: 20 escrituras simultáneas producen `evento.secuencia` sin huecos y una cadena válida; si falla el evento se revierte también la operación del llamador (FR-027); `UPDATE`, `DELETE` y `TRUNCATE` sobre `historial.evento` fallan con el rol `app_mesa_partes` (FR-028); el `detalle` nunca contiene claves `contrasena*` (`data-model.md › evento.detalle`), en `backend/tests/integration/historial/registrar-evento.test.ts`
- [ ] T020 [P] Prueba de integración de las migraciones: unicidad normalizada de `area.nombre_normalizado`, `usuario.nombre_usuario_normalizado` y `tipo_tramite.nombre_normalizado`; exclusión temporal de `asignacion` y `condicion_tipo_tramite`; los `CHECK` de `condicion_tipo_tramite.costo` y `plazo_dias_habiles` (todo según `data-model.md`), en `backend/tests/integration/migraciones.test.ts`
- [ ] T021 [P] Pruebas unitarias de los middlewares comunes: `validar` responde 400 problem+json con `errores[]` en español; `manejadorErrores` traduce `ReglaNegocioError` a 409, `NoEncontradoError` a 404, `ConflictoVersionError` a 412, falta de If-Match a 428 y `ContrasenaRechazadaError` a 422; `proteccionCsrf` responde 403 sin `X-Requested-With` o con un `Origin` ajeno; `requerirRol` responde 403 y llama al registro de `ACCESO_DENEGADO`, en `backend/tests/unit/shared/http.test.ts`

### Implementación de los fundamentos

- [ ] T022 Leer y validar con zod todas las variables de `.env.example`, con sus valores por defecto, en `backend/src/shared/config.ts`
- [ ] T023 [P] Crear los errores del dominio (`ReglaNegocioError`, `NoEncontradoError`, `ConflictoVersionError`, `ContrasenaRechazadaError` con `motivos[]`) en `backend/src/shared/errores.ts`
- [ ] T024 [P] Crear el puerto `Reloj` y su implementación con la hora del sistema, en `backend/src/shared/reloj.ts`
- [ ] T025 Crear el pool de `pg` y `clienteActual()` (cliente de la transacción vigente o, si no hay, el pool) en `backend/src/shared/db/pool.ts`
- [ ] T026 Implementar `UnidadDeTrabajo` con `AsyncLocalStorage` (`ejecutar`, `despuesDeConfirmar`) según ADR-011 y research D8, en `backend/src/shared/db/unidad-de-trabajo.ts`
- [ ] T027 Crear la migración inicial: extensiones `btree_gist` y `unaccent`, esquemas `administracion` e `historial`, roles `migrador` y `app_mesa_partes` con permisos mínimos, en `backend/migrations/001_esquemas-y-roles.sql`
- [ ] T028 Crear las tablas de Administración `area`, `usuario`, `asignacion` y `sesion` con todos sus campos, restricciones e índices según `data-model.md › area.*`, `usuario.*`, `asignacion.*` (incluida la exclusión `EXCLUDE USING gist`) y `sesion.*` (con `sesion.token_hash` UNIQUE), en `backend/migrations/002_administracion.sql`
- [ ] T029 Crear las tablas del catálogo según `data-model.md › tipo_tramite.*` y `condicion_tipo_tramite.*` (incluidos los CHECK de `costo` y `plazo_dias_habiles`, el UNIQUE de `numero_version` por tipo y la exclusión de vigencias), en `backend/migrations/003_catalogo.sql`
- [ ] T030 Crear las tablas del Historial según `data-model.md › evento.*`, `verificacion_integridad.*` y `alerta_integridad.*`; el disparador `BEFORE UPDATE OR DELETE` que lanza un error sobre `historial.evento`; y los permisos `INSERT` y `SELECT` para `app_mesa_partes` (sin `UPDATE`, `DELETE` ni `TRUNCATE`), en `backend/migrations/004_historial.sql`
- [ ] T031 [P] Crear la entidad `Evento` con su catálogo de acciones (`data-model.md › evento.accion`, `evento.actor_tipo`, `evento.entidad_tipo`), el cálculo de la cadena y el puerto `RepositorioEventos`, en `backend/src/modules/historial/domain/evento.ts`, `backend/src/modules/historial/domain/huella.ts` y `backend/src/modules/historial/domain/evento.repository.ts`
- [ ] T032 Implementar `PostgresEventoRepository`: `pg_advisory_xact_lock`, leer el último par (`evento.secuencia`, `evento.hash`) e insertar el siguiente con `clienteActual()`, en `backend/src/modules/historial/infrastructure/postgres-evento.repository.ts`
- [ ] T033 Implementar `RegistrarEventoUseCase`, que rechaza un `detalle` con claves de contraseña o hash, en `backend/src/modules/historial/application/registrar-evento.use-case.ts`
- [ ] T034 Crear la raíz de composición del Historial y su API pública con `historial.registrarEvento` (contracts/api-publica-modulos.md), en `backend/src/modules/historial/historial.module.ts` y `backend/src/modules/historial/index.ts`
- [ ] T035 Crear la aplicación Express (helmet, `pino-http` con `redact` de `*.contrasena*`, JSON, `GET /api/v1/salud` para el `healthcheck`) y los puertos `VerificadorSesion` y `UsuarioEnSesion`, en `backend/src/shared/http/app.ts` y `backend/src/shared/http/sesion.ts`
- [ ] T036 [P] Implementar los middlewares `validar(esquema)` y `manejadorErrores` (problem+json, RFC 9457), en `backend/src/shared/http/validacion.middleware.ts` y `backend/src/shared/http/errores.middleware.ts`
- [ ] T037 [P] Implementar `proteccionCsrf` (`X-Requested-With: mesa-partes` y `Origin` igual a `ORIGEN_PERMITIDO`) en `backend/src/shared/http/csrf.middleware.ts`
- [ ] T038 [P] Implementar `requerirRol(...roles)`, que recibe por inyección una función para registrar `ACCESO_DENEGADO` (sin importar módulos), en `backend/src/shared/http/autorizacion.middleware.ts`
- [ ] T039 [P] Crear las entidades base de Administración: `Rol` (`data-model.md › asignacion.rol`), `Area` con `estado` y `version` (`data-model.md › area.nombre`, `area.estado`, `area.version`), `Usuario` con su normalización (`data-model.md › usuario.nombre_usuario`, `usuario.nombre_completo`, `usuario.estado`, `usuario.version`) y `Asignacion` (`data-model.md › asignacion.area_id`, `asignacion.vigente_desde`, `asignacion.vigente_hasta`), en `backend/src/modules/administracion/domain/rol.ts`, `area.ts`, `usuario.ts` y `asignacion.ts`
- [ ] T040 [P] Crear los puertos de Administración: `RepositorioUsuarios`, `RepositorioAreas`, `RegistroHistorial` y `HashContrasena`, en `backend/src/modules/administracion/domain/usuario.repository.ts`, `area.repository.ts`, `registro-historial.port.ts` y `hash-contrasena.port.ts`
- [ ] T041 Implementar `PostgresUsuarioRepository` (buscar por nombre normalizado, obtener con la asignación vigente, crear con su primera asignación, actualizar con bloqueo optimista por `usuario.version`) y `PostgresAreaRepository` (crear, obtener, listar activas), en `backend/src/modules/administracion/infrastructure/postgres-usuario.repository.ts` y `postgres-area.repository.ts`
- [ ] T042 [P] Implementar `HistorialAdapter` (puerto `RegistroHistorial` → `modules/historial/index.ts`) y `Argon2HashContrasena` (normalización NFKC, parámetros de `config`, `necesitaRecalculo`), en `backend/src/modules/administracion/infrastructure/historial.adapter.ts` y `argon2-hash-contrasena.ts`
- [ ] T043 Crear la raíz de composición y la API pública de Administración, y `main.ts` (configuración, pool, unidad de trabajo, Redis, pg-boss; junta los módulos y registra los middlewares comunes), en `backend/src/modules/administracion/administracion.module.ts`, `backend/src/modules/administracion/index.ts` y `backend/src/main.ts`
- [ ] T044 Crear el comando `crear-admin-inicial`: pide el usuario, el nombre completo, el nombre del área inicial y la contraseña (validada con la longitud mínima configurada); crea el área y el usuario `ADMINISTRADOR_SISTEMA` con `usuario.debe_cambiar_contrasena = true` (`data-model.md › usuario.debe_cambiar_contrasena`) y registra `AREA_CREADA` y `USUARIO_CREADO` con el actor `SISTEMA`; falla si ya existe un administrador, en `backend/scripts/crear-admin-inicial.ts`

**Punto de control 2**: T017 a T021 pasan; `docker compose up -d --build` deja los 5 servicios
en estado *healthy*; `npm run crear-admin-inicial` crea el administrador y los dos eventos
encadenados; dependency-cruiser no reporta violaciones; la CI está en verde.

---

## Fase 3: Historia de usuario 1 — Acceso del personal al sistema (Prioridad: P1) 🎯 MVP

**Objetivo**: iniciar y cerrar sesión con una cookie segura; bloqueo por intentos; cierre por
inactividad y por duración máxima; cambio obligatorio de la contraseña asignada; política de
contraseñas de NIST; registro de cada intento (FR-001 a FR-008, FR-032 a FR-034).

**Prueba independiente**: con el administrador inicial de la Fase 2, comprobar que puede
ingresar y debe cambiar su contraseña, que una contraseña errónea o un usuario desactivado no
ingresa, que cerrar sesión impide seguir operando y que cada intento queda en el historial
(quickstart, escenarios 1 a 3 y 7).

### Pruebas de la historia 1 (escribir primero; deben fallar)

- [ ] T045 [P] [US1] Prueba unitaria de la política de contraseña: rechaza 14 caracteres y acepta 15 (HU1-8); mínimo configurable; máximo de 128; acepta espacios y tildes; normaliza a NFKC antes de comparar; rechaza contraseñas de la lista común y términos del instituto con o sin tildes y mayúsculas (HU1-9); rechaza contraseñas iguales al usuario o que lo contienen; rechaza la contraseña asignada al elegir una nueva (FR-033), en `backend/tests/unit/administracion/politica-contrasena.test.ts`
- [ ] T046 [P] [US1] Prueba unitaria de la política de bloqueo: el quinto fallo seguido fija `usuario.bloqueado_hasta` en ahora + 15 min; durante el bloqueo no se verifica la contraseña; un inicio exitoso pone `usuario.intentos_fallidos` en 0; los valores son configurables (FR-007; `data-model.md › usuario.intentos_fallidos`, `usuario.bloqueado_hasta`), en `backend/tests/unit/administracion/politica-bloqueo.test.ts`
- [ ] T047 [P] [US1] Prueba unitaria de `IniciarSesionUseCase` con repositorios en memoria: el mismo error para usuario inexistente, desactivado, bloqueado o con contraseña incorrecta (FR-006); se calcula un hash de relleno si el usuario no existe; registra `INICIO_SESION_FALLIDO` con su motivo, `CUENTA_BLOQUEADA`, `CUENTA_DESBLOQUEADA` e `INICIO_SESION_EXITOSO` con el usuario intentado (FR-004); recalcula el hash si cambian los parámetros, en `backend/tests/unit/administracion/iniciar-sesion.use-case.test.ts`
- [ ] T048 [P] [US1] Pruebas unitarias de `VerificarSesionUseCase`, `CerrarSesionUseCase` y `CambiarContrasenaUseCase`: la sesión vence a los 30 min de inactividad (FR-003) y a las 12 h aunque haya actividad (FR-034), con su `sesion.motivo_cierre`; `sesion.ultima_actividad` se actualiza como máximo una vez por minuto; un usuario desactivado invalida la sesión; cambiar la contraseña vacía `usuario.hash_contrasena_asignada`, pone `usuario.debe_cambiar_contrasena` en false, cierra las demás sesiones y registra `CONTRASENA_CAMBIADA` sin la contraseña (FR-032), en `backend/tests/unit/administracion/sesion.use-cases.test.ts`
- [ ] T049 [P] [US1] Prueba de contrato de `POST`, `GET` y `DELETE /sesion` y `PUT /sesion/contrasena` contra `backend/openapi/openapi.yaml`, en `backend/tests/contract/sesion.contract.test.ts`
- [ ] T050 [P] [US1] Prueba de integración del flujo de sesión: la cookie `__Host-sesion` lleva HttpOnly, Secure, SameSite=Strict y Path=/; solo se guarda `sesion.token_hash`; 401 después de cerrar sesión; un usuario desactivado no puede ingresar (HU1-3); con el cambio pendiente, las demás rutas responden 403 `CAMBIO_CONTRASENA_REQUERIDO` (HU1-7); ninguna contraseña aparece en `administracion.usuario`, `historial.evento` ni en los registros de la aplicación (SC-004); 429 al superar el límite por IP, en `backend/tests/integration/administracion/sesion.test.ts`
- [ ] T051 [P] [US1] Prueba de los componentes `InicioSesion` (mensaje genérico ante un fallo) y `CambioContrasena` (muestra los motivos de rechazo y el mínimo), en `frontend/tests/sesion.test.tsx`
- [ ] T052 [P] [US1] Prueba end-to-end del inicio de sesión: exitoso, fallido con el mensaje genérico, bloqueo tras 5 intentos, cambio obligatorio de contraseña y cierre de sesión, en `e2e/inicio-sesion.spec.ts`

### Implementación de la historia 1

- [ ] T053 [P] [US1] Implementar la política de contraseña y el puerto `ListaBloqueadas` (research D1), en `backend/src/modules/administracion/domain/politica-contrasena.ts` y `backend/src/modules/administracion/domain/lista-bloqueadas.port.ts`
- [ ] T054 [P] [US1] Implementar la política de bloqueo sobre `usuario.intentos_fallidos` y `usuario.bloqueado_hasta` (`data-model.md`), en `backend/src/modules/administracion/domain/politica-bloqueo.ts`
- [ ] T055 [P] [US1] Crear la entidad `Sesion` (validez según `data-model.md › sesion.ultima_actividad`, `sesion.expira_absoluta`, `sesion.cerrada_en`, `sesion.motivo_cierre`) y el puerto `RepositorioSesiones`, en `backend/src/modules/administracion/domain/sesion.ts` y `backend/src/modules/administracion/domain/sesion.repository.ts`
- [ ] T056 [P] [US1] Crear la lista inicial de contraseñas comunes y de términos institucionales (nombre del IES, "hierro pozo", "ayacucho", "mesa de partes", etc.), en `backend/config/contrasenas-comunes.txt` y `backend/config/terminos-institucionales.txt`
- [ ] T057 [US1] Implementar `ArchivoListaBloqueadas`, que carga y normaliza los dos archivos al arrancar, en `backend/src/modules/administracion/infrastructure/archivo-lista-bloqueadas.ts`
- [ ] T058 [US1] Implementar `PostgresSesionRepository`: crear la sesión guardando el SHA-256 del token en `sesion.token_hash`; validar sesión, usuario y asignación vigente en una sola consulta; tocar `sesion.ultima_actividad`; cerrar una sesión o todas las de un usuario; en `backend/src/modules/administracion/infrastructure/postgres-sesion.repository.ts`
- [ ] T059 [US1] Implementar `IniciarSesionUseCase` (bloqueo, hash de relleno, eventos, token de 32 bytes) en `backend/src/modules/administracion/application/iniciar-sesion.use-case.ts`
- [ ] T060 [P] [US1] Implementar `CerrarSesionUseCase` (evento `SESION_CERRADA`) en `backend/src/modules/administracion/application/cerrar-sesion.use-case.ts`
- [ ] T061 [US1] Implementar `VerificarSesionUseCase` como `VerificadorSesion` (inactividad, duración máxima, estado del usuario y rol y área vigentes en cada petición) en `backend/src/modules/administracion/application/verificar-sesion.use-case.ts`
- [ ] T062 [US1] Implementar `CambiarContrasenaUseCase` (verifica la actual, aplica la política y cierra las demás sesiones) en `backend/src/modules/administracion/application/cambiar-contrasena.use-case.ts`
- [ ] T063 [US1] Implementar los middlewares `autenticacion` (cookie → `req.usuario`, 401) y `cambioContrasenaObligatorio` (FR-032), en `backend/src/shared/http/autenticacion.middleware.ts` y `backend/src/shared/http/cambio-contrasena.middleware.ts`
- [ ] T064 [US1] Implementar las rutas de `/sesion` con esquemas zod, controlador, cookie `__Host-sesion` y `express-rate-limit` (30 intentos por IP cada 15 min) en `POST /sesion`, en `backend/src/modules/administracion/presentation/sesion.schema.ts`, `sesion.controller.ts` y `sesion.routes.ts`
- [ ] T065 [US1] Conectar los casos de uso de la sesión en `administracion.module.ts`, exponer `administracion.verificadorSesion` en `index.ts` y registrar `autenticacion` y `cambioContrasenaObligatorio` en `backend/src/main.ts`
- [ ] T066 [P] [US1] Crear el cliente HTTP: `credentials: 'include'`, `X-Requested-With`, `If-Match` a partir del ETag y lectura de problem+json, en `frontend/src/api/cliente.ts`
- [ ] T067 [P] [US1] Crear el contexto de sesión, las guardas por rol y la redirección obligatoria al cambio de contraseña, en `frontend/src/sesion/ContextoSesion.tsx` y `frontend/src/sesion/Guardas.tsx`
- [ ] T068 [US1] Crear las páginas de inicio de sesión y de cambio de contraseña y sus rutas, en `frontend/src/paginas/InicioSesion.tsx`, `frontend/src/paginas/CambioContrasena.tsx` y `frontend/src/rutas.tsx`

**Punto de control 3 (MVP)**: T045 a T052 pasan; quickstart, escenarios 1 a 3 y 7, se cumplen a
mano; el historial muestra cada intento con su motivo y ninguna contraseña legible.

---

## Fase 4: Historia de usuario 2 — Historial inalterable de actuaciones (Prioridad: P1)

**Objetivo**: verificación de integridad diaria y a pedido, ancla externa, alertas a los
administradores hasta que una se marque como revisada (FR-028 a FR-030, SC-002). El registro de
eventos ya existe desde la Fase 2.

**Prueba independiente**: hacer operaciones, ejecutar una verificación a pedido (`CORRECTA`),
alterar un evento por fuera del sistema y comprobar que se detecta con la secuencia afectada y
que la alerta aparece al iniciar sesión hasta que se revisa (quickstart, escenarios 14 y 15).

### Pruebas de la historia 2 (escribir primero; deben fallar)

- [ ] T069 [P] [US2] Prueba unitaria de `VerificarIntegridadUseCase` con repositorios en memoria: detecta `HUELLA_INVALIDA`, `SECUENCIA_FALTANTE` y `NO_COINCIDE_CON_ANCLA` e informa `primera_secuencia_afectada`; recorre en lotes de 5 000; sin ancla responde `ERROR`, nunca `CORRECTA`; crea la alerta y registra `INTEGRIDAD_ALTERADA` o `INTEGRIDAD_VERIFICADA` (`data-model.md › verificacion_integridad.estado`, `verificacion_integridad.detalle`), en `backend/tests/unit/historial/verificar-integridad.use-case.test.ts`
- [ ] T070 [P] [US2] Prueba de integración de la verificación: con el disparador desactivado como superusuario, alterar un evento → `ALTERADA` con la secuencia afectada (HU2-4); borrar los últimos eventos → se detecta con el ancla; la verificación a pedido responde 202 y luego `CORRECTA`; 409 si ya hay una en curso; la tarea diaria queda programada con `HISTORIAL_VERIFICACION_CRON` en America/Lima, en `backend/tests/integration/historial/verificacion.test.ts`
- [ ] T071 [P] [US2] Prueba de integración de las alertas: la respuesta de `POST /sesion` y `GET /sesion` incluye `alertasIntegridad` solo para `ADMINISTRADOR_SISTEMA`; al revisarla, ya no aparece para ningún administrador y se registra `ALERTA_INTEGRIDAD_REVISADA` (HU2-6; `data-model.md › alerta_integridad.revisada_por`, `alerta_integridad.revisada_en`), en `backend/tests/integration/historial/alertas.test.ts`
- [ ] T072 [P] [US2] Prueba de integración de la identificación persistente: un evento conserva `evento.entidad_etiqueta`, `evento.actor_rol` y `evento.actor_area_nombre` del momento de la actuación aunque luego cambien (HU2-5, FR-013, FR-031), en `backend/tests/integration/historial/identificacion-evento.test.ts`
- [ ] T073 [P] [US2] Prueba de contrato de `POST /historial/verificaciones`, `GET /historial/verificaciones/{id}` y `POST /historial/alertas/{id}/revision`, en `backend/tests/contract/historial.contract.test.ts`
- [ ] T074 [P] [US2] Prueba del componente `AlertaIntegridad` (muestra la secuencia afectada y permite marcarla como revisada), en `frontend/tests/alerta-integridad.test.tsx`

### Implementación de la historia 2

- [ ] T075 [P] [US2] Crear las entidades `VerificacionIntegridad` (`data-model.md › verificacion_integridad.origen`, `verificacion_integridad.estado`, `verificacion_integridad.primera_secuencia_afectada`) y `AlertaIntegridad`, y los puertos `RepositorioVerificaciones`, `Ancla` y `PlanificadorTareas`, en `backend/src/modules/historial/domain/verificacion-integridad.ts`, `alerta-integridad.ts`, `verificacion.repository.ts`, `ancla.port.ts` y `planificador-tareas.port.ts`
- [ ] T076 [P] [US2] Implementar `PostgresVerificacionRepository` (verificaciones, alertas pendientes, marcar como revisada, leer eventos por lotes) en `backend/src/modules/historial/infrastructure/postgres-verificacion.repository.ts`
- [ ] T077 [P] [US2] Implementar `ArchivoAncla` (solo anexar `fecha|secuencia|hash` en `/datos/historial/anclas.log`) en `backend/src/modules/historial/infrastructure/archivo-ancla.ts`
- [ ] T078 [P] [US2] Implementar `PgBossPlanificador` (tarea `historial.verificar-integridad` programada con `HISTORIAL_VERIFICACION_CRON` en America/Lima y encolado a pedido) en `backend/src/modules/historial/infrastructure/pgboss-planificador.ts`
- [ ] T079 [US2] Implementar `VerificarIntegridadUseCase` (recorrido por lotes, comparación con el ancla, nuevo ancla si todo es correcto, alerta y evento) en `backend/src/modules/historial/application/verificar-integridad.use-case.ts`
- [ ] T080 [US2] Implementar `SolicitarVerificacionUseCase` (409 si hay una en curso) y `RevisarAlertaUseCase` (evento `ALERTA_INTEGRIDAD_REVISADA`), en `backend/src/modules/historial/application/solicitar-verificacion.use-case.ts` y `revisar-alerta.use-case.ts`
- [ ] T081 [US2] Implementar las rutas de `/historial/verificaciones` y `/historial/alertas/{id}/revision` con `requerirRol('ADMINISTRADOR_SISTEMA')`, en `backend/src/modules/historial/presentation/historial.schema.ts`, `historial.controller.ts` y `historial.routes.ts`
- [ ] T082 [US2] Completar `historial.module.ts` e `index.ts` con `alertasPendientes()`, `rutas` y `registrarTareas()`; registrar el worker de pg-boss dentro del proceso de la API en `backend/src/main.ts`
- [ ] T083 [US2] Incluir `alertasIntegridad` en la respuesta de sesión para los administradores, consultando `historial.alertasPendientes()` a través de `HistorialAdapter`, en `backend/src/modules/administracion/application/iniciar-sesion.use-case.ts`, `backend/src/modules/administracion/presentation/sesion.controller.ts` y `backend/src/modules/administracion/infrastructure/historial.adapter.ts`
- [ ] T084 [P] [US2] Crear el aviso de alertas y la página de verificación a pedido, en `frontend/src/componentes/AlertaIntegridad.tsx` y `frontend/src/paginas/historial/Verificacion.tsx`

**Punto de control 4**: T069 a T074 pasan; quickstart, escenarios 14 y 15, se cumplen; SC-002
queda demostrado por T070.

---

## Fase 5: Historia de usuario 3 — Gestión de usuarios, roles y áreas asignadas (Prioridad: P2)

**Objetivo**: el administrador crea, edita, activa y desactiva usuarios, cambia su asignación de
rol y área con historial, reasigna contraseñas y protege al último administrador (FR-009 a
FR-016).

**Prueba independiente**: crear un usuario con su rol y área (sobre el área inicial de la
Fase 2), comprobar que solo ve las funciones de su rol, cambiar su área, desactivarlo con la
sesión abierta y verificar los eventos (quickstart, escenarios 5, 6, 8, 12 y 13).

### Pruebas de la historia 3 (escribir primero; deben fallar)

- [ ] T085 [P] [US3] Prueba unitaria de las reglas de usuario y asignación: formato de `usuario.nombre_usuario` y longitud de `usuario.nombre_completo` (`data-model.md`); área obligatoria y activa (`asignacion.area_id`); cambiar la asignación cierra la vigente y abre otra; no se puede desactivar ni quitar el rol al último administrador activo ni desactivarse a uno mismo (FR-016), en `backend/tests/unit/administracion/usuario.test.ts`
- [ ] T086 [P] [US3] Pruebas unitarias de `CrearUsuarioUseCase`, `EditarUsuarioUseCase`, `CambiarAsignacionUseCase`, `CambiarEstadoUsuarioUseCase` y `ReasignarContrasenaUseCase`: eventos con los valores anteriores y nuevos y sin contraseñas; la reasignación pone `usuario.debe_cambiar_contrasena` en true, guarda `usuario.hash_contrasena_asignada` y cierra las sesiones; desactivar cierra las sesiones con `USUARIO_DESACTIVADO`, en `backend/tests/unit/administracion/usuarios.use-cases.test.ts`
- [ ] T087 [P] [US3] Prueba de integración de la gestión de usuarios: 409 por nombre duplicado aunque el existente esté desactivado (HU3-2); exclusión temporal de `asignacion`; dos administradores que se desactivan a la vez no dejan el sistema sin administradores (`FOR UPDATE`); 412 y 428 por bloqueo optimista; un usuario desactivado con la sesión abierta recibe 401 en su siguiente petición (FR-008); tras cambiarle el rol con la sesión abierta se aplican los permisos vigentes; un no administrador recibe 403 y se registra `ACCESO_DENEGADO` (HU3-6, FR-015); los eventos guardan el rol y el área del actor (FR-013), en `backend/tests/integration/administracion/usuarios.test.ts`
- [ ] T088 [P] [US3] Prueba de contrato de `/usuarios`, `/usuarios/{id}`, `/usuarios/{id}/asignacion`, `/usuarios/{id}/asignaciones`, `/usuarios/{id}/estado` y `/usuarios/{id}/contrasena`, en `backend/tests/contract/usuarios.contract.test.ts`
- [ ] T089 [P] [US3] Pruebas de los componentes de usuarios (lista con filtros, formulario con validación, aviso de 412 "Otro administrador modificó este registro", historial de asignaciones), en `frontend/tests/usuarios.test.tsx`
- [ ] T090 [P] [US3] Prueba end-to-end de la gestión de usuarios: crear, cambiar asignación, desactivar con la sesión abierta en otro contexto y acceso denegado al operador, en `e2e/gestion-usuarios.spec.ts`

### Implementación de la historia 3

- [ ] T091 [US3] Completar la entidad `Usuario` (crear, editar, activar, desactivar, reasignar la contraseña con `usuario.hash_contrasena_asignada` y `usuario.debe_cambiar_contrasena`) y la regla de asignación (`data-model.md › asignacion.*`), en `backend/src/modules/administracion/domain/usuario.ts` y `backend/src/modules/administracion/domain/asignacion.ts`
- [ ] T092 [US3] Ampliar `PostgresUsuarioRepository`: listado con filtros y paginación, historial de asignaciones, cierre e inserción de una asignación, bloqueo `FOR UPDATE` de los administradores vigentes y actualización condicionada por `usuario.version`, en `backend/src/modules/administracion/infrastructure/postgres-usuario.repository.ts`
- [ ] T093 [P] [US3] Implementar `CrearUsuarioUseCase` y su comando, en `backend/src/modules/administracion/application/crear-usuario.use-case.ts` y `crear-usuario.command.ts`
- [ ] T094 [P] [US3] Implementar `EditarUsuarioUseCase` y su comando, en `backend/src/modules/administracion/application/editar-usuario.use-case.ts` y `editar-usuario.command.ts`
- [ ] T095 [P] [US3] Implementar `CambiarAsignacionUseCase` y su comando, en `backend/src/modules/administracion/application/cambiar-asignacion.use-case.ts` y `cambiar-asignacion.command.ts`
- [ ] T096 [P] [US3] Implementar `CambiarEstadoUsuarioUseCase` (cierra las sesiones al desactivar) y su comando, en `backend/src/modules/administracion/application/cambiar-estado-usuario.use-case.ts` y `cambiar-estado-usuario.command.ts`
- [ ] T097 [P] [US3] Implementar `ReasignarContrasenaUseCase` (política de contraseña, cierre de sesiones y evento `CONTRASENA_REASIGNADA`) y su comando, en `backend/src/modules/administracion/application/reasignar-contrasena.use-case.ts` y `reasignar-contrasena.command.ts`
- [ ] T098 [US3] Implementar las rutas de `/usuarios` con zod, `requerirRol('ADMINISTRADOR_SISTEMA')`, `proteccionCsrf`, `ETag` e `If-Match`, en `backend/src/modules/administracion/presentation/usuarios.schema.ts`, `usuarios.controller.ts` y `usuarios.routes.ts`
- [ ] T099 [US3] Conectar los casos de uso de usuarios en `backend/src/modules/administracion/administracion.module.ts`
- [ ] T100 [P] [US3] Crear las páginas de usuarios (lista, formulario de creación y edición, cambio de asignación, activar o desactivar, reasignar contraseña, historial de asignaciones), en `frontend/src/paginas/usuarios/Lista.tsx`, `Formulario.tsx` y `Asignaciones.tsx`
- [ ] T101 [P] [US3] Crear los componentes comunes `Tabla`, `MensajeError` (problem+json, 412) y `ConfirmarAccion`, en `frontend/src/componentes/Tabla.tsx`, `MensajeError.tsx` y `ConfirmarAccion.tsx`

**Punto de control 5**: T085 a T090 pasan; quickstart, escenarios 5, 6, 8, 12 y 13, se cumplen;
SC-003 queda demostrado por T087.

---

## Fase 6: Historia de usuario 4 — Gestión de áreas de la institución (Prioridad: P2)

**Objetivo**: registrar, editar, activar y desactivar áreas sin cambiar código; no desactivar un
área en uso (FR-017 a FR-020, AC07).

**Prueba independiente**: registrar un área, asignarla a un usuario, intentar desactivarla (409
con la lista de usuarios), reasignar al usuario y desactivarla; comprobar que ya no se ofrece y
que sigue en el historial (quickstart, escenarios 4 y 9).

### Pruebas de la historia 4 (escribir primero; deben fallar)

- [ ] T102 [P] [US4] Prueba unitaria de las reglas de área: longitud y recorte de `area.nombre` (`data-model.md`); un área desactivada no se asigna; un área en uso no se desactiva y se informa qué la usa (FR-020), en `backend/tests/unit/administracion/area.test.ts`
- [ ] T103 [P] [US4] Prueba de integración de áreas: 409 ante "mesa de partes " si existe "Mesa de Partes" (`area.nombre_normalizado`); 409 `ProblemaAreaEnUso` con `detalle.usuarios` y `detalle.tiposTramite`; el `FOR UPDATE` evita una carrera entre desactivar el área y asignarla; 412 por `area.version`; eventos `AREA_*` con los valores anteriores y nuevos, en `backend/tests/integration/administracion/areas.test.ts`
- [ ] T104 [P] [US4] Prueba de contrato de `/areas`, `/areas/{id}` y `/areas/{id}/estado`, en `backend/tests/contract/areas.contract.test.ts`
- [ ] T105 [P] [US4] Pruebas de los componentes de áreas (lista, formulario y aviso de área en uso con la lista recibida), en `frontend/tests/areas.test.tsx`

### Implementación de la historia 4

- [ ] T106 [US4] Completar la entidad `Area` (crear, renombrar, activar, desactivar con la comprobación de uso) en `backend/src/modules/administracion/domain/area.ts`
- [ ] T107 [US4] Ampliar `PostgresAreaRepository`: listar por `area.estado`, bloquear con `FOR UPDATE`, consultar los usuarios con asignación vigente y los tipos activos cuya condición vigente apunta al área, y actualizar condicionado por `area.version`, en `backend/src/modules/administracion/infrastructure/postgres-area.repository.ts`
- [ ] T108 [P] [US4] Implementar `CrearAreaUseCase` y `EditarAreaUseCase` en `backend/src/modules/administracion/application/crear-area.use-case.ts` y `editar-area.use-case.ts`
- [ ] T109 [P] [US4] Implementar `CambiarEstadoAreaUseCase` en `backend/src/modules/administracion/application/cambiar-estado-area.use-case.ts`
- [ ] T110 [US4] Implementar las rutas de `/areas` (listar: cualquier usuario autenticado; modificar: solo el administrador) y conectarlas en el módulo, en `backend/src/modules/administracion/presentation/areas.schema.ts`, `areas.controller.ts`, `areas.routes.ts` y `backend/src/modules/administracion/administracion.module.ts`
- [ ] T111 [US4] Exponer `administracion.areas.existeActiva()` y `obtener()` (contracts/api-publica-modulos.md) en `backend/src/modules/administracion/index.ts`
- [ ] T112 [P] [US4] Crear las páginas de áreas en `frontend/src/paginas/areas/Lista.tsx` y `frontend/src/paginas/areas/Formulario.tsx`

**Punto de control 6**: T102 a T105 pasan; quickstart, escenarios 4 y 9, se cumplen; agregar un
área no requiere cambiar código (SC-005, parte 1).

---

## Fase 7: Historia de usuario 5 — Catálogo de tipos de trámite (Prioridad: P3)

**Objetivo**: registrar y mantener tipos de trámite con versiones de sus condiciones, la lista de
ofrecibles y la caché de Redis (FR-021 a FR-025, SC-005, SC-008).

**Prueba independiente**: registrar un tipo sin requisitos y gratuito, cambiar su costo,
consultar las condiciones vigentes en una fecha anterior, desactivarlo y comprobar la lista de
ofrecibles (quickstart, escenarios 10 y 11).

### Pruebas de la historia 5 (escribir primero; deben fallar)

- [ ] T113 [P] [US5] Prueba unitaria de las reglas del catálogo: `condicion_tipo_tramite.requisitos` con cero o más elementos; `condicion_tipo_tramite.costo` ≥ 0 con dos decimales (0 = gratuito); `condicion_tipo_tramite.plazo_dias_habiles` > 0; `condicion_tipo_tramite.area_destino_id` activa; una nueva versión cierra la vigente e incrementa `condicion_tipo_tramite.numero_version`; renombrar no crea versión; es ofrecible solo si el tipo está activo y su área destino también (FR-025) (todo según `data-model.md`), en `backend/tests/unit/administracion/tipo-tramite.test.ts`
- [ ] T114 [P] [US5] Prueba de integración del catálogo: la exclusión impide versiones superpuestas; `condicionesVigentesEn(tipo, fechaPasada)` devuelve la versión de esa fecha (SC-008, HU5-3); 409 al activar un tipo cuya área destino está desactivada; 409 por `tipo_tramite.nombre_normalizado` duplicado; 412 por `tipo_tramite.version`; eventos `TIPO_TRAMITE_*` y `CONDICIONES_TIPO_TRAMITE_CAMBIADAS` con los valores anteriores y nuevos, en `backend/tests/integration/administracion/catalogo.test.ts`
- [ ] T115 [P] [US5] Prueba de integración de la caché: los ofrecibles y las áreas activas se leen de Redis; las claves se borran solo después de confirmar el cambio; si Redis no responde, se consulta PostgreSQL sin error, en `backend/tests/integration/administracion/cache-catalogo.test.ts`
- [ ] T116 [P] [US5] Prueba de contrato de `/tipos-tramite`, `/tipos-tramite/ofrecibles`, `/tipos-tramite/{id}`, `/tipos-tramite/{id}/condiciones` y `/tipos-tramite/{id}/estado`, en `backend/tests/contract/tipos-tramite.contract.test.ts`
- [ ] T117 [P] [US5] Pruebas de los componentes del catálogo (formulario con requisitos opcionales y costo "gratuito"; lista de versiones con su vigencia), en `frontend/tests/tipos-tramite.test.tsx`

### Implementación de la historia 5

- [ ] T118 [P] [US5] Crear las entidades `TipoTramite` (`data-model.md › tipo_tramite.nombre`, `tipo_tramite.estado`, `tipo_tramite.version`) y `CondicionesTipoTramite` (`data-model.md › condicion_tipo_tramite.*`), y el puerto `RepositorioTiposTramite`, en `backend/src/modules/administracion/domain/tipo-tramite.ts`, `condiciones-tipo-tramite.ts` y `tipo-tramite.repository.ts`
- [ ] T119 [US5] Implementar `PostgresTipoTramiteRepository`: crear el tipo con la versión 1, cerrar la versión vigente e insertar la nueva, condiciones vigentes en una fecha, ofrecibles, y actualizar condicionado por `tipo_tramite.version`, en `backend/src/modules/administracion/infrastructure/postgres-tipo-tramite.repository.ts`
- [ ] T120 [US5] Implementar el Decorator `CachedCatalogoRepository` con Redis (TTL de 5 min para ofrecibles y áreas activas, borrado de claves con `despuesDeConfirmar`, respaldo en PostgreSQL si Redis falla) según ADR-006, en `backend/src/modules/administracion/infrastructure/cached-catalogo.repository.ts`
- [ ] T121 [P] [US5] Implementar `CrearTipoTramiteUseCase` y `EditarTipoTramiteUseCase` (solo el nombre) en `backend/src/modules/administracion/application/crear-tipo-tramite.use-case.ts` y `editar-tipo-tramite.use-case.ts`
- [ ] T122 [P] [US5] Implementar `CambiarCondicionesUseCase` en `backend/src/modules/administracion/application/cambiar-condiciones.use-case.ts`
- [ ] T123 [P] [US5] Implementar `CambiarEstadoTipoTramiteUseCase` y `ConsultarCatalogoUseCase` (lista, detalle, versiones, `vigenteEn`, ofrecibles), en `backend/src/modules/administracion/application/cambiar-estado-tipo-tramite.use-case.ts` y `consultar-catalogo.use-case.ts`
- [ ] T124 [US5] Implementar las rutas de `/tipos-tramite` (ofrecibles: cualquier usuario autenticado; el resto: solo el administrador) y conectarlas, con el Decorator, en el módulo, en `backend/src/modules/administracion/presentation/tipos-tramite.schema.ts`, `tipos-tramite.controller.ts`, `tipos-tramite.routes.ts` y `backend/src/modules/administracion/administracion.module.ts`
- [ ] T125 [US5] Exponer `administracion.catalogo.tiposOfrecibles()` y `condicionesVigentesEn()` (contracts/api-publica-modulos.md) en `backend/src/modules/administracion/index.ts`
- [ ] T126 [P] [US5] Crear las páginas del catálogo en `frontend/src/paginas/tipos-tramite/Lista.tsx`, `Formulario.tsx` y `Versiones.tsx`

**Punto de control 7**: T113 a T117 pasan; quickstart, escenarios 10 y 11, se cumplen; agregar un
tipo de trámite no requiere cambiar código (SC-005, parte 2); SC-008 queda demostrado por T114.

---

## Fase 8: Pulido y aspectos transversales

**Propósito**: rendimiento, seguridad, documentación operativa y validación final.

- [ ] T127 [P] Crear un script que siembre 30 usuarios de prueba con contraseñas distintas y sin cambio pendiente, en `perf/sembrar-usuarios.ts`
- [ ] T128 Escribir la prueba k6 del inicio de sesión: 30 usuarios virtuales durante 5 min (iniciar, `GET /sesion`, cerrar), umbrales `http_req_duration{p(95)} < 2000` y 0 % de errores (SC-007), en `perf/inicio-sesion.k6.js`
- [ ] T129 Ejecutar k6 y registrar los resultados (p95, errores, memoria del backend); si p95 ≥ 2 s, abrir una revisión de los parámetros de Argon2 o del bloqueo del historial (plan, riesgos), en `specs/001-base-administracion/resultados-rendimiento.md`
- [ ] T130 [P] Revisión de seguridad: helmet y CSP activos; ningún `console.log` con datos personales; `gitleaks` sin hallazgos; contraseñas de prueba ausentes de la base de datos y de los registros (SC-004), y anotar el resultado en `specs/001-base-administracion/checklists/seguridad.md`
- [ ] T131 [P] Documentar la instalación, el administrador inicial, las variables configurables (con los valores pendientes de validación por el instituto), el respaldo de `pg-datos` y `archivos` (que incluye el ancla del historial) y la actualización, para el personal de TI (Principio VI), en `README.md`
- [ ] T132 Comprobar que `docs/` sigue alineado con lo construido (ADR-010, ADR-011, Unit of Work en patrones, worker en C4 nivel 2) y corregir cualquier diferencia indicándola en `specs/001-base-administracion/plan.md`
- [ ] T133 Ejecutar la validación completa de `specs/001-base-administracion/quickstart.md` (los 15 escenarios y todas las suites) con la CI en verde

**Punto de control 8 (final)**: todas las suites y la CI en verde; quickstart validado; k6
cumple SC-007; puertas de la constitución 1 a 5 satisfechas.

---

## Dependencias y orden de ejecución

### Dependencias entre fases

- **Preparación (Fase 1)**: no depende de nada.
- **Fundamentos (Fase 2)**: dependen de la Fase 1 y **bloquean todas las historias**.
- **US1 (Fase 3)**: depende de la Fase 2.
- **US2 (Fase 4)**: depende de la Fase 2. T083 modifica archivos de US1, así que conviene
  hacerla después de la Fase 3. El resto de US2 es independiente.
- **US3 (Fase 5)**: depende de la Fase 2. Para la prueba de "desactivar con la sesión abierta"
  (T087, T090) necesita la sesión de US1.
- **US4 (Fase 6)**: depende de la Fase 2. La comprobación de tipos de trámite en uso (FR-020)
  usa la tabla de la Fase 2 y se prueba con datos sembrados aunque US5 no esté terminada.
- **US5 (Fase 7)**: depende de la Fase 2. Usa áreas activas (sembradas en la Fase 2 o creadas en
  US4).
- **Pulido (Fase 8)**: depende de todas las historias.

### Orden recomendado

Fase 1 → Fase 2 → **US1 (MVP)** → US2 → US3 → US4 → US5 → Fase 8.

### Dentro de cada historia

- Las pruebas se escriben primero y **deben fallar** antes de implementar.
- Dominio → infraestructura → casos de uso → presentación → composición → frontend.
- Cada fase cierra con su punto de control antes de pasar a la siguiente.

### Oportunidades de paralelismo

- Fase 1: T003 a T011 y T013 a T016 en paralelo, después de T001 y T002.
- Fase 2: las pruebas T017 a T021 en paralelo; luego T023, T024, T031, T036 a T040 y T042 en
  paralelo (archivos distintos).
- Cada historia: todas sus pruebas marcadas [P] en paralelo; las entidades del dominio y los
  casos de uso marcados [P] en paralelo.
- Tras la Fase 2, US2, US4 y US5 pueden avanzar en paralelo con US1 si hay más de una persona
  (respetando lo anotado sobre T083).

---

## Ejemplo de paralelismo: historia 1

```bash
# Pruebas de la US1 a la vez (deben fallar):
Tarea: "T045 Prueba unitaria de la política de contraseña en backend/tests/unit/administracion/politica-contrasena.test.ts"
Tarea: "T046 Prueba unitaria de la política de bloqueo en backend/tests/unit/administracion/politica-bloqueo.test.ts"
Tarea: "T047 Prueba unitaria de IniciarSesionUseCase en backend/tests/unit/administracion/iniciar-sesion.use-case.test.ts"
Tarea: "T049 Prueba de contrato de /sesion en backend/tests/contract/sesion.contract.test.ts"
Tarea: "T052 Prueba end-to-end del inicio de sesión en e2e/inicio-sesion.spec.ts"

# Dominio de la US1 a la vez:
Tarea: "T053 Política de contraseña en backend/src/modules/administracion/domain/politica-contrasena.ts"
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
2. Fase 2: fundamentos → punto de control 2 (el sistema arranca con el administrador inicial y
   el historial encadenado).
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
  (30 min, 12 h, 5 intentos y 15 min, 15 caracteres) quedan en variables de entorno.
