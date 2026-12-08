---
description: "Lista de tareas de la funcionalidad 002-recepcion-expedientes"
---

# Tareas: Recepción y registro de expedientes

**Entrada**: documentos de diseño de `specs/002-recepcion-expedientes/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)).

**Pruebas**: se incluyen por pedido expreso. En cada fase, **las pruebas se escriben primero y
deben fallar** antes de implementar.

**Organización**: preparación, base común y una fase por historia de usuario de la spec, en su
orden de prioridad (US1 y US2 son P1; US3 es P2). Cada fase termina en un **punto de control**
que se valida antes de pasar a la siguiente.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos y sin dependencias pendientes).
- **[USn]**: historia de usuario de la spec (US1 = Historia 1, US2 = Historia 2, US3 =
  Historia 3).
- **Hn-Ek**: escenario de aceptación *k* de la historia *n* de la spec. **QS-n**: escenario *n*
  de la tabla del [quickstart](quickstart.md).
- **Dn**: decisión *n* de [research.md](research.md).
- Rutas del backend relativas a `backend/`; del frontend, a `frontend/`; las demás, a la raíz.
- **Citas al modelo**: `data-model.md › entidad.campo` remite a la definición canónica del campo
  (tipo, longitud, enumeración, restricciones). La tarea no repite esas reglas.
- Las pruebas de integración usan Testcontainers (PostgreSQL 18, Redis 8 y Mailpit), como en
  001.
- **IDs estables**: los IDs no se renumeran. Las tareas agregadas tras la pasada 1 del análisis
  (`docs/05-evidencias/reportes/002-analyze-pasada-1.md`) van de T117 en adelante y se ubican en
  la fase donde se ejecutan.

---

## Fase 1: Preparación (infraestructura compartida)

**Propósito**: dependencias, configuración, Mailpit para pruebas, secretos de prueba en la CI,
datos de prueba y migraciones (plan, "Estructura del proyecto" y "Docker Compose,
configuración y CI").

- [X] T001 Instalar con versión **exacta** (`npm install --save-exact`, sin `^`) las dependencias nuevas del backend: `multer@2`, `file-type`, `@cantoo/pdf-lib@2.11.1` (research D1), `yauzl` y `nodemailer`; de desarrollo, `@types/multer`, `@types/yauzl` y `testcontainers` (`nodemailer` 10 ya trae sus tipos; `@types/nodemailer` 8 no corresponde a esa versión y no se instala) (para `GenericContainer`); agregar el script `verificar-documentos`, en `backend/package.json` y `backend/package-lock.json`
- [X] T002 [P] Agregar las variables nuevas del plan **sin valores secretos**: `SECRETO_VERIFICACION=`, `CLAVE_CIFRADO_NOTIFICACIONES=`, `SMTP_SERVIDOR=`, `SMTP_PUERTO=587`, `SMTP_SEGURO=false`, `SMTP_USUARIO=`, `SMTP_CLAVE=`, `CORREO_REMITENTE=`, `NOTIFICACION_REINTENTOS=7`, `NOTIFICACION_ESPERA_SEGUNDOS=360`, `NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS=21600`, `VERIFICACION_CODIGO_MINUTOS=10`, `VERIFICACION_INTENTOS=5`, `TOKEN_ENVIO_MINUTOS=60`, `ADJUNTO_MAXIMO_MB=10`, `ADJUNTO_MAXIMO_CUERPO=11MB`, `ENVIO_MAXIMO_MB=30`, `ZIP_DESCOMPRIMIDO_MAXIMO_MB=50`, `ZIP_ARCHIVOS_MAXIMO=50`, `ADJUNTO_TEMPORAL_HORAS=2`, `CODIGO_EXPEDIENTE_FORMATO=EXP-{AAAA}-{NNNNNN}`, `FECHA_PRESENTACION_MODO=MISMA_FECHA`, `HORARIO_ATENCION_DIAS=1-5`, `HORARIO_ATENCION_INICIO=08:00`, `HORARIO_ATENCION_FIN=16:00`, `RATE_LIMIT_PUBLICO_CODIGOS_IP=10`, `RATE_LIMIT_PUBLICO_CODIGOS_CORREO=3`, `RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP=30`, `RATE_LIMIT_PUBLICO_ADJUNTOS_IP=60`, `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN=20`, `RATE_LIMIT_PUBLICO_ENVIOS_IP=10`, `RATE_LIMIT_PUBLICO_CARGO_IP=20`, `AVISO_DATOS_RUTA=/app/config/aviso-finalidad-datos.txt`, `AVISO_DATOS_VALIDADO=false`, `DOCUMENTOS_VERIFICACION_CRON=0 3 * * 0`, con un comentario que indique cómo generar los dos secretos (`openssl rand -base64 32`) y que `ADJUNTO_MAXIMO_CUERPO` acompaña a `ADJUNTO_MAXIMO_MB`; cada grupo que la spec deja pendiente lleva el comentario `# Valor inicial PENDIENTE DE VALIDACIÓN por el instituto`: tamaños y límites del ZIP, formato del código, modo de la fecha de presentación (con la referencia a D-01), horario de atención, vigencia e intentos del código, reintentos del correo, límites del formulario público, cuenta SMTP y aviso de datos (Principio III), en `.env.example`
- [X] T003 [P] Pasar al backend **cada** variable de T002 con la forma `${VAR:-valor}` y los dos secretos con `${VAR:?…}` (obligatorios); pasar `ADJUNTO_MAXIMO_CUERPO: ${ADJUNTO_MAXIMO_CUERPO:-11MB}` al servicio `caddy`; sin servicios nuevos (Principio VI), en `docker-compose.yml`
- [X] T004 [P] Crear el archivo de Compose **solo para desarrollo, E2E y CI** con el servicio `mailpit` (`axllent/mailpit` con versión fija; 1025 SMTP y 8025 API/web, publicado solo en `127.0.0.1`) y, en el backend, `SMTP_SERVIDOR=mailpit`, `SMTP_PUERTO=1025`, `SMTP_SEGURO=false` (research D7, ADR-013), en `docker-compose.pruebas.yml`
- [X] T005 [P] Actualizar la CI: en los jobs `e2e` y `rendimiento`, generar `SECRETO_VERIFICACION` y `CLAVE_CIFRADO_NOTIFICACIONES` con `openssl rand -base64 32` en el `.env` de la ejecución (como los secretos de 001) y levantar el sistema con `-f docker-compose.yml -f docker-compose.pruebas.yml`; en el job `calidad`, agregar `npm audit --omit=dev --audit-level=high` del backend (mitigación del riesgo de `@cantoo/pdf-lib`, research D1), en `.github/workflows/ci.yml`
- [X] T006 [P] Crear el archivo de días no hábiles con el formato `AAAA-MM-DD motivo` (una fecha por línea, `#` para comentarios) y los feriados nacionales conocidos de 2026 y 2027, marcado como pendiente de validación por el instituto (research D9), en `backend/config/dias-no-habiles.txt`
- [X] T117 [P] Crear el archivo del aviso de finalidad del tratamiento de los datos con un texto **provisional** que empieza con "PENDIENTE DE VALIDACIÓN INSTITUCIONAL" y solo enumera, sin redacción legal definitiva, los elementos que el instituto debe completar (responsable del banco de datos, finalidad, plazo de conservación y cómo ejercer los derechos ARCO); un comentario indica que el instituto lo reemplaza y luego pone `AVISO_DATOS_VALIDADO=true` (FR-019, research D12), en `backend/config/aviso-finalidad-datos.txt`
- [X] T007 [P] Fusionar las rutas, los parámetros y los esquemas de `specs/002-recepcion-expedientes/contracts/openapi.yaml` en el contrato del backend, sin cambiar los de 001, y comprobar que `npx @redocly/cli lint` no da errores, en `backend/openapi/openapi.yaml`
- [X] T008 [P] Ampliar la regla `dominio-puro` para que el dominio no importe `multer`, `file-type`, `@cantoo/pdf-lib`, `yauzl`, `nodemailer` ni `node:fs` (plan, "Decisión de estructura"), en `backend/.dependency-cruiser.cjs`
- [X] T009 [P] Crear el soporte de pruebas de correo: `iniciarMailpit(opciones)` con `GenericContainer` (misma imagen y versión que T004; opciones para `MP_SMTP_AUTH` y `MP_SMTP_ALLOWED_RECIPIENTS`), `esperarMensaje(destinatario, filtro)`, `adjuntosDe(mensaje)` y `borrarMensajes()` sobre la API HTTP de Mailpit, en `backend/tests/integration/soporte/correo.ts`
- [X] T010 [P] Crear el soporte de correo de las end-to-end: `leerCodigo(correo)` y `leerCargo(correo)` (PDF adjunto) sobre `http://localhost:8025/api/v1/`, en `e2e/soporte/correo.ts`
- [X] T011 [P] Crear la fábrica de archivos de prueba, generados **en memoria** (sin binarios en el repositorio): PDF válido de una página; PDF dañado; PDF con `/Encrypt` en el tráiler; PDF con `/OpenAction` y `/JS`; PDF con el nombre escapado `/J#61vaScript` y `/J#53`; PDF con la acción `/S /Launch`; PDF con `/EmbeddedFiles` y un `/Filespec` con `/EF`; PDF con JavaScript **dentro de un *object stream*** (armado a mano con `/ObjStm` FlateDecode y tabla `/XRef` en stream, porque `@cantoo/pdf-lib` 2.11.1 no escribe object streams); PDF con un formulario (`/AcroForm`) sin JavaScript; ejecutable renombrado (`MZ…`); ZIP válido con dos PDF; ZIP cifrado (bit 0 de las banderas); ZIP con un ZIP dentro; ZIP con un `.txt`; ZIP con un PDF con JavaScript; *zip bomb* de ~1 MB que se expande a 1 GB (razón ~1030:1, el máximo de deflate; queda por debajo de los 10 MB por archivo para que la detenga el conteo de bytes y no el tamaño), en una variante con los tamaños reales y otra que **declara tamaños falsos** (1 KB) en la cabecera; ZIP con 51 entradas, en `backend/tests/fixtures/archivos/fabrica.ts`

### Migraciones (prueba primero; debe fallar)

