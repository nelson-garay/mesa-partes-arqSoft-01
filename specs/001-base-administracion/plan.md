# Plan de implementación: Base y administración del sistema

**Rama**: `001-base-administracion` | **Fecha**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Entrada**: especificación de `specs/001-base-administracion/spec.md` (con las clarificaciones del
2026-12-01), la constitución v1.1.0 y la documentación de `docs/` como fuente de verdad.

## Resumen

Primera funcionalidad del sistema. Construye el **esqueleto del repositorio** (backend, frontend,
Docker Compose, CI) y dos módulos del monolito modular:

- **Administración**: acceso del personal, usuarios, asignaciones de rol y área en el tiempo,
  áreas y el catálogo de tipos de trámite con versiones de sus condiciones.
- **Historial**: eventos solo anexables con huellas encadenadas, y verificación de integridad
  diaria y a pedido.

También incluye los middlewares transversales de autenticación y autorización en
`src/shared/http`.

**Enfoque técnico** (detalle en [research.md](research.md)):

- Sesión en el servidor (PostgreSQL) con una cookie `__Host-` opaca.
- Contraseñas con Argon2id y la política de NIST SP 800-63B rev. 4.
- Cadena SHA-256 con bloqueo consultivo, ancla externa actualizada tras cada evento y tarea
  pg-boss.
- Unidad de trabajo con `AsyncLocalStorage`, para que cada operación y su evento vayan en la
  misma transacción.
- Bloqueo optimista con ETag/If-Match.
- Versiones temporales con restricciones de exclusión para las condiciones y las asignaciones.

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x sobre Node.js 26 LTS (backend); TypeScript 5.x + React 19 +
Vite (frontend).

**Dependencias principales**: Express 5, `pg`, `node-pg-migrate`, `pg-boss`, `argon2`, `zod`,
`canonicalize` (RFC 8785), `helmet`, `express-rate-limit`, `pino`, `redis` (cliente oficial de
Node), React Router.

**Almacenamiento**:

- PostgreSQL 18, con los esquemas `administracion`, `historial` y `pgboss`, y las extensiones
  `btree_gist` y `unaccent`.
- Redis 8 como caché prescindible del catálogo (ADR-006).
- Volumen de archivos para el ancla del historial.

**Pruebas**:

- Jest para pruebas unitarias del dominio, de integración (Testcontainers con PostgreSQL y Redis
  reales) y de contrato (`jest-openapi`).
- Playwright para end-to-end.
- k6 para rendimiento.

**Plataforma objetivo**: servidor Linux propio del instituto con Docker Engine + Docker Compose,
detrás de Caddy con HTTPS (ADR-007, RC02).

**Tipo de proyecto**: aplicación web (SPA + API REST `/api/v1` documentada con OpenAPI,
ADR-009).

**Objetivos de rendimiento**:

- SC-007: el 95 % de los inicios de sesión y de las operaciones de administración en 2 segundos
  o menos con la carga normal.
- AC06: 30 usuarios simultáneos con el 95 % en 3 segundos o menos en temporada alta.

**Restricciones**:

- Sin servicios en la nube.
- Secretos solo en `.env` (excluido de git).
- Hora del servidor en America/Lima.
- Ningún evento modificable.
- Interfaz y mensajes en español.

**Escala/alcance**:

- Personal interno reducido; la cifra exacta es confidencial y se asumen como máximo 30
  sesiones simultáneas (AC06).
- Unas 10 pantallas: inicio de sesión, cambio de contraseña, usuarios (lista, formulario,
  asignaciones), áreas, tipos de trámite (lista, formulario, versiones) y verificación de
  integridad.
- 19 rutas REST.

## Verificación constitucional

*PUERTA: debe pasar antes de la Fase 0 y volver a verificarse después de la Fase 1.*

