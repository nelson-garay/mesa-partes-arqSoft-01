# Plan de implementación: Recepción y registro de expedientes

**Rama**: `002-recepcion-expedientes` | **Fecha**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Entrada**: especificación aprobada de `specs/002-recepcion-expedientes/spec.md` (con las
clarificaciones del 2026-12-02), la constitución v1.1.0, la documentación de `docs/` y todo lo
construido en [001-base-administracion](../001-base-administracion/plan.md).

## Resumen

Segunda funcionalidad. Crea dos módulos del monolito modular, que ya figuran en el C4 nivel 3:

- **Recepción** (`src/modules/recepcion/`):
  - portal público sin cuenta: catálogo, verificación del correo, adjuntos validados y
    presentación;
  - registro presencial y documentos fuera del catálogo;
  - código único, cargo en PDF con la clave de consulta y condiciones congeladas;
  - bandeja de ingresos virtuales.
- **Notificaciones** (`src/modules/notificaciones/`): envío asíncrono de correos por SMTP con
  pg-boss, reintentos y estado de cada envío.

Usa por su `index.ts` los módulos **Administración** (catálogo y condición ofrecible vigente) e
**Historial**. El Historial suma el actor `ADMINISTRADO` (FR-028) y los eventos nuevos.

**Enfoque técnico** (detalle en [research.md](research.md)):

- **Adjuntos** (D1, D2, D10): se validan por su contenido (firma del archivo, PDF legible, sin
  contraseña y sin contenido activo, ZIP con límites contra *zip bombs*) y se guardan en el volumen `archivos` con
  SHA-256, nombre UUID, solo lectura y paso del temporal al definitivo con `link`; nunca se
  sobrescriben (ADR-012). La huella se verifica antes de servir cada descarga, y la verificación
  semanal reporta alterados, faltantes y huérfanos (sin borrarlos). Caddy corta los cuerpos
  grandes en las rutas de adjuntos.
- **Código del expediente** (D4): correlativo anual en la misma transacción, tomado lo más tarde
  posible, sin huecos ni códigos repetidos.
- **Clave de consulta** (D5): 12 caracteres al azar; solo se guarda su hash Argon2id, que se
  calcula antes de abrir la transacción. `pino` censura la clave, el código de verificación y el
  token de envío.
- **Cargo** (D3): PDF generado a pedido con `@cantoo/pdf-lib`, con el texto normalizado a
  WinAnsi; incluye la clave solo si quien lo pide la entrega. Un fallo del PDF nunca impide el
  registro.
- **Verificación del correo** (D6, D8): código de 6 dígitos guardado con HMAC, token de envío de
  un solo uso, límites por IP y por correo, e idempotencia por `Idempotency-Key` (ADR-014).
- **Correo** (D7, D13): `nodemailer` + pg-boss, encolado en la misma transacción del registro y
  contenido cifrado con AES-256-GCM (AAD = id del envío), que se borra al terminar. Solo el
  rechazo del destinatario es definitivo; los errores de configuración SMTP se reintentan y
  alertan. Reintentos durante 12,3 a 18,2 h. Concurrencia del worker configurable
  (`NOTIFICACIONES_CONCURRENCIA`, D7). Mailpit solo en desarrollo y CI (ADR-013).
- **Fecha de presentación** (D9): regla configurable con dos modos (inicial `MISMA_FECHA`,
  pendiente de D-01), horario de atención y archivo de días no hábiles.

## Contexto técnico

**Lenguaje/versión**: TypeScript 5.x sobre Node.js 26 LTS (backend); TypeScript 5.x + React 19 +
Vite (frontend). Sin cambios respecto de 001 (ADR-008).

**Dependencias principales**:

- Las de 001: Express 5, `pg`, `node-pg-migrate`, `pg-boss`, `argon2`, `zod`, `helmet`,
  `express-rate-limit`, `pino`, `redis` y React Router.
- **Nuevas**, todas de software libre: `multer` 2, `file-type`, `@cantoo/pdf-lib` 2.x (versión
  exacta; bifurcación mantenida de `pdf-lib`, research D1), `yauzl` y `nodemailer` (research,
  tabla inicial).

**Almacenamiento**:

- PostgreSQL 18, con los esquemas nuevos `recepcion` y `notificaciones`, y una migración del
  esquema `historial` que solo cambia una restricción.
- Volumen `archivos` (`/datos`): `documentos/` y `temporal/`, junto al ancla del historial.
- Redis 8, sin cambios: caché del catálogo (ADR-006). El catálogo público usa los ofrecibles
  que ya están en caché.

**Pruebas**:

- Jest para las pruebas unitarias, de integración (Testcontainers con PostgreSQL, Redis y
  **Mailpit**) y de contrato.
- Jest + Testing Library para los componentes.
- Playwright contra Docker Compose con `docker-compose.pruebas.yml`.
- k6.