- [X] T012 Prueba de integración de las migraciones de 002 (debe fallar antes de T013 a T015): `historial.evento` acepta `actor_tipo = ADMINISTRADO` y los eventos de 001 conservan su huella; los `CHECK` de `expediente` (catálogo o fuera de él, revisión solo virtual, `sin_voucher` solo presencial) y de `administrado` (`correo` obligatorio en virtual, `razon_social` con `ruc`); `UNIQUE` de `expediente.codigo`, `expediente.clave_idempotencia`, (`anio`, `correlativo`), `administrado.expediente_id`, (`documento.expediente_id`, `documento.sha256`) y `verificacion_correo.token_hash`; con el rol `app_mesa_partes`: `UPDATE` de `expediente.codigo` y de cualquier columna salvo `revisado_en` y `revisado_por` falla, `UPDATE` y `DELETE` sobre `documento` y `administrado` fallan, `DELETE` solo funciona en `adjunto_temporal` y `verificacion_correo`, `DELETE` sobre `notificaciones.envio` falla; `CHECK (estado = 'PENDIENTE' OR contenido_cifrado IS NULL)` de `envio` (todo según `data-model.md`), en `backend/tests/integration/migraciones-recepcion.test.ts`
- [X] T013 Reemplazar la restricción `evento_actor_tipo_valido` por otra que admite `ADMINISTRADO` (`data-model.md › evento.actor_tipo`), sin tocar filas, en `backend/migrations/005_historial-actor-administrado.sql`
- [X] T014 Crear el esquema `recepcion` con sus permisos y disparadores: tabla `expediente` según `data-model.md › expediente.id`, `expediente.codigo` (UNIQUE; disparador que rechaza su cambio), `expediente.anio`, `expediente.correlativo`, `expediente.canal`, `expediente.recibido_en`, `expediente.fecha_presentacion`, `expediente.regla_fecha_presentacion`, `expediente.tipo_tramite_id`, `expediente.condicion_tipo_tramite_id`, `expediente.condiciones`, `expediente.clase_documento`, `expediente.asunto`, `expediente.sin_voucher`, `expediente.clave_consulta_hash`, `expediente.clave_idempotencia`, `expediente.registrado_por`, `expediente.revisado_en`, `expediente.revisado_por`, `expediente.creado_en` y sus tres `CHECK`, más el índice (`canal`, `revisado_en`, `recibido_en`); tabla `administrado` según `data-model.md › administrado.id`, `administrado.expediente_id`, `administrado.tipo_documento`, `administrado.numero_documento`, `administrado.nombres`, `administrado.apellidos`, `administrado.correo`, `administrado.correo_verificado`, `administrado.telefono`, `administrado.razon_social`, `administrado.ruc`, `administrado.creado_en`; tabla `documento` según `data-model.md › documento.id`, `documento.expediente_id`, `documento.clase`, `documento.nombre_original`, `documento.tipo_mime`, `documento.tamano_bytes`, `documento.sha256`, `documento.ruta`, `documento.incorporado_en`, `documento.incorporado_por_tipo`, `documento.incorporado_por_id`; tabla `correlativo` según `data-model.md › correlativo.anio`, `correlativo.ultimo`; tabla `adjunto_temporal` según `data-model.md › adjunto_temporal.id`, `adjunto_temporal.token_envio_hash`, `adjunto_temporal.usuario_id` (exactamente un dueño), `adjunto_temporal.clase`, `adjunto_temporal.nombre_original`, `adjunto_temporal.tipo_mime`, `adjunto_temporal.tamano_bytes`, `adjunto_temporal.sha256`, `adjunto_temporal.creado_en`, `adjunto_temporal.expira_en`, `adjunto_temporal.usado_en`; tabla `verificacion_correo` según `data-model.md › verificacion_correo.id`, `verificacion_correo.correo`, `verificacion_correo.codigo_hmac`, `verificacion_correo.creada_en`, `verificacion_correo.codigo_expira_en`, `verificacion_correo.intentos`, `verificacion_correo.confirmada_en`, `verificacion_correo.token_hash`, `verificacion_correo.token_expira_en`, `verificacion_correo.usada_en`, `verificacion_correo.expediente_id`, `verificacion_correo.ip` e índice (`correo`, `creada_en`); los `id` con `DEFAULT uuidv7()`; permisos de `app_mesa_partes` según "Permisos y protección" de `data-model.md`, en `backend/migrations/006_recepcion.sql`
- [X] T015 Crear el esquema `notificaciones` con la tabla `envio` según `data-model.md › envio.id`, `envio.plantilla`, `envio.destinatario`, `envio.referencia_tipo`, `envio.referencia_id`, `envio.referencia_etiqueta`, `envio.estado`, `envio.intentos`, `envio.ultimo_error`, `envio.contenido_cifrado`, `envio.ultima_causa`, `envio.incluye_clave`, `envio.reenvio_de`, `envio.creado_en`, `envio.enviado_en`, `envio.fallido_en`; el `CHECK` del contenido; índice por (`referencia_tipo`, `referencia_id`); permisos `SELECT`, `INSERT` y `UPDATE` de las columnas indicadas, sin `DELETE`, en `backend/migrations/007_notificaciones.sql`

**Punto de control 1**: T012 pasa; `npm run typecheck`, `npm run lint` y `npm run depcruise`
siguen sin errores; `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml config`
es válido y `docker compose config` (producción) **no** nombra `mailpit`; el contrato fusionado
valida; la CI corre con los secretos nuevos generados en cada ejecución.

---

## Fase 2: Base común (prerrequisitos bloqueantes)

**Propósito**: módulo Notificaciones completo; cambios en Historial (actor `ADMINISTRADO`,
entidades y acciones) y en Administración (`condicionOfrecible`); configuración y censura de
los registros; y el **núcleo de Recepción que comparten US1 y US2** (dominio, validación de
archivos, almacén, cargo PDF, correlativo y el registro común), porque las dos historias P1 lo
necesitan por igual.

**⚠️ CRÍTICO**: ninguna historia puede empezar hasta terminar esta fase.

### Pruebas de la base común (escribir primero; deben fallar)

- [X] T016 [P] Prueba unitaria de los catálogos del Historial: `TipoActor` admite `ADMINISTRADO` sin `id` y con `nombreUsuario` `<tipo> <número>`; `TipoEntidad` admite `EXPEDIENTE`, `NOTIFICACION` y `VERIFICACION_CORREO`; `AccionEvento` admite **exactamente** las 13 acciones de research D11 y **no** `VERIFICACION_CORREO_CONFIRMADA` (`data-model.md › evento.actor_tipo`, `evento.entidad_tipo`, `evento.accion`), en `backend/tests/unit/historial/catalogos-recepcion.test.ts`
- [X] T017 [P] Prueba de integración del actor `ADMINISTRADO`: `registrarEvento` lo guarda sin `actor_id`; la cadena de huellas con eventos de 001 y de 002 mezclados sigue verificando CORRECTA (FR-028), en `backend/tests/integration/historial/actor-administrado.test.ts`
- [X] T018 [P] Prueba de integración de `catalogo.condicionOfrecible(tipoId)`: devuelve la condición vigente con `nombreTipo` si el tipo y su área están activos; `null` si el tipo está inactivo o su área está inactiva; no usa la caché (un cambio sin invalidar se ve al instante); bloquea con `FOR SHARE`: una desactivación concurrente del tipo espera hasta que termina la transacción que lo leyó (contracts/api-publica-modulos.md), en `backend/tests/integration/administracion/condicion-ofrecible.test.ts`
- [X] T019 [P] Prueba unitaria de `clasificarErrorSmtp` (research D7): 550 y 553 en `RCPT TO` y `EENVELOPE` con la dirección en `rejected` → `DESTINATARIO` (definitivo); `EAUTH`, 535, 534, `ECONNECTION`, `ECONNREFUSED`, `ETIMEDOUT`, `ESOCKET`, `EDNS`, `ETLS` → `CONFIGURACION` (reintenta y alerta); 421, 450, 451, 452, 554 y 552 en `DATA` y cualquier error desconocido → `TEMPORAL` (reintenta), en `backend/tests/unit/notificaciones/clasificar-error-smtp.test.ts`
- [X] T020 [P] Prueba unitaria de la entidad `Envio` y del intervalo de reintentos: `PENDIENTE` → `ENVIADO` borra el contenido; `DESTINATARIO` → `FALLIDO` al primer intento; `CONFIGURACION` y `TEMPORAL` → siguen `PENDIENTE` hasta agotar los intentos y luego `FALLIDO`; `CONTENIDO_INVALIDO` → `FALLIDO`; no se puede reenviar uno que no está `FALLIDO`; `intervaloTotalReintentos({ limite: 7, espera: 360, esperaMaxima: 21600 })` da entre 12,3 h y 18,2 h, y con 180 s sin tope entre 6,3 h y 12,7 h (`data-model.md › envio.estado`, `envio.ultima_causa`), en `backend/tests/unit/notificaciones/envio.test.ts`
- [X] T021 [P] Prueba unitaria del cifrador AES-256-GCM: cifra y descifra con el mismo `envioId` como AAD; descifrar con **otro** `envioId` falla; alterar un byte del texto cifrado o de la etiqueta falla; dos cifrados del mismo contenido dan IV distintos; una llave que no tiene 32 bytes se rechaza al crear el cifrador (research D13; `data-model.md › envio.contenido_cifrado`), en `backend/tests/unit/notificaciones/aes-gcm.cifrador.test.ts`
- [X] T022 [P] Pruebas unitarias de los casos de uso de Notificaciones con puertos en memoria: `programar` cifra con el `envioId` recibido o uno nuevo, guarda `PENDIENTE`, encola **solo** el id y registra `NOTIFICACION_PROGRAMADA`; `enviarCorreo` registra `NOTIFICACION_ENVIADA` o `NOTIFICACION_FALLIDA` con `intento`, `definitivo`, `causa` y el código SMTP, nunca el contenido; con `CONFIGURACION` escribe un registro de nivel `error` con `alerta: "SMTP_CONFIGURACION"`; un contenido que no se descifra queda `FALLIDO` con `CONTENIDO_INVALIDO` sin llamar al SMTP; `reenviar` exige `FALLIDO`, crea un envío con `reenvio_de` y `incluyeClave = false` y registra `NOTIFICACION_REENVIO_SOLICITADO`, en `backend/tests/unit/notificaciones/casos-de-uso.test.ts`
- [X] T023 [P] Prueba de integración del envío con Mailpit real (T009): un `programar` dentro de una unidad de trabajo que se **revierte** no deja ni la fila `envio` ni el trabajo en `pgboss.job`; uno que se confirma llega a Mailpit con su PDF adjunto y deja `ENVIADO` con `contenido_cifrado = NULL`; con un destinatario fuera de `MP_SMTP_ALLOWED_RECIPIENTS` queda `FALLIDO` en el primer intento con causa `DESTINATARIO`; con `MP_SMTP_AUTH` y una clave errónea sigue `PENDIENTE`, reintenta, registra la alerta y `causa: CONFIGURACION`; con Mailpit detenido reintenta y, al volver, termina `ENVIADO`; el historial tiene un evento por intento, en `backend/tests/integration/notificaciones/envio-correo.test.ts`
- [X] T024 [P] Prueba de integración del **tiempo real de reintentos de pg-boss** (research D7): pg-boss real, `retryDelay` = 1 s, `retryLimit` = 4, `retryBackoff` = true y un adaptador SMTP de prueba que siempre devuelve un error temporal y anota la hora de cada intento; comprueba que la espera antes del reintento *n* cae entre 2ⁿ⁻¹ y 2ⁿ segundos (más un margen por el sondeo de pg-boss), que el total cae entre 15 y 30 s (más el margen), que hay exactamente 5 intentos y que al final el envío queda `FALLIDO`; con `retryDelayMax` = 2 s, ninguna espera supera 2 s más el margen, en `backend/tests/integration/notificaciones/reintentos-pgboss.test.ts`
- [X] T025 [P] Prueba unitaria de la censura de `pino`: un registro de una petición con las cabeceras `x-token-envio`, `idempotency-key` y `cookie`, y un objeto con `claveConsulta`, `codigoVerificacion`, `tokenEnvio` y `contrasena` anidados, no contiene ninguno de esos valores en la salida (solo `[oculto]`); un campo `codigo` de un problema o el código del expediente **sí** aparecen (research D5), en `backend/tests/unit/shared/redaccion.test.ts`
- [X] T026 [P] Prueba unitaria de la configuración: valores por defecto de T002; `SECRETO_VERIFICACION` y `CLAVE_CIFRADO_NOTIFICACIONES` obligatorios y de 32 bytes en base64; `FECHA_PRESENTACION_MODO` solo `MISMA_FECHA` o `SIGUIENTE_DIA_HABIL`; `CODIGO_EXPEDIENTE_FORMATO` debe tener `{AAAA}` y `{N…}`; `AVISO_DATOS_VALIDADO` es booleano y por defecto `false`; con `NODE_ENV=production` y `SMTP_SERVIDOR=mailpit` la carga falla con un mensaje claro (research D7), en `backend/tests/unit/shared/config-recepcion.test.ts`

