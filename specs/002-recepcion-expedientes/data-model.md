# Modelo de datos: Recepción y registro de expedientes

**Funcionalidad**: [spec.md](spec.md) · **Decisiones**: [research.md](research.md) · **Base**:
[modelo de datos de 001](../001-base-administracion/data-model.md)

Se aplican las mismas reglas que en 001:

- Cada módulo tiene su esquema y nunca lee ni escribe el de otro módulo (C4 nivel 3, regla 3).
  Las referencias entre esquemas son lógicas (un `uuid` sin FK).
- Las fechas son `timestamptz`, tomadas del reloj del servidor (America/Lima).
- Los identificadores son `uuid` v7.
- **Nada se borra (FR-031)**: el rol `app_mesa_partes` no tiene `DELETE` sobre las tablas de
  negocio. Las únicas excepciones son los datos efímeros que nunca pertenecieron a un expediente
  (`adjunto_temporal` y `verificacion_correo`, research D10).

## Esquema `recepcion` (módulo Recepción)

### `expediente`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `codigo` | text | **UNIQUE**, inmutable (un disparador rechaza su cambio). Formato `CODIGO_EXPEDIENTE_FORMATO`, inicial `EXP-AAAA-NNNNNN` (FR-013, research D4) |
| `anio`, `correlativo` | integer | Año de recepción (America/Lima) y número del año; UNIQUE (`anio`, `correlativo`) |
| `canal` | text | `VIRTUAL` \| `PRESENCIAL` |
| `recibido_en` | timestamptz | Fecha y hora **reales** de recepción, del servidor; no editable (FR-014) |
| `fecha_presentacion` | date | Calculada al registrar (FR-015, research D9) |
| `regla_fecha_presentacion` | text | `MISMA_FECHA` \| `SIGUIENTE_DIA_HABIL`: el modo aplicado a este expediente |
| `tipo_tramite_id` | uuid, nulo | Tipo del catálogo (referencia lógica a `administracion.tipo_tramite`) |
| `condicion_tipo_tramite_id` | uuid, nulo | Versión de condiciones congelada (FR-018; referencia lógica a `administracion.condicion_tipo_tramite`) |
| `condiciones` | jsonb, nulo | Copia inmutable de lo congelado: `{nombreTipo, numeroVersion, requisitos[], costo, plazoDiasHabiles, areaDestinoId}`. Permite mostrarlas sin consultar a otro módulo |
| `clase_documento` | text, nulo | `OFICIO` \| `DOCUMENTO_EXTERNO` \| `DENUNCIA` \| `OTRO` (fuera del catálogo, FR-011) |
| `asunto` | text, nulo | De 3 a 300 caracteres; obligatorio fuera del catálogo |
| `sin_voucher` | boolean | `true` si es presencial, tiene costo y no trajo voucher (FR-012) |
| `clave_consulta_hash` | text | Argon2id (formato PHC) de la clave de consulta. La clave **nunca** se guarda legible (FR-017, research D5) |
| `clave_idempotencia` | uuid | **UNIQUE**; viene de la cabecera `Idempotency-Key` (research D8) |
| `registrado_por` | uuid, nulo | Operador que registró (presencial); nulo en el canal virtual |
| `revisado_en`, `revisado_por` | timestamptz, uuid, nulos | Solo en el canal virtual: cuándo y quién lo marcó como revisado (FR-026) |
| `creado_en` | timestamptz | |
| `derivado_en`, `derivado_por` | timestamptz, uuid, nulos | Agregadas por la [003](../003-derivacion-expedientes/data-model.md) (migración 008): primera derivación del ingreso, en cualquiera de los dos canales |

**Restricciones**:

- `CHECK ((derivado_en IS NULL) = (derivado_por IS NULL))` (003).
- Índice parcial `expediente_por_derivar` sobre `recibido_en`, con `derivado_en IS NULL` (003).
- `CHECK ((tipo_tramite_id IS NOT NULL AND condicion_tipo_tramite_id IS NOT NULL AND condiciones IS NOT NULL AND clase_documento IS NULL) OR (tipo_tramite_id IS NULL AND clase_documento IS NOT NULL AND asunto IS NOT NULL))`:
  o es del catálogo, o está fuera de él.
- `CHECK (canal = 'VIRTUAL' OR (revisado_en IS NULL AND revisado_por IS NULL))`.
- `CHECK (NOT sin_voucher OR canal = 'PRESENCIAL')`: un ingreso virtual con costo siempre trae
  voucher (FR-005).