| Principio / sección | Cómo lo cumple el plan | Antes de la Fase 0 | Después de la Fase 1 |
|---|---|---|---|
| I. Trazabilidad total | Un evento por actuación con actor, rol, área, fecha y hora del servidor y detalle; en la misma transacción (ADR-011); inmutable (permisos + disparador); correcciones como eventos nuevos (`evento_corregido_id`) | ✅ | ✅ |
| II. Identidad del expediente | No aplica directamente (no hay expedientes); prepara `condicionesVigentesEn` para que los expedientes conserven sus condiciones (FR-024) | ✅ N/A | ✅ |
| III. Especificación primero | Todo sale de la spec aprobada y clarificada. Los valores no confirmados (30 min, 12 h, 5 intentos y 15 min, 15 caracteres, lista de áreas, plazos de conservación) son **configurables** y están marcados como pendientes de validación. `RATE_LIMIT_SESION` también es configurable, pero es un valor técnico (research D2), no un dato del instituto | ✅ | ✅ (la duración máxima de 12 h está marcada como pendiente en research D2) |
| IV. Protección de datos y seguridad | Argon2id; cookie HttpOnly, Secure y SameSite=Strict; CSRF; permisos mínimos por rol; accesos denegados auditados; consultas de datos del personal auditadas (FR-035); HTTPS con Caddy; validación con zod; sin contraseñas en eventos ni registros | ✅ | ✅ |
| V. Legalidad del procedimiento | Fechas del servidor no editables; plazos en días hábiles (TUO de la Ley 27444). La recepción y el cargo quedan para la spec de Recepción | ✅ | ✅ |
| VI. Simplicidad operable | Sin contenedores nuevos (los 5 de ADR-007/C4 nivel 2); workers dentro del proceso de la API; sesiones en PostgreSQL (sin Redis obligatorio); un comando para el administrador inicial | ✅ | ✅ |
| VII. Calidad verificable | Pruebas unitarias, de integración, de contrato, E2E y k6; CI en GitHub con tipos, lint, dependency-cruiser y pruebas; `.env.example` sin secretos | ✅ | ✅ |
| VIII. Arquitectura documentada y viva | ADR-010 (sesión) y ADR-011 (unidad de trabajo) propuestas en `07-decisiones-arquitectonicas.md` con el formato Decisión \| Driver \| Justificación \| Resultado y las alternativas descartadas; C4 y patrones actualizados (ver más abajo) | ✅ | ✅ |
| Documentación de referencia | Respeta ADR-001 a ADR-009, el diseño interno de módulos (carpetas en inglés, conceptos en español, `<modulo>.module.ts` + `index.ts`) y los patrones; los cambios a `docs/` se listan explícitamente | ✅ | ✅ |

**Resultado**: la puerta pasa sin violaciones. La tabla de seguimiento de complejidad queda
vacía.

## Actualización de `docs/` en este plan

Tal como exige la sección "Documentación de referencia" de la constitución, este plan modifica
`docs/` de forma explícita **solo** en estos puntos:

| Documento | Cambio | Motivo |
|---|---|---|
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Se **agregan** ADR-010 (sesión del personal en el servidor con cookie segura) y ADR-011 (unidad de trabajo compartida con el Historial). No se modifican ADR-001 a ADR-009 | Son decisiones arquitectónicas (research D2 y D8) |
| `docs/03-diseño-de-software/patrones-de-diseño.md` | Se agrega **Unit of Work** a "Patrones aplicados" y se quita de "Patrones previstos" | El documento lo dejaba para "el plan de la primera spec"; lo decide ADR-011 |
| `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` | En "Pendientes por definir" se resuelve el **worker**: los consumidores de pg-boss (notificaciones y verificación del historial) corren dentro del proceso de la API Backend | El documento indica que "se confirma en el plan" |

No cambian el estilo, los contenedores, los componentes ni el diseño interno: los módulos
Administración e Historial ya figuran en el C4 nivel 3.

### Alineación de `docs/` con lo construido (T132)

Revisión al cierre de la funcionalidad. Se mantienen sin cambios: ADR-010, ADR-011 y Unit of Work
en los patrones. Se corrigieron estas diferencias:

| Documento | Diferencia | Corrección |
|---|---|---|
| `03-diseño-de-software/patrones-de-diseño.md` | El Decorator citaba `cached-areas.repository.ts`; se construyó `cached-catalogo.repository.ts` con dos decoradores (ofrecibles y áreas activas) | Archivo y comportamiento actualizados: borrado de la caché después de confirmar y respaldo en PostgreSQL si Redis falla (ADR-006) |
| `04-modelo-c4/Nivel2-DiagramadeContenedores.md` | El contenedor API solo mencionaba el worker de notificaciones; la base, solo la cola de correos; el almacenamiento, solo documentos | El worker de pg-boss también ejecuta la verificación diaria de integridad (research D3); el almacenamiento de archivos guarda el ancla del historial, que se respalda junto con la base |

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/001-base-administracion/
├── spec.md                    # Especificación aprobada y clarificada
├── plan.md                    # Este archivo
├── research.md                # Fase 0: decisiones técnicas D1–D9
├── data-model.md              # Fase 1: esquemas administracion e historial
├── quickstart.md              # Fase 1: guía de validación
├── contracts/
│   ├── openapi.yaml           # Fase 1: contrato REST /api/v1 (ADR-009)
│   └── api-publica-modulos.md # Fase 1: index.ts de Administración e Historial y middlewares
├── checklists/
│   ├── requirements.md
│   └── seguridad.md           # resultado de la revisión de seguridad (tarea T130)
├── resultados-rendimiento.md  # resultados de k6 (tarea T129)
└── tasks.md                   # Fase 2 (/speckit-tasks; no la crea este comando)
```

### Código fuente (raíz del repositorio)

```text
.
├── docker-compose.yml          # postgres, redis, backend, frontend, caddy (ADR-007)
├── .env.example                # variables sin secretos (valores de ejemplo vacíos)
├── Caddyfile                   # HTTPS; "/" → frontend; "/api" → backend (red interna)
├── postgres/initdb/01-roles.sh # crea los roles migrador y app_mesa_partes (solo con el volumen nuevo)
├── .github/workflows/ci.yml    # typecheck, lint, depcruise, unit, integración, contrato, e2e
├── perf/                       # k6 (SC-007)
│   ├── .env.k6                 # RATE_LIMIT_SESION elevado y PERF_SIEMBRA=1 para la prueba
│   ├── credenciales.json       # generado por la siembra; excluido de git
│   ├── inicio-sesion.k6.js
│   └── administracion.k6.js
├── e2e/                        # Playwright: un recorrido por historia
│   ├── playwright.config.ts
│   ├── inicio-sesion.spec.ts
│   ├── alerta-integridad.spec.ts
│   ├── gestion-usuarios.spec.ts
│   ├── gestion-areas.spec.ts
│   └── tipos-tramite.spec.ts
├── backend/
│   ├── Dockerfile
│   ├── package.json · tsconfig.json · eslint.config.js · jest.config.ts
│   ├── .dependency-cruiser.cjs # reglas de dependencia (ver más abajo)
│   ├── openapi/openapi.yaml    # copia del contrato
│   ├── config/
│   │   ├── contrasenas-comunes.txt
│   │   └── terminos-institucionales.txt
│   ├── migrations/             # node-pg-migrate (SQL): esquemas, tablas, roles, disparadores
│   ├── scripts/
│   │   ├── crear-admin-inicial.ts
│   │   └── sembrar-usuarios-perf.ts  # solo para k6; exige PERF_SIEMBRA=1
│   ├── src/
│   │   ├── main.ts             # solo arma la configuración, el pool, Redis y pg-boss, y junta los módulos
│   │   ├── shared/
│   │   │   ├── config.ts       # lectura y validación de variables de entorno (zod)
│   │   │   ├── errores.ts      # ReglaNegocioError, NoEncontradoError, ConflictoVersionError…
│   │   │   ├── reloj.ts        # puerto Reloj (pruebas deterministas)
│   │   │   ├── db/
│   │   │   │   ├── pool.ts
│   │   │   │   └── unidad-de-trabajo.ts   # ADR-011 (AsyncLocalStorage)
│   │   │   └── http/
│   │   │       ├── app.ts                  # Express + helmet + pino-http
│   │   │       ├── sesion.ts               # puertos VerificadorSesion y UsuarioEnSesion
│   │   │       ├── autenticacion.middleware.ts
│   │   │       ├── cambio-contrasena.middleware.ts
│   │   │       ├── autorizacion.middleware.ts   # requerirRol
│   │   │       ├── csrf.middleware.ts
│   │   │       ├── validacion.middleware.ts     # zod → problem+json
│   │   │       └── errores.middleware.ts
│   │   └── modules/
│   │       ├── administracion/
│   │       │   ├── domain/
│   │       │   │   ├── usuario.ts · rol.ts · asignacion.ts · area.ts
│   │       │   │   ├── tipo-tramite.ts · condiciones-tipo-tramite.ts
│   │       │   │   ├── sesion.ts · politica-contrasena.ts · politica-bloqueo.ts
│   │       │   │   ├── usuario.repository.ts · area.repository.ts
│   │       │   │   ├── tipo-tramite.repository.ts · sesion.repository.ts
│   │       │   │   ├── hash-contrasena.port.ts · lista-bloqueadas.port.ts
│   │       │   │   └── registro-historial.port.ts
│   │       │   ├── application/
│   │       │   │   ├── iniciar-sesion.use-case.ts · cerrar-sesion.use-case.ts
│   │       │   │   ├── cambiar-contrasena.use-case.ts · verificar-sesion.use-case.ts
│   │       │   │   ├── crear-usuario.use-case.ts · editar-usuario.use-case.ts
│   │       │   │   ├── cambiar-asignacion.use-case.ts · cambiar-estado-usuario.use-case.ts
│   │       │   │   ├── reasignar-contrasena.use-case.ts
│   │       │   │   ├── crear-area.use-case.ts · editar-area.use-case.ts · cambiar-estado-area.use-case.ts
│   │       │   │   ├── crear-tipo-tramite.use-case.ts · cambiar-condiciones.use-case.ts
│   │       │   │   ├── cambiar-estado-tipo-tramite.use-case.ts · consultar-catalogo.use-case.ts
│   │       │   │   └── *.command.ts
│   │       │   ├── infrastructure/
│   │       │   │   ├── postgres-usuario.repository.ts · postgres-area.repository.ts
│   │       │   │   ├── postgres-tipo-tramite.repository.ts · postgres-sesion.repository.ts
│   │       │   │   ├── cached-catalogo.repository.ts   # Decorator con Redis (ADR-006)
│   │       │   │   ├── argon2-hash-contrasena.ts
│   │       │   │   ├── archivo-lista-bloqueadas.ts
│   │       │   │   └── historial.adapter.ts            # usa modules/historial/index.ts
│   │       │   ├── presentation/
│   │       │   │   ├── sesion.controller.ts · sesion.routes.ts · sesion.schema.ts
│   │       │   │   ├── usuarios.controller.ts · usuarios.routes.ts · usuarios.schema.ts
│   │       │   │   ├── areas.controller.ts · areas.routes.ts · areas.schema.ts
│   │       │   │   └── tipos-tramite.controller.ts · tipos-tramite.routes.ts · tipos-tramite.schema.ts
│   │       │   ├── administracion.module.ts
│   │       │   └── index.ts
│   │       └── historial/
│   │           ├── domain/
│   │           │   ├── evento.ts · huella.ts (cálculo de la cadena)
│   │           │   ├── verificacion-integridad.ts · alerta-integridad.ts
│   │           │   ├── evento.repository.ts · verificacion.repository.ts
│   │           │   ├── ancla.port.ts · planificador-tareas.port.ts
│   │           ├── application/
│   │           │   ├── registrar-evento.use-case.ts
│   │           │   ├── verificar-integridad.use-case.ts
│   │           │   ├── solicitar-verificacion.use-case.ts
│   │           │   └── revisar-alerta.use-case.ts
│   │           ├── infrastructure/
│   │           │   ├── postgres-evento.repository.ts       # pg_advisory_xact_lock
│   │           │   ├── postgres-verificacion.repository.ts
│   │           │   ├── archivo-ancla.ts                    # una línea por evento confirmado
│   │           │   └── pgboss-planificador.ts              # tarea diaria 02:00 America/Lima
│   │           ├── presentation/
│   │           │   ├── historial.controller.ts · historial.routes.ts · historial.schema.ts
│   │           ├── historial.module.ts
│   │           └── index.ts
│   └── tests/
│       ├── unit/               # dominio y casos de uso con repositorios en memoria
│       ├── integration/        # repositorios, unidad de trabajo, cadena, migraciones (Testcontainers)
│       └── contract/           # respuestas HTTP contra openapi.yaml
└── frontend/
    ├── Dockerfile              # build de Vite → archivos estáticos que sirve Caddy
    ├── package.json · tsconfig.json · vite.config.ts · eslint.config.js
    ├── src/
    │   ├── main.tsx · App.tsx · rutas.tsx
    │   ├── api/cliente.ts      # fetch con credentials, X-Requested-With, If-Match, problem+json
    │   ├── sesion/             # contexto de sesión, guardas por rol, cambio obligatorio
    │   ├── paginas/
    │   │   ├── InicioSesion.tsx · CambioContrasena.tsx
    │   │   ├── usuarios/ (Lista, Formulario, Asignaciones)
    │   │   ├── areas/ (Lista, Formulario)
    │   │   ├── tipos-tramite/ (Lista, Formulario, Versiones)
    │   │   └── historial/Verificacion.tsx
    │   └── componentes/        # AlertaIntegridad, MensajeError, Tabla, ConfirmarAccion
    └── tests/                  # Jest + Testing Library (componentes)