**Plataforma objetivo**: la misma de 001, un servidor propio con Docker Compose detrás de Caddy
(ADR-007, RC02). En producción **no** hay contenedores nuevos.

**Tipo de proyecto**: aplicación web (SPA + API REST `/api/v1`, ADR-009).

**Objetivos de rendimiento**:

- SC-008: con 30 personas presentando o registrando a la vez, el 95 % de las respuestas en
  2 s o menos sin contar la subida de archivos, y 0 % de errores.
- SC-002: registro presencial en 60 s o menos sin contar el escaneo.
- SC-007: el 95 % de los cargos en el correo en 5 minutos o menos.

**Restricciones**:

- Sin servicios en la nube ni CAPTCHA externo (D8).
- Supuesto: muchas personas pueden compartir una IP (CGNAT de los operadores móviles, D8); los
  límites por IP son holgados y la barrera principal son los límites por correo y por token.
- Requisito de despliegue **pendiente con el instituto**: cuenta SMTP exclusiva del sistema,
  sin copia en "Enviados" o con ese buzón restringido a TI (D13).
- Secretos solo en `.env` (se suman `SECRETO_VERIFICACION`, `CLAVE_CIFRADO_NOTIFICACIONES` y
  `SMTP_CLAVE`).
- Hora del servidor en America/Lima.
- Ningún documento ni evento modificable; Mesa de Partes no puede rechazar.
- Interfaz y mensajes en español.

**Escala/alcance**:

- La meta de AC06 son 180 000 expedientes en varios años, con búsquedas de 1 s o menos. La
  bandeja tiene un índice por canal, revisión y fecha.
- 14 rutas REST nuevas (7 públicas, incluido el aviso de finalidad de los datos, y 7 del personal).
- 7 pantallas: catálogo público, asistente de presentación, cargo, registro presencial,
  bandeja, detalle del expediente y cargo para imprimir.

## Verificación constitucional

*PUERTA: debe pasar antes de la Fase 0 y volver a verificarse después de la Fase 1.*

| Principio / sección | Cómo lo cumple el plan | Antes de la Fase 0 | Después de la Fase 1 |
|---|---|---|---|
| I. Trazabilidad total | Cada actuación genera su evento en la misma transacción (ADR-011): registro, documento, verificación solicitada (la confirmación va en el detalle del registro, como pide FR-027), consulta, descarga, revisión, reimpresión y cada envío. El administrado sin cuenta queda identificado por su documento (FR-028, D11). El envío del correo se encola en la misma transacción (D7) | ✅ | ✅ |
| II. Identidad del expediente | Código único e inmutable, sin huecos ni repetidos (D4, disparador). Los documentos nunca se sobrescriben: `link` que falla si el destino existe, permiso 0440, solo `INSERT` y un disparador contra `UPDATE` y `DELETE` (D2, ADR-012). Las condiciones quedan congeladas por id y por copia (FR-018) | ✅ | ✅ |
| III. Especificación primero | Todo sale de la spec aprobada y clarificada. Los valores no confirmados son **configurables** y figuran como pendientes de validación: el modo de la fecha de presentación (D-01), el horario, los feriados, los tamaños, el formato del código, los reintentos, los límites y la cuenta SMTP | ✅ | ✅ |
| IV. Protección de datos y seguridad | Validación de cada archivo por su contenido antes de aceptarlo, incluido el rechazo de PDF con contenido activo (D1). Clave de consulta con hash Argon2id, nunca legible (D5), censurada en los registros junto con el código y el token; contenido del correo cifrado con el id del envío como AAD y borrado (D13); la copia en "Enviados" de la cuenta SMTP queda como requisito de despliegue pendiente, no como algo que el sistema resuelva solo. Las rutas públicas ignoran la cookie del personal (D12). Límite de cuerpo en Caddy para los adjuntos (D10). El código de verificación se guarda con HMAC (D6). Datos mínimos con la finalidad informada (Ley 29733). Consultas y descargas auditadas (FR-020). Rutas del personal solo para el Operador; HTTPS; CSRF global | ✅ | ✅ |
| V. Legalidad del procedimiento | Ninguna ruta ni acción permite rechazar, devolver ni eliminar un ingreso (FR-012). Fecha y hora del servidor no editables. Cargo en todo ingreso. El voucher faltante en ventanilla no impide recibir. La observación queda para el área competente (004) | ✅ | ✅ |
| VI. Simplicidad operable | Sin contenedores nuevos en producción: Mailpit vive en `docker-compose.pruebas.yml` (ADR-013). Los documentos van al volumen que ya se respalda (ADR-012). Los workers corren en el proceso de la API. Los feriados se editan en un archivo de configuración | ✅ | ✅ |
| VII. Calidad verificable | Pruebas unitarias, de integración (con Mailpit real), de contrato, de componentes, E2E de las tres historias y k6 contra SC-008. Los supuestos de bibliotecas se comprueban con pruebas y no solo leyendo su código: el tiempo real de reintentos de pg-boss, la normalización WinAnsi del cargo y la cookie ignorada en las rutas públicas. CI con gitleaks; los secretos nuevos solo en `.env` | ✅ | ✅ |
| VIII. Arquitectura documentada y viva | ADR-012, ADR-013 y ADR-014 propuestas con el formato Decisión \| Driver \| Justificación \| Resultado y sus alternativas descartadas. C4 nivel 2 y nivel 3, componentes y patrones actualizados (ver más abajo) | ✅ | ✅ |
| Documentación de referencia | Respeta ADR-001 a ADR-011, el diseño interno de módulos (Recepción expone `obtenerResumen`, como espera Derivación) y los patrones (Adapter y cola para el correo; Repository; Facade). Los cambios a `docs/` se listan explícitamente | ✅ | ✅ |