**Permisos y protección**:

- El rol de la aplicación tiene `SELECT` e `INSERT`, y `UPDATE` **solo** sobre `revisado_en` y
  `revisado_por`. La 003 agrega `derivado_en` y `derivado_por`.
- Un disparador rechaza cualquier otro `UPDATE` y todo `DELETE`. Desde la 003 permite además fijar
  la derivación, una sola vez, como la revisión.

**Estados** (en esta funcionalidad):

```text
VIRTUAL:     REGISTRADO ──marcar revisado──▶ REVISADO     (no hay rechazo, FR-012)
PRESENCIAL:  REGISTRADO
```

El estado de revisión se deriva de `revisado_en`. Los estados del recorrido (derivado, observado,
atendido…) llegan con las funcionalidades 003 a 005.

### `administrado`

Datos de quien presenta, **uno por expediente**. Se guarda tal como lo declaró al presentar; si
la misma persona presenta otro trámite, se crea otra fila. No hay cuenta ni ficha única.

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `expediente_id` | uuid | FK → `expediente`, **UNIQUE** |
| `tipo_documento` | text | `DNI` \| `CE` \| `PASAPORTE` (FR-019) |
| `numero_documento` | text | DNI: 8 dígitos; CE: de 9 a 12 caracteres alfanuméricos; pasaporte: de 6 a 15 caracteres alfanuméricos |
| `nombres`, `apellidos` | text | De 1 a 100 caracteres cada uno, sin espacios en los extremos |
| `correo` | text, nulo | Obligatorio en el canal virtual (`CHECK`). Guardado en minúsculas |
| `correo_verificado` | boolean | `true` en el canal virtual (FR-004); `false` en el presencial |
| `telefono` | text, nulo | De 6 a 15 dígitos, con `+` opcional |
| `razon_social`, `ruc` | text, nulos | Juntos o ninguno (`CHECK`); el RUC tiene 11 dígitos. Solo si presenta en nombre de una entidad (FR-019) |
| `creado_en` | timestamptz | |

El rol de la aplicación solo tiene `SELECT` e `INSERT`, sin `UPDATE`.

### `documento`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK; es también el nombre del archivo en el volumen (research D2) |
| `expediente_id` | uuid | FK → `expediente` |
| `clase` | text | `SOLICITUD` \| `DOCUMENTO` \| `VOUCHER` \| `DIGITALIZADO` |
| `nombre_original` | text | De 1 a 255 caracteres; nombre que tenía el archivo al subirlo (solo para mostrar) |
| `tipo_mime` | text | `application/pdf` \| `application/zip` (detectado por contenido, research D1) |
| `tamano_bytes` | integer | > 0 y ≤ el máximo por archivo |
| `sha256` | bytea | 32 bytes; la huella (FR-008) |
| `ruta` | text | Relativa al volumen: `documentos/AAAA/MM/<id>` |
| `incorporado_en` | timestamptz | |
| `incorporado_por_tipo` | text | `ADMINISTRADO` \| `USUARIO` |
| `incorporado_por_id` | uuid, nulo | Usuario del personal; nulo si lo incorporó el administrado |

**Reglas**:

- `UNIQUE (expediente_id, sha256)`: el mismo archivo una sola vez por expediente (caso límite).
- El rol de la aplicación solo tiene `SELECT` e `INSERT`; un disparador rechaza `UPDATE` y
  `DELETE` (Principio II).
- En el disco, el archivo tiene permiso `0440` y nunca se reemplaza.
- Antes de servir una descarga, se recalcula el SHA-256 del archivo completo y se compara con
  `sha256`; si no coincide, no se envía nada (research D2).
- Un archivo de `documentos/` sin fila en esta tabla es **huérfano**: la verificación semanal lo
  reporta y no lo borra (research D2).

### `correlativo`

| Campo | Tipo | Reglas |
|---|---|---|
| `anio` | integer | PK |
| `ultimo` | integer | Último número asignado; se incrementa en la misma transacción del registro, lo más tarde posible: después de las validaciones y bloqueos, justo antes del `INSERT` del expediente (research D4) |

El rol de la aplicación tiene `SELECT`, `INSERT` y `UPDATE`.