#### Núcleo de Recepción (US1 y US2)

- [X] T027 [P] Prueba unitaria del código del expediente: `EXP-{AAAA}-{NNNNNN}` con el año 2026 y el número 123 da `EXP-2026-000123`; otros formatos con `{N…}` de distinta longitud; un número que excede las posiciones se muestra completo; el año es el de America/Lima (31-12 a las 23:30 en Lima es del año que termina) (FR-013; `data-model.md › expediente.codigo`, `expediente.anio`, `expediente.correlativo`), en `backend/tests/unit/recepcion/codigo-expediente.test.ts`
- [X] T028 [P] Prueba unitaria de `CalculadoraFechaPresentacion` con un calendario en memoria: modo `MISMA_FECHA` (siempre la fecha de recepción en Lima); modo `SIGUIENTE_DIA_HABIL` a las 15:59 y a las 16:00 de un día hábil, un viernes a las 23:00, un sábado, un feriado seguido de fin de semana; el canal presencial siempre usa la fecha de recepción; el resultado incluye la regla aplicada (FR-015, research D9; `data-model.md › expediente.fecha_presentacion`, `expediente.regla_fecha_presentacion`), en `backend/tests/unit/recepcion/fecha-presentacion.test.ts`
- [X] T029 [P] Prueba unitaria de la clave de consulta: 12 caracteres del alfabeto Crockford Base32 (sin `I`, `L`, `O`, `U`) en tres grupos `XXXX-XXXX-XXXX`; la normalización para comparar ignora guiones y mayúsculas; 10 000 claves generadas no se repiten (research D5), en `backend/tests/unit/recepcion/clave-consulta.test.ts`
- [X] T030 [P] Prueba unitaria de las reglas de adjuntos: canal virtual con costo sin `VOUCHER` → error `VOUCHER_OBLIGATORIO` (FR-005); presencial con costo sin voucher → se acepta con `sin_voucher = true` (FR-012); al menos un documento; total sobre `ENVIO_MAXIMO_MB` → `ENVIO_MUY_GRANDE`; dos adjuntos con la misma huella cuentan una vez; fuera del catálogo exige clase y asunto y no exige voucher (FR-011; `data-model.md › expediente.sin_voucher`, `expediente.clase_documento`, `expediente.asunto`, `documento.clase`), en `backend/tests/unit/recepcion/reglas-adjuntos.test.ts`
- [X] T031 [P] Pruebas unitarias del cargo: `aWinAnsi("Łódź Ğüneş 中文 😀 Ñandú")` da `"Lódz Günes ?? ? Ñandú"`; los caracteres WinAnsi (tildes, ñ, ü, `¿`, `¡`, `°`) se conservan; la generación del PDF del cargo con esos datos en nombres, razón social, asunto y nombres de archivo **no lanza** y produce un PDF que `PDFDocument.load` abre; el cargo lleva el código, la fecha y la hora, la fecha de presentación, las condiciones, la lista de documentos con la huella abreviada a 12 caracteres, "Recibido sin voucher" cuando corresponde, la clave **solo** si se entrega, y la leyenda "Reimpresión del <fecha>" sin clave en la reimpresión (FR-016, FR-017, research D3), en `backend/tests/unit/recepcion/win-ansi.test.ts` y `backend/tests/unit/recepcion/cargo-pdf.test.ts`
- [X] T032 [P] Prueba del validador de documentos contra la fábrica de T011 (research D1): PDF válido y PDF con formulario sin JavaScript → aceptados con su tipo y su SHA-256; ejecutable renombrado → `TIPO_NO_PERMITIDO`; PDF dañado → `PDF_ILEGIBLE`; PDF con `/Encrypt` → `PDF_PROTEGIDO`; PDF con `/JS`, con `/J#61vaScript` (nombre escapado), con `/Launch`, con `/EmbeddedFiles` o `/EF`, y con JavaScript dentro de un *object stream* → `PDF_CONTENIDO_ACTIVO`; ZIP válido → aceptado **sin** extraerlo al disco; ZIP cifrado → `ZIP_CIFRADO`; ZIP con un ZIP → `ZIP_ANIDADO`; ZIP con `.txt` → `ZIP_CONTENIDO_NO_PERMITIDO`; ZIP con un PDF con JavaScript → `PDF_CONTENIDO_ACTIVO` con `entrada` igual al nombre de esa entrada; las dos *zip bombs* → `ZIP_DEMASIADO_GRANDE` sin superar los 60 MB descomprimidos leídos (se cuentan los bytes reales, no los declarados); 51 entradas → `ZIP_DEMASIADO_GRANDE`; una excepción inesperada de la biblioteca → `PDF_ILEGIBLE`, nunca un error sin capturar, en `backend/tests/unit/recepcion/validador-documento.test.ts`
- [X] T033 [P] Prueba de integración del almacén de documentos en un directorio temporal: pasar un temporal a `documentos/AAAA/MM/<id>` con `link` deja el archivo con permiso `0440`; un segundo `link` al mismo destino **falla** y el original no cambia; `quitarEnlace(id)` borra un enlace recién creado (para la reversión); `huellaDe(ruta)` calcula el SHA-256 del archivo completo (research D2, ADR-012; `data-model.md › documento.ruta`, `documento.sha256`), en `backend/tests/integration/recepcion/almacen-documentos.test.ts`
- [X] T034 [P] Prueba de integración del registro común (`registrarExpediente`) con la base real: **20 registros simultáneos** reciben correlativos consecutivos sin huecos ni repetidos; un registro que falla (adjunto ajeno o tipo no ofrecible) **no** consume número y no deja enlaces en `documentos/`; la **idempotencia**: el mismo `Idempotency-Key` enviado dos veces (también en paralelo) produce un solo expediente y la segunda respuesta no trae la clave; el **orden** (research D4): el hash de la clave se calcula antes de abrir la transacción (espía sobre el puerto y sobre `BEGIN`) y una validación que falla no toca `recepcion.correlativo`; las condiciones quedan congeladas por id y por copia (FR-018); con un correo, se programa el envío con el `envioId` generado antes y el mensaje lleva el PDF con la clave; si el generador del PDF falla, el expediente se registra igual, el correo va sin adjunto y el detalle de `EXPEDIENTE_REGISTRADO` dice `cargoPdf: "NO_GENERADO"`; `EXPEDIENTE_REGISTRADO` y un `DOCUMENTO_INCORPORADO` por documento, sin la clave en ningún evento (FR-027; `data-model.md › expediente.clave_idempotencia`, `expediente.clave_consulta_hash`, `expediente.condiciones`), en `backend/tests/integration/recepcion/registrar-expediente.test.ts`

### Implementación de la base común