**Resultado**: la puerta pasa sin violaciones. La tabla de seguimiento de complejidad queda
vacía.

**Revisión del 2026-12-02 (antes de `/speckit-tasks`)**: se aplicaron 12 correcciones
(FR-007 con contenido activo; `@cantoo/pdf-lib`; WinAnsi; huella antes de servir y huérfanos;
cookie en las rutas públicas; clasificación de errores SMTP y tiempo real de reintentos;
copia en "Enviados" y AAD; orden del registro; eventos de la verificación; censura en `pino`;
límite de Caddy; CGNAT). La verificación se volvió a pasar y sigue sin violaciones.

## Actualización de `docs/` en este plan

Este plan modifica `docs/` **solo** en estos puntos:

| Documento | Cambio | Motivo |
|---|---|---|
| `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` | Se **agregan** ADR-012 (almacenamiento de documentos de escritura única), ADR-013 (correo por SMTP y servidor de correo de pruebas solo en desarrollo y CI; en la revisión se precisó: solo el rechazo del destinatario es definitivo, reintentos de 12 a 18 h, AAD y requisito de la cuenta SMTP) y ADR-014 (acceso público sin cuenta con verificación del correo y token de envío). No se modifican ADR-001 a ADR-011 | Son decisiones arquitectónicas (research D2, D6–D8) |
| `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md` | **Almacenamiento de archivos**: se precisan las áreas `documentos/` y `temporal/`. Se agrega una nota: Mailpit solo existe en desarrollo y CI, nunca en producción. En **Seguridad entre contenedores**: el portal público sin sesión usa la verificación del correo y el token de envío | Reflejar ADR-012, ADR-013 y ADR-014 |
| `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md` | Relaciones nuevas: Recepción → Administración (catálogo y condición ofrecible) y Notificaciones → Historial (resultado de cada envío). Se aclara que Recepción → Notificaciones es "llamada en memoria + cola en la misma transacción" | Las relaciones nuevas de esta funcionalidad |
| `docs/02-arquitectura-software/componentes-arquitectonicos.md` | La fila de Recepción agrega su relación con Administración (consulta del catálogo) | Igual que en el C4 nivel 3 |
| `docs/03-diseño-de-software/patrones-de-diseño.md` | El Adapter de correo pasa de "librería por definir en el plan" a `nodemailer`. Se precisan los archivos de la cola de trabajos (`programar-envio.use-case.ts`, `enviar-correo.worker.ts`) y del puerto y el adaptador (`envio-correo.port.ts`, `correo-smtp.adapter.ts`) | El documento dejaba la librería al plan |
| `img/componentes-arquitectonicos.drawio.svg` (lo incrustan Nivel 3 y componentes) | Se **regenera** fuera de este flujo con las relaciones nuevas del texto: Recepción → Administración (catálogo y condición ofrecible), Notificaciones → Historial (resultado de cada envío) y el rótulo de Recepción → Notificaciones "Envía el código de verificación y el cargo" | El diagrama debe coincidir con el texto que lo incrusta (Principio VIII; hallazgo C2 de `docs/05-evidencias/reportes/002-analyze-pasada-1.md`) |
| `img/nivel2-contenedores.drawio.svg` (lo incrusta Nivel 2) | Se **regenera** fuera de este flujo: se quita la nota "El worker de notificaciones corre dentro del proceso de la API Backend [PENDIENTE: se confirma en el plan]", que ya está resuelta (corre en el proceso de la API, ADR-005, research D7); opcionalmente, el almacenamiento rotula sus áreas `documentos/` y `temporal/`. Mailpit **no** se dibuja, porque no es parte de producción | Hallazgo C4 de la pasada 1 del análisis |

No cambian el estilo, los contenedores de producción ni el diseño interno: Recepción y
Notificaciones ya figuran en el C4 nivel 3.

## Estructura del proyecto

### Documentación (esta funcionalidad)