### `adjunto_temporal` *(efímero)*

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK; nombre del archivo en `/datos/temporal/` |
| `token_envio_hash` | bytea, nulo | Dueño en el canal virtual (SHA-256 del token, research D6) |
| `usuario_id` | uuid, nulo | Dueño en el canal presencial (el operador) |
| `clase` | text | Igual que en `documento` |
| `nombre_original`, `tipo_mime`, `tamano_bytes`, `sha256` | | Igual que en `documento`; ya validados |
| `creado_en`, `expira_en` | timestamptz | Vence a las `ADJUNTO_TEMPORAL_HORAS` (2 h) |
| `usado_en` | timestamptz, nulo | Cuándo pasó a ser un `documento` |

- `CHECK` de que tenga exactamente un dueño (el token o el usuario).
- La tarea de limpieza borra el archivo y la fila de los no usados y vencidos (research D10). El
  rol de la aplicación tiene `DELETE` **solo** sobre esta tabla y sobre `verificacion_correo`.

### `verificacion_correo` *(efímera)*

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `correo` | text | En minúsculas |
| `codigo_hmac` | bytea | `HMAC-SHA256(SECRETO_VERIFICACION, id ‖ código)`; el código nunca se guarda (research D6) |
| `creada_en`, `codigo_expira_en` | timestamptz | El código vence a los 10 minutos (configurable) |
| `intentos` | integer | De 0 al máximo configurable (5); al llegar al máximo, bloquea la verificación |
| `confirmada_en` | timestamptz, nulo | |
| `token_hash` | bytea, nulo | SHA-256 del token de envío; **UNIQUE** |
| `token_expira_en` | timestamptz, nulo | 60 minutos después de confirmar |
| `usada_en` | timestamptz, nulo | Cuándo se registró el expediente con este token (un solo uso) |
| `expediente_id` | uuid, nulo | El expediente registrado con este token. Si el envío se repite con la misma clave de idempotencia, se responde con este expediente |
| `ip` | inet | Para los límites por origen (FR-022) |

Índice por (`correo`, `creada_en`) para el límite de 3 códigos por correo cada hora.

**Ciclo de vida**:

```text
CREADA ─código correcto─▶ CONFIRMADA ─registro─▶ USADA
  │ 5 intentos fallidos o 10 min        │ 60 min sin usar
  ▼                                     ▼
BLOQUEADA / VENCIDA                  VENCIDA        → limpieza a las 24 h
```

## Esquema `notificaciones` (módulo Notificaciones)

### `envio`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK; el trabajo de pg-boss solo lleva este `id` |
| `plantilla` | text | `CODIGO_VERIFICACION` \| `CARGO_RECEPCION` |
| `destinatario` | text | Correo en minúsculas |
| `referencia_tipo`, `referencia_id`, `referencia_etiqueta` | text, uuid, text | A qué se refiere el envío, sin FK. Por ejemplo `EXPEDIENTE`, su id y su código. Recepción consulta por referencia (FR-024) |
| `estado` | text | `PENDIENTE` → `ENVIADO` \| `FALLIDO` |
| `intentos` | integer | ≥ 0 |
| `ultimo_error` | text, nulo | El mensaje del servidor SMTP, recortado a 500 caracteres. Nunca el contenido del correo |
| `contenido_cifrado` | bytea, nulo | Asunto, texto, HTML y adjuntos, cifrados con AES-256-GCM (incluye el vector inicial y la etiqueta de autenticación), con el `id` del envío como AAD: no se puede descifrar en otra fila. Se pone en `NULL` al terminar (research D13) |
| `ultima_causa` | text, nulo | `DESTINATARIO` \| `CONFIGURACION` \| `TEMPORAL` \| `CONTENIDO_INVALIDO` (research D7, D13) |
| `incluye_clave` | boolean | `true` solo en el primer cargo (FR-017); los reenvíos van en `false` |
| `reenvio_de` | uuid, nulo | FK → `envio`: el envío fallido que se reenvía (FR-024) |
| `creado_en`, `enviado_en`, `fallido_en` | timestamptz | |

- `CHECK (estado = 'PENDIENTE' OR contenido_cifrado IS NULL)`: el contenido no sobrevive al
  envío.
- El rol de la aplicación tiene `SELECT`, `INSERT` y `UPDATE` (estado, intentos, error, fechas
  y `contenido_cifrado`), sin `DELETE`.

**Estados**:

```text
PENDIENTE ─envío aceptado por el servidor SMTP─▶ ENVIADO
    │ error temporal o de configuración SMTP → reintento (hasta 8 intentos, research D7);
    │   los de configuración generan además una alerta
    ├─ rechazo del destinatario (5xx en RCPT TO) ─▶ FALLIDO
    ├─ contenido que no se descifra (AAD) ────────▶ FALLIDO
    └─ reintentos agotados ───────────────────────▶ FALLIDO ─reenvío (FR-024)─▶ nuevo envío PENDIENTE (reenvio_de)
```

Con la configuración inicial (`retryDelay` 360 s, tope 6 h, 7 reintentos), un envío llega a
`FALLIDO` por reintentos agotados entre 12,3 y 18,2 horas después de programado (research D7).

## Cambios en el esquema `historial` (módulo Historial)

Detalle en research D11. Solo se reemplaza la restricción; no cambia ninguna fila ni la cadena.

| Elemento | Antes | Después |
|---|---|---|
| `evento_actor_tipo_valido` | `USUARIO`, `SISTEMA`, `ANONIMO` | + `ADMINISTRADO` |
| `entidad_tipo` (catálogo del dominio) | `USUARIO`, `AREA`, `TIPO_TRAMITE`, `SESION`, `HISTORIAL` | + `EXPEDIENTE`, `NOTIFICACION`, `VERIFICACION_CORREO` |
| `accion` (catálogo del dominio) | Acciones de 001 | + las 13 acciones de research D11 |

La confirmación del código **no** tiene evento propio (FR-027 no la exige): queda en
`verificacion_correo.confirmada_en` y en el detalle de `EXPEDIENTE_REGISTRADO`
(`verificacionCorreo: { id, confirmadaEn }`, research D6 y D11).

**Actor de cada actuación (FR-028)**:

| Actuación | `actor_tipo` | Identificación |
|---|---|---|
| Pedir un código de verificación | `ANONIMO` | Correo enmascarado (`j***@dominio`) |
| Registrar un expediente y sus documentos (virtual) | `ADMINISTRADO` | `DNI 12345678` (tipo y número de documento) |
| Registro presencial, consulta, descarga, revisión, reimpresión y reenvío | `USUARIO` | Usuario, rol y área vigentes (FR-013 de 001) |
| Resultado de un envío, verificación de documentos, limpieza | `SISTEMA` | — |

## Relaciones

```text
recepcion.expediente 1 ── 1 administrado
recepcion.expediente 1 ──< documento
recepcion.expediente ··· administracion.condicion_tipo_tramite   (lógica, por id + copia en `condiciones`)
recepcion.expediente ··· notificaciones.envio                    (lógica, por referencia)
recepcion.verificacion_correo 1 ──o expediente                    (lógica, por `expediente_id`)
historial.evento ··· todos                                       (por entidad_tipo + entidad_id)
```

## Correspondencia con los requisitos

| Requisito | Dónde se cumple |
|---|---|
| FR-001, FR-002 | `administracion.catalogo.tiposOfrecibles()` (con caché, ADR-006); la API pública no expone el área destino |
| FR-003 a FR-006 | `verificacion_correo` + `adjunto_temporal` + `expediente` (`CHECK` de voucher) |
| FR-007 a FR-009 | Validador (research D1) + `documento` (huella, solo `INSERT`) + volumen (research D2) |
| FR-010 a FR-012 | `expediente.canal`, `clase_documento`, `sin_voucher`; sin `DELETE` ni acción de rechazo |
| FR-013, FR-014 | `correlativo` + `expediente.codigo` (UNIQUE, inmutable) + `recibido_en` |
| FR-015, FR-021 | `fecha_presentacion` + `regla_fecha_presentacion` (research D9) |
| FR-016, FR-017 | Cargo generado a pedido (research D3) + `clave_consulta_hash` |
| FR-018 | `condicion_tipo_tramite_id` + `condiciones` |
| FR-019, FR-020 | `administrado` + eventos `EXPEDIENTE_CONSULTADO` y `DOCUMENTO_DESCARGADO` |
| FR-022 | `verificacion_correo` (por correo) + límites por IP + `clave_idempotencia` |
| FR-023, FR-024 | `notificaciones.envio` + pg-boss (research D7, D13) |
| FR-025, FR-026 | `expediente` (`canal`, `revisado_en`) + índice (`canal`, `revisado_en`, `recibido_en`) |
| FR-027, FR-028 | Cambios en `historial` (arriba) |