- [X] T035 Leer y validar con zod las variables de T002 (con la salvaguarda de Mailpit en producción) y exponerlas en `config.recepcion`, `config.notificaciones` y `config.correo`, en `backend/src/shared/config.ts`
- [X] T036 Agregar a `RUTAS_REDACTADAS` `req.headers["x-token-envio"]`, `req.headers["idempotency-key"]`, `*.claveConsulta`, `*.codigoVerificacion` y `*.tokenEnvio` (research D5), en `backend/src/shared/http/app.ts`
- [X] T037 [P] Ampliar los catálogos del Historial con el actor `ADMINISTRADO`, las entidades `EXPEDIENTE`, `NOTIFICACION` y `VERIFICACION_CORREO` y las 13 acciones de research D11 (`data-model.md › evento.actor_tipo`, `evento.entidad_tipo`, `evento.accion`), y aceptar en `registrarEvento` un actor `ADMINISTRADO` sin `id`, en `backend/src/modules/historial/domain/evento.ts` y `backend/src/modules/historial/application/registrar-evento.use-case.ts`
- [X] T038 [P] Implementar `condicionOfrecible(tipoTramiteId)` sin caché y con `FOR SHARE` sobre el tipo y su área, y exponerla en `catalogo` (contracts/api-publica-modulos.md), en `backend/src/modules/administracion/infrastructure/postgres-tipo-tramite.repository.ts`, `backend/src/modules/administracion/application/consultar-catalogo.use-case.ts` y `backend/src/modules/administracion/index.ts`
- [X] T039 [P] Crear el dominio de Notificaciones: entidad `Envio` con sus transiciones (`data-model.md › envio.estado`, `envio.intentos`, `envio.ultimo_error` recortado a 500 caracteres, `envio.ultima_causa`, `envio.incluye_clave`, `envio.reenvio_de`, `envio.plantilla`, `envio.destinatario` en minúsculas, `envio.referencia_tipo`, `envio.referencia_id`, `envio.referencia_etiqueta`), `MensajeCorreo`, `clasificarErrorSmtp`, `intervaloTotalReintentos` y los puertos `RepositorioEnvios`, `EnvioCorreo`, `Cifrador`, `ColaEnvios` y `RegistroHistorial`, en `backend/src/modules/notificaciones/domain/envio.ts`, `mensaje-correo.ts`, `clasificar-error-smtp.ts`, `intervalo-reintentos.ts`, `envio.repository.ts`, `envio-correo.port.ts`, `cifrador.port.ts`, `cola-envios.port.ts` y `registro-historial.port.ts`
- [X] T040 Implementar `PostgresEnvioRepository` con `clienteActual()` (crear, obtener para actualizar con `FOR UPDATE`, actualizar estado y contenido, listar por referencia del más reciente al más antiguo; `data-model.md › envio.contenido_cifrado`, `envio.creado_en`, `envio.enviado_en`, `envio.fallido_en`), en `backend/src/modules/notificaciones/infrastructure/postgres-envio.repository.ts`
- [X] T041 [P] Implementar el cifrador AES-256-GCM: IV de 12 bytes al azar, `IV ‖ etiqueta ‖ texto cifrado` en un `Buffer`, el `envioId` como AAD (research D13), en `backend/src/modules/notificaciones/infrastructure/aes-gcm.cifrador.ts`
- [X] T042 [P] Implementar el adaptador SMTP con `nodemailer` (servidor, puerto, TLS, usuario y clave de `config.correo`; remitente `CORREO_REMITENTE`) que devuelve el error original con `code`, `responseCode`, `command` y `rejected` para que lo clasifique el dominio (ADR-005, ADR-013), en `backend/src/modules/notificaciones/infrastructure/correo-smtp.adapter.ts`
- [X] T043 [P] Implementar `PgbossColaEnvios`: cola `notificaciones.enviar-correo` con `retryLimit`, `retryBackoff`, `retryDelay` y `retryDelayMax` de `config.notificaciones`; `encolar(envioId)` llama a `send()` con la opción `db` sobre el cliente de la unidad de trabajo, en `backend/src/modules/notificaciones/infrastructure/pgboss-cola-envios.ts`
- [X] T044 [P] Implementar el adaptador del Historial de Notificaciones (actor `SISTEMA` para los resultados; actor del contexto para `NOTIFICACION_PROGRAMADA` y `NOTIFICACION_REENVIO_SOLICITADO`, o el explícito que reciba), en `backend/src/modules/notificaciones/infrastructure/historial.adapter.ts`
- [X] T045 Implementar los casos de uso `ProgramarEnvio`, `EnviarCorreo` (descifra, envía, clasifica el error, deja `NULL` el contenido al terminar, alerta en `CONFIGURACION`; en el último intento marca `FALLIDO`; el `DESTINATARIO` lo marca `FALLIDO` y completa el trabajo sin lanzar para que pg-boss no reintente), `Reenviar` y `ConsultarEnvios`, en `backend/src/modules/notificaciones/application/programar-envio.use-case.ts`, `enviar-correo.use-case.ts`, `reenviar.use-case.ts` y `consultar-envios.use-case.ts`
- [X] T046 Implementar el *worker* que consume `notificaciones.enviar-correo` y llama a `EnviarCorreo` dentro de una unidad de trabajo; lanza el error solo cuando corresponde reintentar, en `backend/src/modules/notificaciones/infrastructure/enviar-correo.worker.ts`
- [X] T047 Crear la raíz de composición y la API pública de Notificaciones (`programar(mensaje, { envioId? })`, `enviosDe`, `reenviar`, `registrarTareas`, tipos `MensajeCorreo` y `EstadoEnvio` con `causa`; contracts/api-publica-modulos.md), y componerla en la aplicación con `historial.registrarTareas()` → `notificaciones.registrarTareas()` en `main.ts`, en `backend/src/modules/notificaciones/notificaciones.module.ts`, `backend/src/modules/notificaciones/index.ts`, `backend/src/aplicacion.ts` y `backend/src/main.ts`
- [X] T048 [P] Crear el dominio de Recepción: `Expediente` (catálogo o fuera de él; `data-model.md › expediente.canal`, `expediente.recibido_en` tomado del `Reloj`, nunca de la petición, `expediente.tipo_tramite_id`, `expediente.condicion_tipo_tramite_id`, `expediente.registrado_por`, `expediente.creado_en`), `Administrado` (`data-model.md › administrado.tipo_documento`, `administrado.numero_documento`, `administrado.nombres`, `administrado.apellidos`, `administrado.correo`, `administrado.correo_verificado`, `administrado.telefono`, `administrado.razon_social`, `administrado.ruc`), `Documento` (`data-model.md › documento.nombre_original`, `documento.tipo_mime`, `documento.tamano_bytes`, `documento.incorporado_por_tipo`, `documento.incorporado_por_id`, `documento.incorporado_en`), `CodigoExpediente`, `ClaveConsulta`, `CalculadoraFechaPresentacion`, `ReglasAdjuntos` y los puertos `RepositorioExpedientes`, `RepositorioAdjuntos`, `AlmacenDocumentos`, `ValidadorDocumento`, `GeneradorCargo`, `CalendarioInstitucional`, `Catalogo`, `Notificador`, `RegistroHistorial` y `HashClave`, en `backend/src/modules/recepcion/domain/` (archivos del plan)
- [X] T049 [P] Implementar el calendario con el horario de `config.recepcion` y `dias-no-habiles.txt`, cargado al arrancar (research D9), en `backend/src/modules/recepcion/infrastructure/archivo-calendario.ts`
- [X] T050 [P] Implementar `Argon2HashClave` con los parámetros de las contraseñas de 001 y la normalización de T029, en `backend/src/modules/recepcion/infrastructure/argon2-hash-clave.ts`
- [X] T051 [P] Implementar el validador de documentos con `file-type`, `@cantoo/pdf-lib` y `yauzl` según los pasos 1 a 9 de research D1: recorrido de `context.enumerateIndirectObjects()` (incluidos los objetos de los *object streams*), comparación con los nombres **decodificados** de `PDFName` (así `/J#61vaScript` es `/JavaScript`), lectura del ZIP por *streaming* contando los bytes reales, y todo dentro de un `try/catch` que convierte lo inesperado en `PDF_ILEGIBLE`, en `backend/src/modules/recepcion/infrastructure/validador-documento.ts`
- [X] T052 [P] Implementar `aWinAnsi` (NFC; conservar lo representable en Windows-1252; quitar marcas diacríticas; tabla `Ł→L`, `ł→l`, `Đ→D`, `đ→d`; `?` por punto de código para lo demás) y el generador del cargo A4 con Helvetica que pasa **todo** texto por `aWinAnsi` (research D3), en `backend/src/modules/recepcion/infrastructure/win-ansi.ts` y `backend/src/modules/recepcion/infrastructure/cargo-pdf.ts`
- [X] T053 [P] Implementar el almacén en el volumen (`/datos/temporal`, `/datos/documentos/AAAA/MM/<id>`, `fs.link`, `chmod 0440`, `quitarEnlace`, `huellaDe`, `leerVerificado(ruta, sha256)` que calcula la huella del archivo completo **antes** de devolver un *stream*, y `recorrerDocumentos()` para la verificación; research D2, ADR-012), en `backend/src/modules/recepcion/infrastructure/volumen-almacen-documentos.ts`
- [X] T054 [P] Implementar `PostgresExpedienteRepository` (correlativo con `INSERT … ON CONFLICT (anio) DO UPDATE … RETURNING`, alta del expediente, del administrado y de los documentos, búsqueda por `expediente.clave_idempotencia`, `obtenerResumen(codigo)`) y `PostgresAdjuntoRepository` (crear, leer y bloquear con `FOR UPDATE` los de un dueño, marcar `adjunto_temporal.usado_en`, listar vencidos por `adjunto_temporal.expira_en`), en `backend/src/modules/recepcion/infrastructure/postgres-expediente.repository.ts` y `postgres-adjunto.repository.ts`
- [X] T055 [P] Implementar los adaptadores de Recepción hacia los otros módulos por su `index.ts`: `CatalogoAdapter` (`tiposOfrecibles`, `condicionOfrecible`), `NotificacionesAdapter` (`programar`, `enviosDe`, `reenviar`) y `HistorialAdapter`, que **siempre** recibe el actor explícito en las actuaciones públicas (`ADMINISTRADO` con `<tipo> <número>` o `ANONIMO` con el correo enmascarado `j***@dominio`) y usa el del contexto solo en las del personal (research D11, D12), en `backend/src/modules/recepcion/infrastructure/catalogo.adapter.ts`, `notificaciones.adapter.ts` y `historial.adapter.ts`
- [X] T056 Implementar el registro común a los dos canales en el orden de research D4: antes de la transacción, clave + hash, ids del expediente y del envío, fecha de presentación; dentro, comprobaciones, idempotencia, `condicionOfrecible`, adjuntos con `FOR UPDATE`, reglas, `link` de los archivos, **luego** el correlativo y los `INSERT`, luego el PDF del cargo (en `try/catch`), `programar` y los eventos; `try/catch` externo que quita los enlaces si la transacción falla; `despuesDeConfirmar` borra los temporales, en `backend/src/modules/recepcion/application/registrar-expediente.ts`
- [X] T057 Crear la raíz de composición y la API pública de Recepción (`rutasPublicas` y `rutas` vacías por ahora, `registrarTareas`, `verificarDocumentos` pendiente, `expedientes.obtenerResumen`; contracts/api-publica-modulos.md) y componerla en la aplicación y en `main.ts`, en `backend/src/modules/recepcion/recepcion.module.ts`, `backend/src/modules/recepcion/index.ts`, `backend/src/aplicacion.ts` y `backend/src/main.ts`

**Punto de control 2**: T012 y T016 a T034 pasan; la prueba de T024 confirma la fórmula de
pg-boss con la biblioteca real; las pruebas de 001 siguen en verde (la cadena del historial
verifica CORRECTA); `npm run depcruise` confirma que Notificaciones no depende de Recepción y
que el dominio no importa bibliotecas de infraestructura; `docker compose -f docker-compose.yml
-f docker-compose.pruebas.yml up -d --build --wait` deja todos los servicios *healthy*.

---

## Fase 3: Historia de usuario 1 — Presentar un trámite por la web sin cuenta (Prioridad: P1) 🎯 MVP

**Objetivo**: catálogo público, verificación del correo con código de un solo uso, subida y
validación de adjuntos, presentación con voucher cuando hay costo, documentos fuera del
catálogo, cargo en pantalla y por correo con la clave, límites del formulario público e
idempotencia (FR-001 a FR-007, FR-011, FR-013 a FR-018, FR-022, FR-023, FR-027, FR-028).