```text
specs/002-recepcion-expedientes/
├── spec.md                    # Especificación aprobada y clarificada
├── plan.md                    # Este archivo
├── research.md                # Fase 0: decisiones D1–D13
├── data-model.md              # Fase 1: esquemas recepcion y notificaciones; cambios en historial
├── quickstart.md              # Fase 1: guía de validación
├── contracts/
│   ├── openapi.yaml           # Fase 1: 14 rutas nuevas (/publico/*, /recepcion/*)
│   └── api-publica-modulos.md # Fase 1: index.ts de Recepción y Notificaciones; cambios en Administración e Historial
├── checklists/
│   └── requirements.md
└── tasks.md                   # Fase 2 (/speckit-tasks; no la crea este comando)
```

### Código fuente (cambios sobre lo construido en 001)

```text
.
├── Caddyfile                    # + request_body max_size en /api/v1/publico/adjuntos y /api/v1/recepcion/adjuntos (D10)
├── docker-compose.yml           # backend: variables nuevas (SMTP_*, límites, modo de fecha…); caddy: ADJUNTO_MAXIMO_CUERPO; sin servicios nuevos
├── docker-compose.pruebas.yml   # NUEVO: servicio mailpit + SMTP_SERVIDOR=mailpit (solo desarrollo, E2E y CI)
├── .env.example                 # + SECRETO_VERIFICACION=, CLAVE_CIFRADO_NOTIFICACIONES=, SMTP_*=
├── .github/workflows/ci.yml     # E2E y k6 con docker-compose.pruebas.yml
├── perf/
│   ├── .env.k6                  # + RATE_LIMIT_PUBLICO_* elevados
│   ├── presentacion-virtual.k6.js   # NUEVO (SC-008)
│   └── registro-presencial.k6.js    # NUEVO (SC-008)
├── e2e/
│   ├── soporte/correo.ts            # NUEVO: lee los mensajes en la API de Mailpit
│   ├── presentacion-virtual.spec.ts # NUEVO
│   ├── registro-presencial.spec.ts  # NUEVO
│   └── bandeja-virtual.spec.ts      # NUEVO
├── backend/
│   ├── config/dias-no-habiles.txt   # NUEVO (research D9)
│   ├── config/aviso-finalidad-datos.txt   # NUEVO: texto provisional, PENDIENTE DE VALIDACIÓN INSTITUCIONAL (FR-019, research D12)
│   ├── migrations/
│   │   ├── 005_historial-actor-administrado.sql   # solo la restricción de actor_tipo
│   │   ├── 006_recepcion.sql                      # expediente, administrado, documento, correlativo, temporales; permisos y disparadores
│   │   └── 007_notificaciones.sql                 # envio; permisos
│   ├── scripts/
│   │   ├── verificar-documentos.ts                # NUEVO (FR-009)
│   │   └── sembrar-usuarios-perf.ts               # ya existe; los 30 operadores sirven para k6
│   ├── src/
│   │   ├── aplicacion.ts            # compone Notificaciones y Recepción; monta /publico antes de autenticación
│   │   ├── main.ts                  # registrarTareas() de los módulos nuevos
│   │   ├── shared/
│   │   │   ├── config.ts            # variables nuevas (zod), con la salvaguarda de Mailpit en producción
│   │   │   └── http/app.ts          # RUTAS_REDACTADAS + x-token-envio, idempotency-key, claveConsulta, codigoVerificacion, tokenEnvio (D5)
│   │   └── modules/
│   │       ├── administracion/      # + catalogo.condicionOfrecible() en index.ts (sin caché, FOR SHARE)
│   │       ├── historial/           # + actor ADMINISTRADO, entidades y acciones nuevas (research D11)
│   │       ├── notificaciones/      # NUEVO
│   │       │   ├── domain/
│   │       │   │   ├── envio.ts · mensaje-correo.ts
│   │       │   │   ├── clasificar-error-smtp.ts           # DESTINATARIO | CONFIGURACION | TEMPORAL (D7)
│   │       │   │   ├── intervalo-reintentos.ts            # tiempo total de reintentos según la configuración (D7)
│   │       │   │   ├── envio.repository.ts · envio-correo.port.ts · cifrador.port.ts
│   │       │   │   └── cola-envios.port.ts · registro-historial.port.ts
│   │       │   ├── application/
│   │       │   │   ├── programar-envio.use-case.ts · enviar-correo.use-case.ts
│   │       │   │   └── reenviar.use-case.ts · consultar-envios.use-case.ts
│   │       │   ├── infrastructure/
│   │       │   │   ├── postgres-envio.repository.ts
│   │       │   │   ├── correo-smtp.adapter.ts           # nodemailer (ADR-005, ADR-013)
│   │       │   │   ├── aes-gcm.cifrador.ts               # AAD = id del envío (D13)
│   │       │   │   ├── pgboss-cola-envios.ts             # send() con db = cliente de la UoW
│   │       │   │   ├── enviar-correo.worker.ts
│   │       │   │   └── historial.adapter.ts
│   │       │   ├── notificaciones.module.ts
│   │       │   └── index.ts
│   │       └── recepcion/           # NUEVO
│   │           ├── domain/
│   │           │   ├── expediente.ts · administrado.ts · documento.ts
│   │           │   ├── codigo-expediente.ts              # formato configurable (D4)
│   │           │   ├── clave-consulta.ts                 # generación y formato (D5)
│   │           │   ├── fecha-presentacion.ts             # CalculadoraFechaPresentacion (D9)
│   │           │   ├── verificacion-correo.ts            # vigencia, intentos, token (D6)
│   │           │   ├── reglas-adjuntos.ts                # voucher, tamaño total, huellas repetidas (D10)
│   │           │   ├── expediente.repository.ts · verificacion.repository.ts · adjunto.repository.ts
│   │           │   ├── almacen-documentos.port.ts · validador-documento.port.ts
│   │           │   ├── calendario.port.ts · catalogo.port.ts · notificador.port.ts
│   │           │   └── registro-historial.port.ts · hash-clave.port.ts
│   │           ├── application/
│   │           │   ├── solicitar-codigo.use-case.ts · confirmar-codigo.use-case.ts
│   │           │   ├── subir-adjunto.use-case.ts
│   │           │   ├── presentar-virtual.use-case.ts · registrar-presencial.use-case.ts
│   │           │   ├── registrar-expediente.ts           # pasos comunes a los dos canales
│   │           │   ├── consultar-bandeja.use-case.ts · consultar-expediente.use-case.ts
│   │           │   ├── descargar-documento.use-case.ts · marcar-revisado.use-case.ts
│   │           │   ├── generar-cargo.use-case.ts · reenviar-cargo.use-case.ts
│   │           │   ├── limpiar-temporales.use-case.ts · verificar-documentos.use-case.ts
│   │           │   └── *.command.ts
│   │           ├── infrastructure/
│   │           │   ├── postgres-expediente.repository.ts   # correlativo en la misma transacción
│   │           │   ├── postgres-verificacion.repository.ts · postgres-adjunto.repository.ts
│   │           │   ├── volumen-almacen-documentos.ts       # link, 0440, SHA-256 (ADR-012)
│   │           │   ├── validador-documento.ts              # file-type, @cantoo/pdf-lib, yauzl; contenido activo (D1)
│   │           │   ├── cargo-pdf.ts                        # @cantoo/pdf-lib (D3)
│   │           │   ├── win-ansi.ts                         # normaliza el texto del cargo (D3)
│   │           │   ├── plantillas-correo.ts                # CODIGO_VERIFICACION, CARGO_RECEPCION
│   │           │   ├── archivo-calendario.ts               # horario + dias-no-habiles.txt
│   │           │   ├── argon2-hash-clave.ts
│   │           │   ├── catalogo.adapter.ts · notificaciones.adapter.ts · historial.adapter.ts
│   │           │   └── pgboss-tareas.ts                    # limpieza y verificación de documentos
│   │           ├── presentation/
│   │           │   ├── publico.controller.ts · publico.routes.ts · publico.schema.ts
│   │           │   ├── recepcion.controller.ts · recepcion.routes.ts · recepcion.schema.ts
│   │           │   ├── subida.middleware.ts                # multer: un archivo al temporal
│   │           │   └── limites.middleware.ts               # express-rate-limit (FR-022)
│   │           ├── recepcion.module.ts
│   │           └── index.ts
│   └── tests/
│       ├── unit/recepcion/ · unit/notificaciones/
│       ├── integration/recepcion/ · integration/notificaciones/   # + soporte/correo.ts (Mailpit)
│       ├── contract/publico.contract.test.ts · contract/recepcion.contract.test.ts
│       └── fixtures/archivos/fabrica.ts   # genera EN MEMORIA (sin binarios en el repositorio): PDF válido, con contraseña, dañado, con JavaScript (también /J#61vaScript y en object stream), con /Launch, con archivo incrustado, con formulario sin JS; ZIP válido, cifrado, anidado, con PDF con JS, zip bomb; ejecutable renombrado
└── frontend/
    └── src/
        ├── api/publico.ts · api/recepcion.ts
        ├── paginas/
        │   ├── InicioSesion.tsx                    # + enlace al portal
        │   ├── tramites/ (Catalogo, Presentar, CargoPresentado)
        │   └── recepcion/ (RegistroPresencial, Bandeja, DetalleExpediente)
        └── componentes/ (SubidaAdjuntos, DatosAdministrado, VerificacionCorreo, VistaCargo)
```