```

**Decisión de estructura**: aplicación web con `backend/` y `frontend/` en la raíz, como pide la
entrada del plan.

- El backend sigue al pie de la letra `diseño-interno-de-modulos.md`: `src/main.ts`,
  `src/shared/` y `src/modules/<modulo>/{domain,application,infrastructure,presentation}`, con
  `<modulo>.module.ts` e `index.ts`.
- Los end-to-end y k6 van en la raíz porque prueban el sistema completo.
- Las pruebas de componentes del frontend también usan **Jest** (con Testing Library), para
  respetar el stack de ADR-008.

### Reglas de dependency-cruiser (`backend/.dependency-cruiser.cjs`)

| Regla | Prohíbe |
|---|---|
| `dominio-puro` | Que `modules/*/domain/**` importe `application`, `infrastructure`, `presentation`, `express`, `pg`, `redis`, `pg-boss`, `argon2` u otro módulo |
| `aplicacion-solo-dominio` | Que `modules/*/application/**` importe `infrastructure`, `presentation`, `express` o `pg` |
| `presentacion-sin-infraestructura` | Que `modules/*/presentation/**` importe `infrastructure` o drivers |
| `modulos-por-index` | Que `modules/A/**` importe `modules/B/**` salvo `modules/B/index.ts` (C4 nivel 3, regla 2) |
| `shared-no-conoce-modulos` | Que `shared/**` importe `modules/**` |
| `sin-ciclos` | Cualquier dependencia circular |

### Docker Compose y CI

- **docker-compose.yml**: los 5 servicios de ADR-007 y C4 nivel 2.
  - Red interna; solo Caddy publica los puertos 80 y 443.
  - `restart: unless-stopped` y `healthcheck` en cada servicio (AC02: recuperación ≤ 1 min).
  - Volúmenes `pg-datos`, `redis-datos`, `archivos` (con el ancla del historial) y `caddy-datos`.
  - `postgres/initdb/` montado en `/docker-entrypoint-initdb.d` para crear los roles la primera
    vez (research D4).
  - `TZ=America/Lima` en todos los servicios.
- **.env.example**: nombres de las variables sin valores secretos. `docker-compose.yml` pasa cada
  una al backend con `environment:` y la forma `${VAR:-valor por defecto}`, de modo que un
  `--env-file` adicional (como `perf/.env.k6`) también llega al contenedor.
  - Base de datos: `POSTGRES_PASSWORD=`, `DB_APP_PASSWORD=`, `DB_MIGRADOR_PASSWORD=`,
    `DB_SERVIDOR=postgres`, `DB_PUERTO=5432`, `DB_NOMBRE=mesa_partes`.
  - Redis: `REDIS_URL=redis://redis:6379`.
  - Sesión: `SESION_INACTIVIDAD_MINUTOS=30`, `SESION_DURACION_MAXIMA_HORAS=12`,
    `RATE_LIMIT_SESION=30` (intentos de inicio de sesión por IP cada 15 minutos).
  - Bloqueo: `BLOQUEO_INTENTOS=5`, `BLOQUEO_MINUTOS=15`.
  - Contraseñas: `CONTRASENA_MINIMO=15`, `ARGON2_MEMORIA_KIB=19456`, `ARGON2_ITERACIONES=2`.
  - Historial: `HISTORIAL_VERIFICACION_CRON=0 2 * * *`,
    `HISTORIAL_ANCLA_RUTA=/datos/historial/anclas.log`.
  - Otras: `DOMINIO=`, `ORIGEN_PERMITIDO=`.
- **.github/workflows/ci.yml**, en cada push y pull request:
  1. Instala con `npm ci` en backend y frontend.
  2. Ejecuta `typecheck`, `lint` y `depcruise`.
  3. Ejecuta las pruebas unitarias.
  4. Ejecuta las pruebas de integración y de contrato con Testcontainers.
  5. Construye las imágenes.
  6. Levanta `docker compose` y ejecuta Playwright.
  7. Ejecuta `gitleaks` (sin secretos en el diff, puerta 3 de la constitución).

  k6 corre en un job manual (`workflow_dispatch`) y antes de cada entrega, como exige la puerta
  5 cuando un cambio afecta el inicio de sesión o las operaciones de administración. El job
  levanta el sistema con `perf/.env.k6`, que sube `RATE_LIMIT_SESION`.

## Estrategia de pruebas

| Nivel | Qué cubre | Herramienta |
|---|---|---|
| Unitarias (dominio y casos de uso) | Política de contraseña (14 y 15 caracteres, Unicode, lista de bloqueadas, igual al usuario o a la asignada); política de bloqueo; último administrador; autodesactivación; área en uso; tipo ofrecible; cálculo y verificación de la cadena (huella inválida, hueco, ancla); reglas de versión de condiciones; cambio obligatorio de contraseña | Jest con repositorios en memoria (Liskov, como en `principios-de-diseño.md`) |
| Integración | Migraciones; unicidad normalizada; exclusión temporal; bloqueo optimista; `pg_advisory_xact_lock` con escrituras simultáneas; reversión si falla el evento (FR-027); rechazo de UPDATE/DELETE en `evento` y de DELETE en las tablas de `administracion` (FR-031); ancla anexada solo tras confirmar; detección de alteración, borrado e inserción con el ancla (SC-002); cierre de sesiones al desactivar; caché de Redis e invalidación después de confirmar; tarea pg-boss | Jest + Testcontainers (PostgreSQL 18, Redis 8) |
| Contrato | Cada respuesta de las 19 rutas cumple `openapi.yaml` | Jest + `jest-openapi` + supertest |
| End-to-end | Un recorrido por historia (Principio VII): inicio de sesión (exitoso, fallido, bloqueo, cambio obligatorio); alerta de integridad (alteración, alerta al iniciar sesión, revisión); gestión de usuarios (crear, cambiar asignación, desactivar con sesión abierta, acceso denegado); áreas (crear, área en uso, desactivar); tipos de trámite (crear gratuito, cambiar costo, versiones, desactivar) | Playwright contra Docker Compose |
| Rendimiento | Inicio de sesión: p95 < 2 s con 30 usuarios virtuales; administración (crear y editar usuarios y áreas): p95 ≤ 2 s con 5 administradores (SC-007) | k6 |

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| El bloqueo global del historial hace esperar a las transacciones en temporada alta | El evento es el último paso de cada transacción; se mide con k6. Si p95 > 2 s, se evalúa una cadena por entidad (research D3) mediante una nueva ADR |
| Uso de memoria de Argon2 con muchos inicios de sesión a la vez | 19 MiB × 30 = ~570 MiB como máximo; el threadpool de libuv (4 hilos) los encola; se mide con k6 y los parámetros son configurables |
| Valores no confirmados por el instituto (12 h, 30 min, 5/15, 15 caracteres) | Variables de entorno; registrados como pendientes de validación |
| Pérdida del ancla externa | Va en el volumen de archivos incluido en los respaldos; si falta, la verificación lo informa como `ERROR` (nunca `CORRECTA`) y alerta a los administradores (FR-029) |
| Falla al escribir el ancla después de confirmar un evento | La operación ya se aplicó; el error queda en el log y la siguiente verificación informa el evento como `SIN_ANCLA` (`ERROR`, con alerta) |
| El límite por IP bloquea a todo el personal detrás de Caddy | `trust proxy` = 1 y Caddy reemplaza `X-Forwarded-For` con la IP real (research D2) |

## Seguimiento de complejidad

> No hay violaciones de la constitución que justificar.

| Violación | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| — | — | — |