**Prueba independiente**: sin sesión, consultar el catálogo, presentar un trámite gratuito con
un PDF y otro con costo y voucher, y comprobar códigos distintos, cargo, clave, eventos y correo
(quickstart, QS-1 a QS-9, QS-18, QS-20 y QS-21).

### Pruebas de la historia 1 (escribir primero; deben fallar)

- [X] T058 [P] [US1] Prueba unitaria de `VerificacionCorreo`: el código de 6 dígitos se guarda como HMAC de `id ‖ código` y se compara en tiempo constante; vence a los 10 min; al quinto fallo queda bloqueada; al confirmar emite un token de 32 bytes en base64url y guarda solo su SHA-256, vigente 60 min; el token se consume una sola vez (FR-004, research D6; `data-model.md › verificacion_correo.codigo_hmac`, `verificacion_correo.codigo_expira_en`, `verificacion_correo.intentos`, `verificacion_correo.confirmada_en`, `verificacion_correo.token_hash`, `verificacion_correo.token_expira_en`, `verificacion_correo.usada_en`), en `backend/tests/unit/recepcion/verificacion-correo.test.ts`
- [X] T059 [P] [US1] Pruebas unitarias de los casos de uso públicos con puertos en memoria: `SolicitarCodigo` (cuarto código del mismo correo en una hora → límite; programa el correo `CODIGO_VERIFICACION`; registra `VERIFICACION_CORREO_SOLICITADA` con `ANONIMO` y el correo enmascarado); `ConfirmarCodigo` (motivo e intentos restantes; **no** registra evento); `SubirAdjunto` (dueño = token; 422 con el motivo del validador; borra el archivo rechazado); `PresentarVirtual` (exige token válido y no usado; `VOUCHER_OBLIGATORIO`; tipo no ofrecible → `TIPO_NO_OFRECIBLE`; "Otro documento" con clase y asunto; detalle de `EXPEDIENTE_REGISTRADO` con `verificacionCorreo: { id, confirmadaEn }`), en `backend/tests/unit/recepcion/casos-de-uso-publicos.test.ts`
- [X] T060 [P] [US1] Prueba de contrato de las 7 rutas `/publico/*` contra `backend/openapi/openapi.yaml`, incluidos `GET /publico/aviso-datos` (`AvisoDatos`), el `multipart` de adjuntos, los `ProblemaArchivo` con `motivo` y `entrada`, el campo `codigoVerificacion`, el 422 `VOUCHER_OBLIGATORIO` del registro, el 404 de `POST .../cargo`, el 401 `TOKEN_INVALIDO`, la respuesta del registro con la clave y `POST .../cargo` con `application/pdf`, en `backend/tests/contract/publico.contract.test.ts`
- [X] T061 [P] [US1] Prueba de integración del portal de punta a punta con Mailpit (T009): el catálogo público no expone el área destino (FR-002); el código llega a Mailpit y se confirma; código incorrecto, vencido y bloqueado; un adjunto de cada motivo de research D1 responde 422 con su motivo (incluido `PDF_CONTENIDO_ACTIVO` con `entrada` dentro de un ZIP) y los adjuntos válidos se conservan; trámite gratuito y con costo + voucher → 201 con código, cargo y clave; sin voucher → 422 `VOUCHER_OBLIGATORIO`; "Otro documento" con clase `DENUNCIA`; "Otro documento" con clase `OFICIO` presentado por una entidad con `razon_social` y `ruc` (FR-019; `data-model.md › administrado.razon_social`, `administrado.ruc`), y con solo uno de los dos → 400; tipo desactivado entre la verificación y el envío → 409 (caso límite); un segundo envío con el mismo `Idempotency-Key` → 200, el mismo expediente y sin clave; un token ya usado, con otra `Idempotency-Key` → 401 `TOKEN_INVALIDO`; `POST .../cargo` con la clave correcta → PDF; con una clave incorrecta y con un expediente inexistente → **404 con el mismo cuerpo** en los dos casos (no revela cuál); `GET /publico/aviso-datos` devuelve el texto del archivo y `pendienteValidacion = true` con `AVISO_DATOS_VALIDADO=false`; el correo del cargo llega con el PDF y la clave; no hay eventos `VERIFICACION_CORREO_CONFIRMADA`; ningún evento ni registro contiene la clave, el código ni el token (FR-027), en `backend/tests/integration/recepcion/portal-publico.test.ts`
- [X] T062 [P] [US1] Prueba de integración de los límites públicos (FR-022, research D8): 429 con el mensaje en español y la hora de reintento al superar los límites por IP de cada ruta, por correo (3 códigos por hora, contados en la base), por token (20 adjuntos) y en la descarga del cargo con clave (`RATE_LIMIT_PUBLICO_CARGO_IP`); otra IP (otro `X-Forwarded-For`, con `trust proxy` = 1) no se ve afectada; un `X-Forwarded-For` con varias IP no permite falsificar el origen, en `backend/tests/integration/recepcion/limites-publicos.test.ts`
- [X] T063 [P] [US1] Prueba de integración de la **cookie del personal en las rutas públicas** (research D12): con la cookie `__Host-sesion` válida de un operador, pedir un código, confirmarlo, subir un adjunto y presentar por `/api/v1/publico/*`; todos los eventos tienen actor `ANONIMO` o `ADMINISTRADO`, **nunca** `USUARIO` ni el id del operador; el expediente es `VIRTUAL` con `registrado_por` nulo y el documento con `incorporado_por_tipo = ADMINISTRADO`; `sesion.ultima_actividad` del operador no cambia, en `backend/tests/integration/recepcion/rutas-publicas-sin-sesion.test.ts`
- [X] T064 [P] [US1] Prueba de integración de la limpieza (research D10): borra archivo y fila de los adjuntos temporales no usados con más de 2 h y las verificaciones vencidas hace más de 24 h; no toca los usados, los vigentes ni nada de `documentos/`, en `backend/tests/integration/recepcion/limpiar-temporales.test.ts`
- [X] T065 [P] [US1] Prueba de los componentes del portal: el catálogo muestra requisitos, costo ("Gratuito") y plazo; el asistente avanza por tipo, datos, verificación, adjuntos, revisión y cargo; un código incorrecto muestra el motivo y los intentos y conserva los datos y los archivos; cada motivo de rechazo de un archivo tiene su mensaje sencillo (el de contenido activo sugiere "Imprimir como PDF"; un 413 sin cuerpo JSON muestra el de archivo muy grande); el voucher es obligatorio si hay costo; el aviso de finalidad de los datos aparece antes de los datos, con la marca "Texto pendiente de validación institucional" cuando `pendienteValidacion` es true; "Otro documento" permite indicar que presenta una entidad y entonces pide razón social y RUC juntos; después de pedir el código se muestra siempre el aviso "si el código no llega en unos minutos, … pida otro código más tarde o presente su trámite en ventanilla" (caso límite, research D6); el cargo muestra la clave con el aviso de guardarla y un botón para descargar el PDF; el doble clic en "Enviar" no envía dos veces, en `frontend/tests/portal.test.tsx`
- [X] T066 [P] [US1] Prueba end-to-end de la presentación virtual: trámite gratuito con un PDF y trámite con costo con voucher, leyendo el código en Mailpit (T010); cargo en pantalla con código, fecha, documentos y clave; correo con el cargo en PDF; rechazo de un PDF con JavaScript y de un ejecutable renombrado sin perder el formulario; "Otro documento" con clase "Denuncia" (H1-E1 a H1-E5, H1-E7), en `e2e/presentacion-virtual.spec.ts`
- [X] T118 [P] [US1] Prueba end-to-end del aviso de finalidad del tratamiento de los datos (FR-019): en `/tramites/presentar` el aviso se ve antes del paso de datos, con la marca de texto pendiente de validación; su texto es el de `backend/config/aviso-finalidad-datos.txt` (comparado con `GET /api/v1/publico/aviso-datos`); también se ve en `/recepcion/registro` con sesión de operador (se ejecuta cuando US2 esté lista), en `e2e/aviso-datos.spec.ts`
- [X] T067 [P] [US1] Prueba end-to-end del **413 de Caddy**: un `POST /api/v1/publico/adjuntos` con un cuerpo de 12 MB recibe 413 de Caddy (sin `application/problem+json`, la respuesta no viene del backend) y uno de 9 MB llega al backend; el mismo límite rige en `/api/v1/recepcion/adjuntos`, y una ruta que no es de adjuntos no tiene ese límite en Caddy (research D10), en `e2e/limites-proxy.spec.ts`

### Implementación de la historia 1

