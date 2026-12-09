# Guía de validación: Recepción y registro de expedientes

Guía para comprobar de punta a punta que la funcionalidad cumple la [spec](spec.md). Los
endpoints están en [contracts/openapi.yaml](contracts/openapi.yaml), las tablas en
[data-model.md](data-model.md) y las decisiones en [research.md](research.md). Se apoya en la
[guía de 001](../001-base-administracion/quickstart.md), que explica cómo levantar el sistema y
crear el administrador inicial.

## Requisitos previos

- Lo mismo que en 001: Docker Engine con Compose v2, Node.js 26 y un `.env` con sus secretos.
- **Dos secretos nuevos en `.env`** (32 bytes aleatorios cada uno; nunca se versionan):

  ```bash
  echo "SECRETO_VERIFICACION=$(openssl rand -base64 32)" >> .env
  echo "CLAVE_CIFRADO_NOTIFICACIONES=$(openssl rand -base64 32)" >> .env
  ```
- En **desarrollo y pruebas**, el correo va al servidor de pruebas Mailpit, que no entrega nada a
  nadie (research D7). Su bandeja se ve en `http://localhost:8025`.
- En **producción**, `SMTP_SERVIDOR`, `SMTP_PUERTO`, `SMTP_USUARIO`, `SMTP_CLAVE` y
  `CORREO_REMITENTE` apuntan a la cuenta institucional, que está pendiente (supuesto de la spec).
  **Requisito de despliegue**: una cuenta exclusiva del sistema, sin copia en "Enviados" o con
  ese buzón restringido a TI, porque el primer correo lleva la clave de consulta (research D13;
  **PENDIENTE** con el instituto).
- `ADJUNTO_MAXIMO_CUERPO` (límite de Caddy para las rutas de adjuntos, inicial `11MB`) debe ser
  algo mayor que `ADJUNTO_MAXIMO_MB` (research D10).

## 1. Levantar el sistema con el correo de pruebas

```bash
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build --wait
docker compose exec backend npm run crear-admin-inicial          # si la base es nueva
```

Desde la aplicación, como administrador:

1. Cree un operador de Mesa de Partes.
2. Registre dos tipos de trámite (001, escenario 10): uno **gratuito sin requisitos** y otro
   **con costo**, por ejemplo S/ 15.00.

## 2. Escenarios manuales

La columna "Spec" usa la forma **Hn-Ek**: historia *n*, escenario de aceptación *k*.