**Decisión de estructura**: se siguen `diseño-interno-de-modulos.md` y la estructura de 001:
`<modulo>.module.ts` + `index.ts` y las capas `domain`, `application`, `infrastructure` y
`presentation`. Las reglas de dependency-cruiser de 001 se aplican sin cambios a los módulos
nuevos:

- `dominio-puro` también prohíbe en el dominio `multer`, `file-type`, `@cantoo/pdf-lib`, `yauzl`,
  `nodemailer` y `node:fs`;
- `modulos-por-index` impide que Recepción entre en Notificaciones, Administración o Historial
  por otro camino que su `index.ts`;
- `sin-ciclos` comprueba que Notificaciones nunca dependa de Recepción (research D13).

### Docker Compose, configuración y CI

**`docker-compose.yml`** (producción):

- Sin servicios nuevos.
- El backend recibe con la forma `${VAR:-valor}` estas variables:

  | Grupo | Variables y valores iniciales |
  |---|---|
  | Correo | `SMTP_SERVIDOR`, `SMTP_PUERTO=587`, `SMTP_SEGURO=false`, `SMTP_USUARIO`, `SMTP_CLAVE`, `CORREO_REMITENTE` |
  | Notificaciones | `NOTIFICACION_REINTENTOS=7`, `NOTIFICACION_ESPERA_SEGUNDOS=360`, `NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS=21600` (total de 12,3 a 18,2 h, D7), `NOTIFICACIONES_CONCURRENCIA=3` (envíos simultáneos del worker; el sondeo no es despreciable bajo carga: ~0,5 correos/s medidos con concurrencia 1, D7) |
  | Verificación del correo | `VERIFICACION_CODIGO_MINUTOS=10`, `VERIFICACION_INTENTOS=5`, `TOKEN_ENVIO_MINUTOS=60` |
  | Adjuntos | `ADJUNTO_MAXIMO_MB=10`, `ADJUNTO_MAXIMO_CUERPO=11MB` (servicio `caddy`),  `ENVIO_MAXIMO_MB=30`, `ZIP_DESCOMPRIMIDO_MAXIMO_MB=50`, `ZIP_ARCHIVOS_MAXIMO=50`, `ADJUNTO_TEMPORAL_HORAS=2` |
  | Código y fecha | `CODIGO_EXPEDIENTE_FORMATO=EXP-{AAAA}-{NNNNNN}`, `FECHA_PRESENTACION_MODO=MISMA_FECHA`, `HORARIO_ATENCION_DIAS=1-5`, `HORARIO_ATENCION_INICIO=08:00`, `HORARIO_ATENCION_FIN=16:00` |
  | Límites (FR-022) | Por hora: `RATE_LIMIT_PUBLICO_CODIGOS_IP=10`, `RATE_LIMIT_PUBLICO_CODIGOS_CORREO=3`, `RATE_LIMIT_PUBLICO_ADJUNTOS_IP=60`, `RATE_LIMIT_PUBLICO_ENVIOS_IP=10`, `RATE_LIMIT_PUBLICO_CARGO_IP=20`; cada 15 minutos: `RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP=30`; por token de envío: `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN=20` (research D8; las ventanas son fijas, lo configurable es el máximo) |
  | Aviso de datos (FR-019) | `AVISO_DATOS_RUTA=/app/config/aviso-finalidad-datos.txt`, `AVISO_DATOS_VALIDADO=false` (pasa a `true` cuando el instituto valide el texto) |
  | Documentos | `DOCUMENTOS_VERIFICACION_CRON=0 3 * * 0` |
  | Secretos | `SECRETO_VERIFICACION`, `CLAVE_CIFRADO_NOTIFICACIONES` (obligatorios: `${VAR:?…}`) |