- [X] T068 [US1] Crear la entidad `VerificacionCorreo` y el puerto `RepositorioVerificaciones` (`data-model.md › verificacion_correo.correo` en minúsculas, `verificacion_correo.creada_en`, `verificacion_correo.expediente_id`, `verificacion_correo.ip`), en `backend/src/modules/recepcion/domain/verificacion-correo.ts` y `backend/src/modules/recepcion/domain/verificacion.repository.ts`
- [X] T069 [US1] Implementar `PostgresVerificacionRepository` (crear, obtener con `FOR UPDATE`, contar por correo en la última hora, buscar por `token_hash`, consumir el token y anotar `expediente_id`, borrar vencidas), en `backend/src/modules/recepcion/infrastructure/postgres-verificacion.repository.ts`
- [X] T070 [P] [US1] Implementar las plantillas `CODIGO_VERIFICACION` y `CARGO_RECEPCION` (el asunto contiene "código de verificación" y "cargo de recepción", respectivamente, como espera `e2e/soporte/correo.ts`; texto plano y HTML, con escapado de todo dato del administrado; la del cargo con o sin clave y con o sin PDF adjunto), en `backend/src/modules/recepcion/infrastructure/plantillas-correo.ts`
- [X] T071 [US1] Implementar `SolicitarCodigoUseCase` y `ConfirmarCodigoUseCase` (research D6), en `backend/src/modules/recepcion/application/solicitar-codigo.use-case.ts` y `confirmar-codigo.use-case.ts`
- [X] T072 [US1] Implementar `SubirAdjuntoUseCase` (valida con el puerto, crea `adjunto_temporal` con su dueño, borra el archivo si se rechaza; el operador lo usa en US2), en `backend/src/modules/recepcion/application/subir-adjunto.use-case.ts`
- [X] T073 [US1] Implementar `PresentarVirtualUseCase` sobre el registro común (T056): consume el token en la misma transacción, `correo_verificado = true`, actor `ADMINISTRADO`, detalle con `verificacionCorreo`, en `backend/src/modules/recepcion/application/presentar-virtual.use-case.ts`
- [X] T074 [US1] Implementar `LimpiarTemporalesUseCase` y la tarea pg-boss cada 30 min (`recepcion.limpiar-temporales`), en `backend/src/modules/recepcion/application/limpiar-temporales.use-case.ts` y `backend/src/modules/recepcion/infrastructure/pgboss-tareas.ts`
- [X] T075 [P] [US1] Implementar el middleware de subida con `multer` (disco en `/datos/temporal/<uuid>`, SHA-256 mientras se escribe, `fileSize` = `ADJUNTO_MAXIMO_MB`, `files` = 1, `fields` = 2, error → `ARCHIVO_MUY_GRANDE`) y los limitadores públicos con `express-rate-limit` y los valores `RATE_LIMIT_PUBLICO_*`, incluido el de la descarga del cargo con clave (research D8), en `backend/src/modules/recepcion/presentation/subida.middleware.ts` y `backend/src/modules/recepcion/presentation/limites.middleware.ts`
- [X] T119 [US1] Implementar la lectura del aviso de finalidad: carga al arrancar el archivo de `AVISO_DATOS_RUTA` (ignora las líneas que empiezan con `#`, que son comentarios para TI) y responde `{ texto, pendienteValidacion: !AVISO_DATOS_VALIDADO }`; si el archivo falta, el backend no arranca y lo dice en el log (FR-019, research D12), en `backend/src/modules/recepcion/infrastructure/archivo-aviso-datos.ts`
- [X] T076 [US1] Implementar los esquemas zod (`data-model.md › administrado.numero_documento` según el tipo, `administrado.nombres`, `administrado.apellidos`, `administrado.telefono`, `administrado.ruc`, `expediente.asunto`; `codigoVerificacion` de 6 dígitos; `Idempotency-Key` UUID obligatorio), el controlador y las rutas `/publico/*` (incluida `GET /publico/aviso-datos`, que usa T119), que **no** leen `req.sesion` ni `usuarioActual()`, en `backend/src/modules/recepcion/presentation/publico.schema.ts`, `publico.controller.ts` y `publico.routes.ts`
- [X] T077 [US1] Montar `rutasPublicas` de Recepción **antes** del middleware de autenticación (después de `POST /sesion`) y registrar la tarea de limpieza, según el orden de contracts/api-publica-modulos.md, en `backend/src/modules/recepcion/recepcion.module.ts` y `backend/src/aplicacion.ts`
- [X] T078 [P] [US1] Agregar al `Caddyfile` de la raíz el *matcher* `@adjuntos path /api/v1/publico/adjuntos /api/v1/recepcion/adjuntos` y `request_body @adjuntos { max_size {$ADJUNTO_MAXIMO_CUERPO:11MB} }`, sin cambiar las demás rutas (research D10), en `Caddyfile`
- [X] T079 [P] [US1] Crear el cliente de la API pública (catálogo, códigos, confirmación, adjuntos con progreso, presentación con `Idempotency-Key` por formulario y `X-Token-Envio`, cargo con clave), que guarda el token y la clave **solo en memoria**, en `frontend/src/api/publico.ts`
- [X] T080 [US1] Crear los componentes `AvisoFinalidadDatos` (lee `GET /publico/aviso-datos` y muestra la marca de pendiente), `DatosAdministrado` (lo incluye arriba; razón social y RUC cuando presenta una entidad), `VerificacionCorreo` (con el aviso permanente de qué hacer si el código no llega), `SubidaAdjuntos` (mensajes por motivo y por 413) y `VistaCargo` (con o sin clave), en `frontend/src/componentes/AvisoFinalidadDatos.tsx`, `DatosAdministrado.tsx`, `VerificacionCorreo.tsx`, `SubidaAdjuntos.tsx` y `VistaCargo.tsx`
- [X] T081 [US1] Crear las páginas `Catalogo`, `Presentar` (asistente) y `CargoPresentado` bajo `/tramites`, sin sesión; agregar las rutas y el enlace al portal en la página de inicio de sesión (research D12), en `frontend/src/paginas/tramites/Catalogo.tsx`, `Presentar.tsx`, `CargoPresentado.tsx`, `frontend/src/rutas.tsx` y `frontend/src/paginas/InicioSesion.tsx`

**Punto de control 3**: T058 a T067 pasan; los escenarios QS-1 a QS-9, QS-18, QS-20 y QS-21 del
quickstart se cumplen en el navegador; en los registros (`docker compose logs backend`) no
aparece ningún token, código ni clave; la historia 1 funciona por sí sola.

---

## Fase 4: Historia de usuario 2 — Registrar un ingreso presencial (Prioridad: P1)

**Objetivo**: el operador registra ingresos en ventanilla con o sin correo, del catálogo o
fuera de él, con o sin voucher, incorpora los documentos digitalizados, imprime el cargo con la
clave y reimprime sin ella (FR-008, FR-010 a FR-012, FR-016, FR-017, FR-019).

**Prueba independiente**: con un operador, registrar un ingreso sin correo con un PDF escaneado
y un oficio fuera del catálogo; comprobar código, cargo imprimible, actor con rol y área, y que
el registro toma 60 s o menos (QS-10 a QS-13 y QS-16).

### Pruebas de la historia 2 (escribir primero; deben fallar)

- [X] T082 [P] [US2] Prueba unitaria de `RegistrarPresencialUseCase` con puertos en memoria: sin correo no programa ningún envío; con correo programa el cargo con la clave; con costo y sin voucher registra `sin_voucher = true`; un oficio fuera del catálogo con razón social y RUC; el cuerpo no puede fijar `recibido_en` ni `fecha_presentacion` (FR-014); actor `USUARIO` con rol y área (`data-model.md › expediente.registrado_por`, `administrado.correo_verificado` en `false`, `documento.incorporado_por_id`), en `backend/tests/unit/recepcion/registrar-presencial.test.ts`
- [X] T083 [P] [US2] Prueba de contrato de `POST /recepcion/adjuntos`, `POST /recepcion/expedientes`, `GET /recepcion/expedientes/{id}/cargo` y `POST /recepcion/expedientes/{id}/cargo` contra `backend/openapi/openapi.yaml`, en `backend/tests/contract/recepcion-registro.contract.test.ts`
- [X] T084 [P] [US2] Prueba de integración del registro presencial: con sesión de operador → 201 con código, cargo y clave; sin correo, ningún envío; con correo, el cargo llega a Mailpit; "Recibido sin voucher" en el cargo (H2-E4); oficio fuera del catálogo con entidad (H2-E2); un campo `recibidoEn` en el cuerpo → 400; los adjuntos del operador no sirven a otro operador; la reimpresión (`GET .../cargo`) sale sin clave, con la leyenda y la misma fecha y hora, y registra `CARGO_REIMPRESO` (FR-017); idempotencia con la sesión del operador; otro rol → 403 y `ACCESO_DENEGADO` (H2-E6), en `backend/tests/integration/recepcion/registro-presencial.test.ts`
- [X] T085 [P] [US2] Prueba de los componentes del registro presencial: el aviso de finalidad de los datos se muestra antes de los datos, con su marca de pendiente; correo opcional; selector de tipo del catálogo o "Documento fuera del catálogo" con clase y asunto; razón social y RUC juntos; aviso de "sin voucher" sin impedir el registro; sin campos de fecha ni de hora; cargo listo para imprimir con la clave, en `frontend/tests/registro-presencial.test.tsx`
- [X] T086 [P] [US2] Prueba end-to-end del registro presencial: ingreso sin correo con un PDF escaneado; oficio fuera del catálogo; trámite con costo sin voucher; impresión del cargo y reimpresión sin clave; el aviso de finalidad de los datos está visible; la prueba mide el tiempo desde abrir el formulario hasta ver el cargo, sin contar la subida, y exige ≤ 60 s (SC-002; H2-E1 a H2-E4), en `e2e/registro-presencial.spec.ts`

### Implementación de la historia 2

- [X] T087 [US2] Implementar `RegistrarPresencialUseCase` sobre el registro común (T056), con actor del contexto, `sin_voucher` y sin envío si no hay correo, en `backend/src/modules/recepcion/application/registrar-presencial.use-case.ts`
- [X] T088 [US2] Implementar `GenerarCargoUseCase`: con clave (verifica contra `expediente.clave_consulta_hash` antes de incluirla) o reimpresión (sin clave, con la leyenda, registra `CARGO_REIMPRESO`) (research D3), en `backend/src/modules/recepcion/application/generar-cargo.use-case.ts`
- [X] T089 [US2] Implementar los esquemas, el controlador y las rutas del personal para adjuntos, registro presencial y cargo, protegidas con `requerirRol('OPERADOR_MESA_PARTES')`; el cuerpo del registro rechaza campos de fecha u hora, en `backend/src/modules/recepcion/presentation/recepcion.schema.ts`, `recepcion.controller.ts` y `recepcion.routes.ts`
- [X] T090 [US2] Montar `rutas` de Recepción después de la autenticación y del cambio obligatorio de contraseña, en `backend/src/modules/recepcion/recepcion.module.ts` y `backend/src/aplicacion.ts`
- [X] T091 [P] [US2] Crear el cliente de la API del personal (adjuntos, registro con `Idempotency-Key`, cargo con clave y reimpresión), en `frontend/src/api/recepcion.ts`
- [X] T092 [US2] Crear la página `RegistroPresencial` (reutiliza `DatosAdministrado`, `SubidaAdjuntos` y `VistaCargo`) con su vista de impresión del cargo, la ruta `/recepcion/registro` solo para el Operador y su entrada en el menú de inicio, en `frontend/src/paginas/recepcion/RegistroPresencial.tsx`, `frontend/src/rutas.tsx` y `frontend/src/paginas/Inicio.tsx`

**Punto de control 4**: T082 a T086 pasan; QS-10 a QS-13 y QS-16 (registro) se cumplen en el
navegador; el registro presencial cronometrado toma ≤ 60 s sin el escaneo; las pruebas de US1
siguen en verde.

---

## Fase 5: Historia de usuario 3 — Revisar los ingresos virtuales (Prioridad: P2)

**Objetivo**: bandeja de ingresos virtuales, detalle con datos, condiciones congeladas,
documentos con su huella y estado de los envíos; descarga verificada; marcar como revisado;
reenvío de un cargo fallido; verificación periódica de los documentos; ninguna acción de
rechazo (FR-009, FR-012, FR-020, FR-024 a FR-026).

**Prueba independiente**: tras presentar tres trámites por la web, un operador los ve del más
antiguo al más reciente, abre uno, descarga sus documentos, lo marca como revisado y comprueba
los eventos y que no hay acción de rechazo (QS-14 a QS-17 y comprobaciones de la sección 3 del
quickstart).

### Pruebas de la historia 3 (escribir primero; deben fallar)