| # | Pasos | Resultado esperado | Spec |
|---|---|---|---|
| 1 | Sin sesión, abrir `https://localhost/tramites` | Solo los tipos ofrecibles, con requisitos, costo ("Gratuito") y plazo; sin el área destino | H1-E1, FR-001, FR-002 |
| 2 | Presentar el trámite gratuito: datos, pedir el código, leerlo en Mailpit, confirmarlo, adjuntar un PDF y enviar | Cargo en pantalla con el código `EXP-2026-000001`, la fecha y hora reales, la lista de documentos con su huella y la **clave de consulta**. Al poco tiempo llega a Mailpit el correo con el cargo en PDF y la clave | H1-E2, FR-013, FR-016, FR-023 |
| 3 | Escribir un código de verificación incorrecto; luego pedir otro | Mensaje del motivo y de los intentos que quedan; los datos y los archivos ya subidos se conservan | H1-E4, FR-004 |
| 4 | Adjuntar un `.exe` renombrado como `.pdf`, un PDF con contraseña, un PDF con JavaScript o con un archivo incrustado, un ZIP con un ZIP dentro, un ZIP con ese PDF con JavaScript y un archivo de 11 MB | Cada uno se rechaza con su motivo en lenguaje sencillo; el del PDF con contenido activo sugiere "Imprimir como PDF" (en el ZIP, nombra la entrada); el de 11 MB lo corta Caddy (413) con el mismo mensaje que el límite de la aplicación; el formulario sigue abierto | H1-E5, FR-007 |
| 5 | Presentar el trámite con costo sin voucher | El formulario no se envía y explica que el voucher es obligatorio | H1-E3, FR-005 |
| 6 | Presentar "Otro documento (fuera del catálogo)" con la clase "Denuncia", un asunto y un PDF; repetir con la clase "Oficio" en nombre de una entidad, con razón social y RUC | Expedientes con código y cargo, sin condiciones ni voucher; el segundo muestra la razón social y el RUC; los dos aparecen en la bandeja | H1-E7, FR-011, FR-019 |
| 7 | Enviar dos veces el mismo formulario (doble clic o recargar) | Un solo expediente; el segundo envío devuelve el mismo, sin la clave | Caso límite, research D8 |
| 8 | Cambiar el costo del tipo con costo (001) y abrir un expediente anterior | Muestra el costo de cuando se presentó | H1-E6, FR-018 |
| 9 | `docker compose stop mailpit` y presentar un trámite; volver a levantar Mailpit | El registro y el cargo en pantalla funcionan; el envío queda PENDIENTE, se reintenta solo y termina ENVIADO. El historial muestra los intentos | H1-E8, FR-023 |
| 10 | Como operador: registrar un ingreso presencial sin correo, con un PDF escaneado; imprimir el cargo | Código y cargo con la clave; ningún envío programado; el historial registra al operador con su rol y su área. Cronometrar: ≤ 60 s sin contar el escaneo | H2-E1, H2-E3, SC-002 |
| 11 | Registrar en ventanilla un trámite con costo sin voucher | Se recibe igual y el cargo dice "Recibido sin voucher" | H2-E4, FR-012 |
| 12 | Registrar un oficio fuera del catálogo, de una entidad, con razón social y RUC | Expediente con la clase "Oficio", su asunto y los datos de la entidad | H2-E2, FR-011, FR-019 |
| 13 | Reimprimir un cargo desde el detalle del expediente | El mismo cargo, con la misma fecha y hora, con la leyenda "Reimpresión" y **sin** la clave; evento `CARGO_REIMPRESO` | Caso límite, FR-017 |
| 14 | Abrir la bandeja de ingresos virtuales | Los pendientes, del más antiguo al más reciente; abrir uno, descargar un documento y marcarlo como revisado; deja de estar pendiente. *003: la descarga vale mientras el ingreso no se derive ([003, quickstart](../003-derivacion-expedientes/quickstart.md)); derivarlo también lo marca como revisado.* | H3-E1 a H3-E3, FR-025, FR-026 |
| 15 | Buscar en la bandeja y en el detalle una acción para rechazar, devolver o eliminar | No existe. *003: "Derivar" y la devolución entre áreas son de la 003; sigue sin existir rechazar, eliminar ni devolver al administrado.* | H3-E4, FR-012, SC-005 |
| 16 | Con un usuario que no es Operador, abrir `/recepcion/bandeja` y `POST /api/v1/recepcion/expedientes` | 403 y evento `ACCESO_DENEGADO` | H2-E6, H3-E5 |
| 17 | Presentar con un destinatario que Mailpit rechaza en `RCPT TO` (Mailpit con `MP_SMTP_ALLOWED_RECIPIENTS` que no lo incluya, p. ej. `rechazado@prueba.pe`) y pulsar "Reenviar" en el detalle | El envío queda FALLIDO al primer intento con causa `DESTINATARIO`; el reenvío crea un envío nuevo sin la clave y el evento `NOTIFICACION_REENVIO_SOLICITADO` | FR-024, research D7 |
| 18 | Pedir 4 códigos para un mismo correo en una hora | El cuarto responde 429 con un mensaje que indica cuándo reintentar | FR-022 |
| 19 | Con una clave SMTP errónea (`SMTP_CLAVE=mala` y Mailpit con autenticación, `MP_SMTP_AUTH`) presentar un trámite | El envío **no** queda FALLIDO: sigue PENDIENTE y se reintenta; el log muestra `alerta: "SMTP_CONFIGURACION"` y el detalle del expediente dice "Problema del servidor de correo: avise a TI" | research D7 |
| 20 | Con sesión de operador abierta en el mismo navegador, presentar un trámite por `/tramites` | El expediente es VIRTUAL y sus eventos tienen actor `ADMINISTRADO`/`ANONIMO`, nunca el operador | research D12 |
| 21 | Presentar un trámite con nombres `Łukasz Ğüneş` y asunto con un emoji | El registro no falla; el cargo PDF muestra `Lukasz Günes` y `?` en lugar del emoji; los datos guardados siguen intactos | research D3 |
| 22 | Abrir el portal (`/tramites/presentar`) y el registro presencial | Antes de pedir los datos se muestra el aviso de finalidad del tratamiento de los datos, con la marca "Texto pendiente de validación institucional" mientras `AVISO_DATOS_VALIDADO=false`. Cambiar el texto en `backend/config/aviso-finalidad-datos.txt`, reconstruir el backend y comprobar que se ve el texto nuevo | FR-019, research D12 |
| 23 | `docker compose stop mailpit` y pedir un código de verificación | La petición responde igual (el envío es asíncrono); el formulario muestra el aviso "si el código no llega en unos minutos, … pida otro código más tarde o presente su trámite en ventanilla" | Caso límite "correo caído al pedir el código", research D6 |

### 2.1 Registro presencial cronometrado (SC-002, manual)

Un operador que conoce el sistema hace **10 registros presenciales** seguidos, cada uno con datos
distintos y un PDF ya escaneado (el escaneo no se cronometra). Para cada registro se anota el
tiempo desde que abre el formulario vacío hasta que ve el cargo en pantalla:

| Registro | Tipo (catálogo / fuera del catálogo) | Con correo | Tiempo (s) |
|---|---|---|---|
| 1 a 10 | Mezclar al menos 3 fuera del catálogo y 3 sin correo | | |

**Resultado esperado**: los 10 tiempos son de 60 s o menos (SC-002). La tabla completa se copia
en `validacion.md`.

## 3. Comprobaciones en la base, en el disco y en el historial

```bash
# Expedientes y su fecha de presentación con la regla aplicada (FR-015)
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT codigo, canal, recibido_en, fecha_presentacion, regla_fecha_presentacion FROM recepcion.expediente ORDER BY correlativo;"

# La clave de consulta nunca está legible (FR-017): solo hashes Argon2id
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT codigo, left(clave_consulta_hash, 10) FROM recepcion.expediente;"

# Ningún contenido de correo pendiente de un envío terminado (research D13)
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT estado, count(*), count(contenido_cifrado) AS con_contenido FROM notificaciones.envio GROUP BY estado;"

# Documentos de solo lectura y que coinciden con su huella (FR-008, FR-009)
docker compose exec backend sh -c 'ls -l /datos/documentos/*/*/ | head'
docker compose exec backend npm run verificar-documentos
# Huérfanos: un archivo sin fila se reporta y NO se borra (research D2)
docker compose exec -u root backend sh -c 'echo x > /datos/documentos/huerfano-prueba'
docker compose exec backend npm run verificar-documentos     # lo lista en "huerfanos"
docker compose exec -u root backend rm /datos/documentos/huerfano-prueba
# Descarga de un documento alterado: 500 DOCUMENTO_ALTERADO sin entregar ningún byte del archivo
# (alterar una copia en una base de pruebas, nunca en producción)

# Eventos de la funcionalidad (FR-027, FR-028)
docker compose exec postgres psql -U postgres -d mesa_partes -c \
  "SELECT secuencia, accion, actor_tipo, actor_nombre_usuario, entidad_etiqueta FROM historial.evento WHERE entidad_tipo IN ('EXPEDIENTE','NOTIFICACION','VERIFICACION_CORREO') ORDER BY secuencia;"
```

**Resultados esperados**:

- Los expedientes virtuales tienen `actor_tipo = ADMINISTRADO` con `DNI …`, y los presenciales
  `USUARIO` con su rol y su área.
- Ningún evento contiene la clave, el código de verificación ni el token.
- No hay eventos `VERIFICACION_CORREO_CONFIRMADA`: la confirmación aparece en el detalle de
  `EXPEDIENTE_REGISTRADO` (`verificacionCorreo`).
- `docker compose logs backend | grep -E "x-token-envio|claveConsulta|codigoVerificacion"`
  solo muestra `[oculto]`, nunca los valores (research D5).
- La verificación de integridad del historial (001, escenario 14) sigue respondiendo CORRECTA.

**Cambio de regla (FR-015)**: con `FECHA_PRESENTACION_MODO=SIGUIENTE_DIA_HABIL` y el backend
reiniciado, un ingreso virtual hecho fuera del horario recibe como fecha de presentación el
siguiente día hábil. Los expedientes anteriores conservan su fecha y su regla.

## 4. Pruebas automáticas

```bash
cd backend
npm run typecheck && npm run lint && npm run depcruise
npm run test:unit            # código, fecha de presentación, validación de adjuntos, clave, idempotencia
npm run test:integration     # PostgreSQL, Redis y Mailpit reales (Testcontainers)
npm run test:contract        # respuestas contra openapi.yaml (incluidas las rutas públicas)

cd ../frontend
npm run typecheck && npm run lint && npm run test   # catálogo, asistente, registro presencial, bandeja

cd ../e2e                    # con el sistema levantado con docker-compose.pruebas.yml y una base NUEVA
npx playwright test          # presentación virtual, registro presencial y bandeja (más las de 001)
```

Las end-to-end leen los códigos y los cargos en la API de Mailpit (`http://localhost:8025/api/v1/`).

**Rendimiento (SC-008)**:

```bash
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml \
  --env-file .env --env-file perf/.env.k6 up -d --build --wait
docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json
k6 run perf/presentacion-virtual.k6.js   # 30 administrados presentando por la web
k6 run perf/registro-presencial.k6.js    # 30 operadores registrando en ventanilla
```

El umbral es `http_req_duration{subida:no}` con p(95) ≤ 2000 ms y 0 % de errores. Las subidas de
archivos llevan la etiqueta `subida:si` y se miden aparte, porque SC-008 no las cuenta.
`perf/.env.k6` también eleva los límites del formulario público (`RATE_LIMIT_PUBLICO_*`).