**`docker-compose.pruebas.yml`** (nuevo; **solo** desarrollo, E2E y CI, ADR-013):

- servicio `mailpit` (`axllent/mailpit`), con los puertos 1025 (SMTP) y 8025 (API y web);
- en el backend, `SMTP_SERVIDOR=mailpit`, `SMTP_PUERTO=1025` y `SMTP_SEGURO=false`.

Si `NODE_ENV=production` y `SMTP_SERVIDOR=mailpit`, el backend no arranca y lo informa en el log.

**`.github/workflows/ci.yml`**:

- el job `e2e` levanta el sistema con los dos archivos de Compose;
- el job `rendimiento` también, y ejecuta los cuatro scripts de k6 (los dos de 001 y los dos
  nuevos);
- los jobs de integración usan Testcontainers con Mailpit;
- gitleaks sigue en cada push.

**`Caddyfile`** (raíz): un *matcher* `@adjuntos` para las dos rutas de adjuntos con
`request_body { max_size {$ADJUNTO_MAXIMO_CUERPO:11MB} }` (research D10). Las demás rutas no
cambian.

**README** (personal de TI): se documentan los secretos nuevos; la cuenta SMTP pendiente y su
**requisito de despliegue** (exclusiva del sistema, sin copia en "Enviados" o con acceso
restringido a TI, D13); el tiempo total de reintentos; que `ADJUNTO_MAXIMO_CUERPO` acompaña a
`ADJUNTO_MAXIMO_MB`; que la verificación de documentos reporta huérfanos y no los borra; el
archivo de días no hábiles, y que `documentos/` va dentro del volumen `archivos`, que ya se
respalda.