- [X] T093 [P] [US3] Pruebas unitarias con puertos en memoria: `MarcarRevisado` (solo virtual → si no, `NO_ES_VIRTUAL`; si ya está revisado no cambia nada; registra `INGRESO_REVISADO`; `data-model.md › expediente.revisado_en`, `expediente.revisado_por`); `ConsultarBandeja` (pendientes del más antiguo al más reciente; filtros de `canal`, `revision`, rango `desde`–`hasta` de la fecha de recepción en America/Lima, `tipoTramiteId` y búsqueda por `codigo`, FR-025); `DescargarDocumento` (pide la verificación de la huella **antes** de devolver el *stream*; si falla, registra `DOCUMENTO_ALTERADO` y lanza `DocumentoAlteradoError` sin devolver contenido; si no, registra `DOCUMENTO_DESCARGADO`); `VerificarDocumentos` (separa alterados, faltantes y huérfanos; nunca borra), en `backend/tests/unit/recepcion/bandeja.use-cases.test.ts`
- [X] T094 [P] [US3] Prueba de contrato de la bandeja (con sus filtros), el detalle (con los envíos y su `causa`), la descarga (`Digest`, 500 `DOCUMENTO_ALTERADO`), la revisión y el reenvío contra `backend/openapi/openapi.yaml`, en `backend/tests/contract/recepcion-bandeja.contract.test.ts`
- [X] T095 [P] [US3] Prueba de integración de la bandeja: tres ingresos virtuales en orden; filtros por rango de fechas (incluido el borde de medianoche en Lima), por tipo de trámite, por estado de revisión y búsqueda por código exacto (FR-025); abrir uno registra `EXPEDIENTE_CONSULTADO`; marcar revisado lo saca de los pendientes y registra quién y cuándo (H3-E3); un presencial → 409 `NO_ES_VIRTUAL`; `DELETE`, `PUT` y `PATCH` sobre un expediente y cualquier ruta de rechazo o devolución → 404 o 405 (FR-012, SC-005); reenvío de un envío `FALLIDO` (rechazo del destinatario en Mailpit) → nuevo envío sin clave y `NOTIFICACION_REENVIO_SOLICITADO`; reenvío de uno no fallido → 409; el detalle muestra `causa: CONFIGURACION` cuando corresponde; otro rol → 403 y `ACCESO_DENEGADO` (H3-E5), en `backend/tests/integration/recepcion/bandeja-virtual.test.ts`
- [X] T096 [P] [US3] Prueba de integración de la **integridad de los documentos** (FR-009, research D2): la descarga de un documento íntegro devuelve los mismos bytes y su `Digest`; tras alterar una copia en el volumen de prueba (cambiando antes el permiso), la descarga responde 500 `DOCUMENTO_ALTERADO` con **0 bytes del archivo** en el cuerpo y registra `DOCUMENTO_ALTERADO`; un archivo borrado → 500 y faltante; `verificarDocumentos()` reporta el alterado, el faltante y un archivo **huérfano** creado en `documentos/` sin fila, registra `DOCUMENTOS_VERIFICADOS` con las rutas relativas, y el huérfano **sigue en el disco** después, en `backend/tests/integration/recepcion/integridad-documentos.test.ts`
- [X] T097 [P] [US3] Prueba de los componentes de la bandeja y el detalle: orden y columnas (código, fecha y hora, tipo, administrado); filtros por fechas, tipo de trámite y estado de revisión, y búsqueda por código, reflejados en la URL; botón "Marcar como revisado"; descarga; estado de cada envío con el mensaje "Problema del servidor de correo: avise a TI" para `CONFIGURACION` y el botón "Reenviar" solo en `FALLIDO`; **no** hay botones de rechazar, devolver ni eliminar; aviso para TI ante `DOCUMENTO_ALTERADO`, en `frontend/tests/bandeja.test.tsx`
- [X] T098 [P] [US3] Prueba end-to-end de la bandeja: presentar tres trámites por la API pública; como operador, ver los tres pendientes en orden, abrir uno, descargar un documento, marcarlo como revisado y comprobar que deja la lista; buscar una acción de rechazo (no existe); con otro rol, acceso denegado (H3-E1 a H3-E5), en `e2e/bandeja-virtual.spec.ts`

### Implementación de la historia 3

- [X] T099 [US3] Implementar `ConsultarBandejaUseCase` y `ConsultarExpedienteUseCase` (detalle con datos del administrado, condiciones congeladas, documentos y `notificaciones.enviosDe`; registra `EXPEDIENTE_CONSULTADO`) y las consultas del repositorio con el índice de la bandeja, en `backend/src/modules/recepcion/application/consultar-bandeja.use-case.ts`, `consultar-expediente.use-case.ts` y `backend/src/modules/recepcion/infrastructure/postgres-expediente.repository.ts`
- [X] T100 [US3] Implementar `DescargarDocumentoUseCase` con `AlmacenDocumentos.leerVerificado` (T053): verifica la huella completa antes de enviar el primer byte y responde con `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` y `Digest`, en `backend/src/modules/recepcion/application/descargar-documento.use-case.ts`
- [X] T101 [US3] Implementar `MarcarRevisadoUseCase` (único `UPDATE` permitido sobre `expediente`), en `backend/src/modules/recepcion/application/marcar-revisado.use-case.ts`
- [X] T102 [US3] Implementar `ReenviarCargoUseCase`: arma el mensaje del cargo **sin** la clave (reimpresión) y llama a `notificaciones.reenviar` (FR-024), en `backend/src/modules/recepcion/application/reenviar-cargo.use-case.ts`
- [X] T103 [US3] Implementar `VerificarDocumentosUseCase` (alterados, faltantes y huérfanos, sin borrar; evento `DOCUMENTOS_VERIFICADOS`), la tarea semanal `DOCUMENTOS_VERIFICACION_CRON` en `pgboss-tareas.ts`, `verificarDocumentos()` en el `index.ts` y el comando, en `backend/src/modules/recepcion/application/verificar-documentos.use-case.ts`, `backend/src/modules/recepcion/infrastructure/pgboss-tareas.ts`, `backend/src/modules/recepcion/index.ts` y `backend/scripts/verificar-documentos.ts`
- [X] T104 [US3] Agregar las rutas de bandeja, detalle, descarga, revisión, envíos y reenvío, protegidas con `requerirRol('OPERADOR_MESA_PARTES')`; el manejador de errores traduce `DocumentoAlteradoError` a 500 problem+json, en `backend/src/modules/recepcion/presentation/recepcion.schema.ts`, `recepcion.controller.ts` y `recepcion.routes.ts`
- [X] T105 [US3] Agregar al cliente de la API del personal la bandeja, el detalle, la descarga, la revisión y el reenvío, en `frontend/src/api/recepcion.ts`
- [X] T106 [US3] Crear las páginas `Bandeja` y `DetalleExpediente` (con reimpresión del cargo y estado de los envíos), sus rutas solo para el Operador y la entrada en el menú, en `frontend/src/paginas/recepcion/Bandeja.tsx`, `DetalleExpediente.tsx`, `frontend/src/rutas.tsx` y `frontend/src/paginas/Inicio.tsx`

**Punto de control 5**: T093 a T098 pasan; QS-14 a QS-17 se cumplen en el navegador;
`npm run verificar-documentos` reporta los huérfanos sin borrarlos; las pruebas de US1 y US2
siguen en verde.

---

## Fase 6: Pulido y aspectos transversales

**Propósito**: rendimiento (SC-008), documentación de `docs/` y del README, verificación del
quickstart y validación final.

- [X] T107 [P] Crear el script k6 de 30 administrados presentando por la web (catálogo, código leído de Mailpit, confirmación, subida de un PDF de 200 KB con la etiqueta `subida:si`, envío), con umbrales `http_req_duration{subida:no}` p(95) ≤ 2000 ms y 0 % de errores (SC-008), en `perf/presentacion-virtual.k6.js`
- [X] T108 [P] Crear el script k6 de 30 operadores registrando en ventanilla con los usuarios de `sembrar-perf` (`noCookiesReset: true`, como en 001), con los mismos umbrales, en `perf/registro-presencial.k6.js`
- [X] T109 [P] Elevar `RATE_LIMIT_PUBLICO_*` para la prueba de carga, en `perf/.env.k6`
- [X] T110 Agregar los dos scripts nuevos al job `rendimiento` (cuatro scripts en total, con los dos archivos de Compose y k6 en la red de Caddy), en `.github/workflows/ci.yml`
- [X] T111 Ejecutar los cuatro scripts k6 y registrar p95, errores y, con una consulta sobre `notificaciones.envio` (`enviado_en - creado_en`), el percentil 95 de llegada de los cargos frente a SC-007 (≤ 5 min), en `specs/002-recepcion-expedientes/resultados-rendimiento.md` — **Hecha (2026-12-07)** en el entorno de desarrollo (laptop, Mailpit, concurrencia 10): SC-008 cumplido con los dos scripts de 002 y SC-007 cumplido (870 cargos, p95 11,17 s). Los scripts de 001 no se incluyeron en esta medición. Pendiente de repetir en el servidor del instituto con la concurrencia que permita su SMTP, y de anotar el hardware de la laptop.
- [X] T112 [P] Actualizar el README para TI: los dos secretos nuevos y cómo generarlos; la cuenta SMTP pendiente y su **requisito de despliegue** (exclusiva del sistema, sin copia en "Enviados" o con ese buzón restringido a TI, PENDIENTE con el instituto; research D13); el tiempo total de reintentos (12,3 a 18,2 h); `ADJUNTO_MAXIMO_CUERPO` junto a `ADJUNTO_MAXIMO_MB`; `dias-no-habiles.txt`; `npm run verificar-documentos` y que los huérfanos se reportan y no se borran; `docker-compose.pruebas.yml` solo para desarrollo; `documentos/` dentro del volumen respaldado; una sección **"Valores pendientes de validación por el instituto"** con cada valor inicial (D-01 y el modo de la fecha, horario y feriados, tamaños, formato del código, vigencia e intentos del código, reintentos, límites del formulario, cuenta SMTP y el texto del aviso de finalidad de los datos), dónde se cambia cada uno y que el aviso requiere poner `AVISO_DATOS_VALIDADO=true` cuando se valide, en `README.md`
- [X] T113 [P] Revisar y completar los cambios de `docs/` listados en el plan contra lo implementado (ADR-012 a ADR-014 con su estado, C4 nivel 2 y nivel 3, componentes y patrones con los nombres reales de los archivos), en `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md`, `docs/04-modelo-c4/Nivel2-DiagramadeContenedores.md`, `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`, `docs/02-arquitectura-software/componentes-arquitectonicos.md` y `docs/03-diseño-de-software/patrones-de-diseño.md`
- [X] T120 Regenerar los dos diagramas que incrustan los documentos de `docs/` (lo hace el responsable fuera de este flujo; esta tarea **no** edita los SVG desde el código): en `img/componentes-arquitectonicos.drawio.svg`, las relaciones Recepción → Administración (catálogo y condición ofrecible) y Notificaciones → Historial, y el rótulo "Envía el código de verificación y el cargo"; en `img/nivel2-contenedores.drawio.svg`, quitar la nota "[PENDIENTE: se confirma en el plan]" sobre el worker. Después, comprobar que cada diagrama coincide con el texto de Nivel 2, Nivel 3 y componentes (plan, tabla de `docs/`), en `img/componentes-arquitectonicos.drawio.svg` e `img/nivel2-contenedores.drawio.svg`
  - **Estado (2026-12-07):** hecha por la persona responsable: los dos diagramas `.drawio.svg` se regeneraron fuera de este flujo y se copiaron en `img/`. No se editaron desde el código.
- [X] T114 [P] Crear la checklist de seguridad de 002: validación por contenido y contenido activo; *zip bombs*; clave solo como Argon2id; censura de token, código y clave en los registros (búsqueda en los logs de una corrida E2E); AAD; cookie ignorada en `/publico/*`; límites y CGNAT; 413 de Caddy; documentos de solo lectura y huella antes de servir; gitleaks limpio; `npm audit`; requisito de la cuenta SMTP marcado como **pendiente**, en `specs/002-recepcion-expedientes/checklists/seguridad.md`
- [ ] T121 Prueba de usabilidad **manual** de SC-001 (fecha **PENDIENTE con el instituto**, que debe convocar a los participantes): preparar el guion (presentar un trámite gratuito con un documento, sin ayuda), reunir de 5 a 8 personas, cronometrar cada presentación sin contar la espera del correo de verificación y anotar si lo logró al primer intento; el criterio se cumple si el 90 % o más lo logra en 10 minutos o menos. Hasta que se haga, la validación lo marca como pendiente, en `specs/002-recepcion-expedientes/validacion.md`
  - **Estado (2026-12-07):** tarea MANUAL con fecha **PENDIENTE con el instituto**; el guion y la tabla están en `validacion.md`, donde SC-001 figura como no validado.
- [X] T115 Recorrer el quickstart completo (QS-1 a QS-23, la sección 2.1 con los 10 registros presenciales cronometrados de SC-002 y la sección 3) con el sistema levantado con `docker-compose.pruebas.yml` y registrar el resultado de cada escenario, con capturas de las E2E como evidencia, en `specs/002-recepcion-expedientes/validacion.md`
  - **Hecha con alcance parcial (actualizado 2026-12-08).** Hecho: los 10 registros cronometrados de 2.1 (SC-002 cumplido), el escenario 21 completo (datos guardados intactos y texto normalizado en el PDF del cargo, incluido el emoji del asunto) y la tabla de cobertura automática de los 23 escenarios. **Falta**: (a) la verificación manual de los parciales 1, 3, 6, 8, 9, 22 y 23; (b) recorrer a mano y anotar el resultado de los escenarios 2, 4, 5, 7 y 11 a 20, y la impresión e historial del 10; (c) las comprobaciones de la sección 3 (base, disco, historial y cambio de regla de fecha); (d) las capturas de las E2E como evidencia.
- [X] T116 Validación final: `typecheck`, `lint` y `depcruise` en backend y frontend; pruebas unitarias, de integración, de contrato, de componentes y E2E (002 y 001) en verde; gitleaks y `npm audit` limpios; la CI en verde; todas las tareas marcadas, en `specs/002-recepcion-expedientes/tasks.md`
  - **Estado (2026-12-08):** CI en verde tras el commit de la fase 6 y los posteriores, incluidas las 36 pruebas E2E y gitleaks; typecheck, lint, depcruise y pruebas en verde. `npm audit` (producción): 0 vulnerabilidades altas y 2 moderadas en `node-pg-migrate` → `glob` → `minimatch` (herramienta de migraciones, no del servidor en ejecución), riesgo aceptado y documentado en `checklists/seguridad.md`. **Excepción a "todas las tareas marcadas":** T121 sigue abierta porque depende de una fecha con el instituto.

---

## Dependencias y orden de ejecución

### Dependencias entre fases

- **Preparación (Fase 1)**: sin dependencias. T012 (prueba) antes de T013 a T015.
- **Base común (Fase 2)**: depende de la Fase 1. Bloquea todas las historias.
- **US1 (Fase 3)**: depende de la Fase 2. Construye el portal, la subida de adjuntos (T072,
  T075) y el límite de Caddy (T078), que US2 reutiliza.
- **US2 (Fase 4)**: depende de la Fase 2. Usa `SubirAdjuntoUseCase` y `subida.middleware.ts`
  de US1 (T072, T075) y los componentes `DatosAdministrado`, `SubidaAdjuntos` y `VistaCargo`
  (T080). Su dominio y su caso de uso (T082, T087, T088) pueden avanzar en paralelo con US1.
- **US3 (Fase 5)**: depende de la Fase 2 y de US1 (necesita ingresos virtuales; sus pruebas
  los crean por la API pública). T104 y T105 modifican archivos de US2 (T089, T091), así que van
  después de ellos.
- **Pulido (Fase 6)**: depende de todas las historias. T120 (diagramas) no depende del código y puede hacerse en cualquier momento. T121 (SC-001) depende de una fecha PENDIENTE con el instituto y no bloquea la integración a `main`.
- **T118** (E2E del aviso) se escribe en US1; su paso del registro presencial pasa cuando US2 esté lista (T092).

### Orden recomendado

Fase 1 → Fase 2 → **US1 (MVP)** → US2 → US3 → Fase 6.

### Dentro de cada fase

- Las pruebas se escriben primero y **deben fallar** antes de implementar.
- Dominio → infraestructura → casos de uso → presentación → composición → frontend.
- Cada fase cierra con su punto de control antes de pasar a la siguiente.

### Tareas que tocan el mismo archivo (no paralelas entre sí)

- `backend/src/aplicacion.ts`: T047 → T057 → T077 → T090.
- `backend/src/main.ts`: T047 → T057.
- `backend/src/modules/recepcion/recepcion.module.ts`: T057 → T077 → T090.
- `backend/src/modules/recepcion/infrastructure/pgboss-tareas.ts`: T074 → T103.
- `backend/src/modules/recepcion/infrastructure/postgres-expediente.repository.ts`: T054 → T099.
- `backend/src/modules/recepcion/presentation/recepcion.*.ts`: T089 → T104.
- T119 (lector del aviso) va **antes** de T076, que monta `GET /publico/aviso-datos` con él; T117 (el archivo) va antes de T119.
- `frontend/src/rutas.tsx`: T081 → T092 → T106; `frontend/src/paginas/Inicio.tsx`: T092 → T106.
- `frontend/src/api/recepcion.ts`: T091 → T105.
- `.github/workflows/ci.yml`: T005 → T110.

### Oportunidades de paralelismo

- Fase 1: T002 a T011 y T117 en paralelo después de T001; luego T012 y, cuando falle, T013 → T014 →
  T015.
- Fase 2: todas las pruebas T016 a T034 en paralelo. Luego T037, T038, T039 y T048 en paralelo
  (módulos distintos); después del dominio de Notificaciones (T039), T041 a T044 en paralelo;
  después del dominio de Recepción (T048), T049 a T055 en paralelo.
- US1: T058 a T067 y T118 en paralelo; T070, T075, T078 y T079 en paralelo con el resto de la
  implementación.
- US2: T082 a T086 en paralelo; T091 en paralelo con T087 a T090.
- US3: T093 a T098 en paralelo.
- Fase 6: T107, T108, T109, T112, T113, T114 y T120 en paralelo.

---

## Ejemplo de paralelismo: base común

```bash
# Pruebas de Notificaciones a la vez (deben fallar):
Tarea: "T019 clasificarErrorSmtp en backend/tests/unit/notificaciones/clasificar-error-smtp.test.ts"
Tarea: "T021 AES-GCM con AAD en backend/tests/unit/notificaciones/aes-gcm.cifrador.test.ts"
Tarea: "T024 Tiempo real de reintentos en backend/tests/integration/notificaciones/reintentos-pgboss.test.ts"
Tarea: "T025 Censura de pino en backend/tests/unit/shared/redaccion.test.ts"

# Infraestructura de Recepción a la vez (después de T048):
Tarea: "T051 Validador de documentos en backend/src/modules/recepcion/infrastructure/validador-documento.ts"
Tarea: "T052 WinAnsi y cargo PDF en backend/src/modules/recepcion/infrastructure/win-ansi.ts y cargo-pdf.ts"
Tarea: "T053 Almacén en el volumen en backend/src/modules/recepcion/infrastructure/volumen-almacen-documentos.ts"
```

## Ejemplo de paralelismo: historia 1

```bash
Tarea: "T061 Portal de punta a punta en backend/tests/integration/recepcion/portal-publico.test.ts"
Tarea: "T063 Cookie del personal en rutas públicas en backend/tests/integration/recepcion/rutas-publicas-sin-sesion.test.ts"
Tarea: "T066 E2E de la presentación virtual en e2e/presentacion-virtual.spec.ts"
Tarea: "T067 E2E del 413 de Caddy en e2e/limites-proxy.spec.ts"
```

---

## Estrategia de implementación

### Primero el MVP (solo la historia 1)

1. Fase 1: preparación → punto de control 1.
2. Fase 2: base común → punto de control 2 (Notificaciones funcionando con Mailpit, el
   historial con el actor `ADMINISTRADO` y el registro común probado con la base real).
3. Fase 3: US1 → **punto de control 3: detenerse y validar** la presentación virtual de forma
   independiente.
4. Hacer una demostración si está listo.

### Entrega incremental

1. Preparación + base común → base lista.
2. \+ US1 → canal virtual oficial (MVP).
3. \+ US2 → ventanilla digitalizada.
4. \+ US3 → bandeja de ingresos virtuales; con esto, el sistema queda listo para Derivación
   (003).
5. Pulido → rendimiento, seguridad y documentación operativa.

---

## Notas

- [P] = archivos distintos y sin dependencias pendientes.
- [USn] = trazabilidad con la historia de la spec.
- Hacer un commit por tarea o por grupo lógico. Integrar a `main` solo con la CI en verde
  (constitución, puertas 1 a 5).
- Ninguna tarea agrega reglas de negocio no especificadas. Los valores pendientes de validación
  (modo de la fecha de presentación, horario, feriados, tamaños, formato del código,
  reintentos, límites y la cuenta SMTP) quedan en variables de entorno o en archivos de
  configuración.
- Ninguna tarea crea una acción para rechazar, devolver ni eliminar un ingreso (FR-012,
  Principio V).