## Estrategia de pruebas

| Nivel | Qué cubre | Herramienta |
|---|---|---|
| Unitarias (dominio y casos de uso) | Formato del código (`{AAAA}`, `{N…}`); fecha de presentación en los dos modos (15:59, 16:00, viernes 23:00, feriado + fin de semana); verificación del correo (vigencia, 5 intentos, token de un solo uso); reglas de adjuntos (voucher obligatorio si hay costo en el canal virtual, `sin_voucher` en el presencial, tamaño total, huella repetida); clave de consulta (alfabeto, formato, comparación sin guiones ni mayúsculas); expediente del catálogo o fuera del catálogo; ninguna operación de rechazo; estados del envío y `clasificarErrorSmtp` (rechazo del destinatario → FALLIDO; `EAUTH`, 535, `ECONNECTION`, `ETIMEDOUT` → reintento con alerta; 4xx y 554 en `DATA` → reintento); intervalo total de reintentos calculado desde la configuración; plantillas (escapado del HTML); `aWinAnsi` con `"Łódź Ğüneş 中文 😀 Ñandú"` y un cargo generado con esos datos que no lanza; registro que termina bien aunque el generador del PDF falle (correo sin adjunto, `cargoPdf: NO_GENERADO`); AES-GCM que falla al descifrar con otro id como AAD; censura de `pino` (ningún valor de `x-token-envio`, `claveConsulta`, `codigoVerificacion` ni `tokenEnvio` en la salida); orden del registro (Argon2 antes de abrir la transacción, correlativo después de las validaciones) | Jest con repositorios y puertos en memoria |
| Validación de archivos | Contra fixtures reales: PDF válido, PDF con contraseña, PDF dañado, PDF con JavaScript (`/OpenAction`), con `/Launch`, con archivo incrustado → `PDF_CONTENIDO_ACTIVO`; PDF con formulario sin JavaScript → aceptado; ZIP con un PDF con JavaScript → `PDF_CONTENIDO_ACTIVO` con la entrada; ejecutable renombrado, ZIP válido, ZIP cifrado, ZIP con un ZIP dentro, ZIP con un archivo no PDF y zip bomb (10 KB que se expanden a 1 GB): cada uno con su motivo | Jest (integración liviana, sin base) |
| Integración | Migraciones, permisos y disparadores (sin `UPDATE` ni `DELETE` sobre documentos y expedientes); correlativo con 20 registros simultáneos sin huecos ni repetidos, y un registro fallido que no consume número; `link` que falla si el destino existe; reversión que no deja ni el expediente, ni el documento, ni el envío, ni el trabajo de pg-boss; envío real a Mailpit con el PDF adjunto; reintento con Mailpit detenido; rechazo del destinatario en `RCPT TO` → FALLIDO al primer intento; credenciales SMTP erróneas → sigue PENDIENTE, reintenta y alerta; **tiempo real de reintentos de pg-boss** (`retryDelay` 1 s, 4 reintentos: cada espera entre 2ⁿ⁻¹ y 2ⁿ s, total entre 15 y 30 s más el sondeo, research D7); contenido cifrado borrado al terminar; condición congelada tras cambiar el catálogo; tipo desactivado durante el envío → 409; idempotencia; límites (429); limpieza de temporales; verificación de documentos con un archivo alterado, uno faltante y uno huérfano (que se reporta y sigue en el disco); descarga de un documento alterado → 500 sin enviar ningún byte; **cookie válida de un operador en las rutas `/publico/*`**: el expediente es VIRTUAL y ningún evento tiene actor `USUARIO` (research D12); eventos con su actor (FR-028) sin la clave; la cadena del historial sigue verificando CORRECTA | Jest + Testcontainers (PostgreSQL 18, Redis 8, Mailpit) |
| Contrato | Las 14 rutas nuevas, incluidos los `multipart`, las respuestas `application/pdf` y el campo `codigoVerificacion` | Jest + supertest + Ajv 2020 (soporte de 001) |
| Proxy | Con el sistema de Compose, un `POST /api/v1/publico/adjuntos` de 12 MB recibe 413 de Caddy sin llegar al backend | Playwright (petición de API) o `curl` en la CI |
| Componentes | Catálogo público; asistente (pasos, código incorrecto, conservar los datos y los archivos, voucher obligatorio, mensajes por motivo de rechazo); cargo con la clave y aviso de guardarla; registro presencial (sin correo, sin voucher, fuera del catálogo con entidad); bandeja (orden, filtros, revisado, sin acción de rechazo) | Jest + Testing Library |
| End-to-end | Presentación virtual (gratuito y con voucher, código leído en Mailpit, correo con el cargo); registro presencial (cargo con clave, reimpresión sin clave, sin voucher); bandeja (pendientes, descargar, revisar, acceso denegado a otro rol) | Playwright + Mailpit |
| Rendimiento | `presentacion-virtual.k6.js` (30 usuarios virtuales: catálogo, código, confirmación, subida de un PDF de 200 KB, envío) y `registro-presencial.k6.js` (30 operadores de `sembrar-perf`); umbral `http_req_duration{subida:no}` con p(95) ≤ 2 s y 0 % de errores (SC-008) | k6 |

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| El correlativo y el bloqueo del historial serializan los registros en temporada alta | Son pasos cortos al final de la transacción; la validación de archivos y Argon2 de la clave van **antes**, fuera de la transacción. Se mide con k6 (SC-008); si p95 > 2 s, se evalúa un correlativo por lotes o una cadena por entidad mediante una ADR |
| Sin antivirus, un PDF malicioso válido llega al personal | Solo se admiten PDF validados y sin contenido activo (JavaScript, `/Launch`, archivos incrustados) y ZIP con esos PDF; las descargas van con `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`. Un antivirus (ClamAV) sería un contenedor nuevo y exigiría una ADR (Principio VI); queda como mejora |
| La cuenta SMTP institucional aún no existe | Mailpit en desarrollo; en producción, los envíos quedan PENDIENTE o FALLIDO hasta configurarla, y se reenvían (FR-024). El registro nunca depende del correo |
| Rebotes asíncronos (el aviso llega después, por correo) no se detectan | Los rechazos del destinatario en línea (`RCPT TO`) sí se detectan; el operador ve el estado y puede reenviar. Procesar un buzón de rebotes queda fuera del alcance |
| Una cuenta SMTP mal configurada (clave vencida, servidor caído) haría fallar todos los envíos | Los errores de autenticación y conexión no son definitivos: se reintentan 12,3 a 18,2 h y generan una alerta en el log y en el historial (`causa: CONFIGURACION`), visible en el detalle del expediente. Si se agotan, el operador reenvía |
| **La cuenta SMTP guarda una copia del primer correo, con la clave de consulta, en "Enviados"** | Fuera del control del sistema. **Requisito de despliegue, PENDIENTE con el instituto**: cuenta exclusiva del sistema, sin copia en "Enviados" o con ese buzón restringido a TI y borrado periódico (research D13). Figura en el README y en la checklist de despliegue |
| `@cantoo/pdf-lib` es una bifurcación mantenida por una sola empresa y suma dependencias (`culori`, `fflate`, `node-html-better-parser`) | Versión exacta, `npm audit` en la CI, uso solo detrás de `ValidadorDocumento` y `GeneradorCargo`; cualquier excepción de la biblioteca es `PDF_ILEGIBLE`. Salidas: volver a `pdf-lib` (misma API) o `pdfjs-dist` para validar (research D1) |
| Un nombre o un asunto con caracteres fuera de WinAnsi rompería el cargo PDF | `aWinAnsi` antes de dibujar, con reemplazo por `?`; el registro nunca falla por el cargo (research D3) |
| Muchas personas comparten una IP (CGNAT móvil, la red del instituto, una cabina) y reciben 429 | Supuesto registrado: límites por IP holgados y configurables; la barrera principal son los límites por correo y por token. Si hay rechazos legítimos, se suben `RATE_LIMIT_PUBLICO_*` sin cambiar código (research D8) |
| Archivos huérfanos en el volumen (un enlace que no se pudo borrar tras una reversión, o una manipulación) | La verificación semanal y el comando los reportan sin borrarlos; TI decide (research D2) |
| Si se pierden `SECRETO_VERIFICACION` o `CLAVE_CIFRADO_NOTIFICACIONES`, fallan los códigos vigentes y los envíos pendientes | Los dos se generan en la instalación y se guardan con `.env`, junto a los respaldos (README). Perderlos solo afecta lo pendiente en ese momento |
| El disco se llena de temporales por abuso | Hace falta un correo verificado para subir; hay límites por IP y por token, y una limpieza cada 30 min |
| El instituto confirma otra regla D-01 | Se cambia `FECHA_PRESENTACION_MODO` sin tocar el código; los expedientes anteriores conservan su fecha y su regla |
| Clave perdida por el administrado | Fuera del alcance (005). El cargo y el correo avisan que debe guardarla |

## Seguimiento de complejidad

> No hay violaciones de la constitución que justificar.

| Violación | Por qué se necesita | Alternativa más simple descartada porque |
|---|---|---|
| — | — | — |
