# Modelo de datos: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Plan**: [plan.md](plan.md) · **Decisiones**: [research.md](research.md)

Convenciones heredadas de 002 y 003: esquema por módulo, **sin claves foráneas entre esquemas**
(referencias lógicas por `uuid`), `uuidv7()` como identificador, `timestamptz` con la hora del
servidor (`now()`, zona America/Lima en la presentación), tablas de solo inserción protegidas con
disparador `impedir_modificacion()` por esquema, y `GRANT` mínimo al rol de la aplicación.

Los textos «**[migración 010]**» indican en qué archivo nace cada objeto. Las migraciones `010`, `011`
y `012` pertenecen a las fases 1, 2 y 3; la `013` a la fase recortable.

---

## 1. Esquema `respuestas` — migración `010_respuestas.sql`

### 1.1 `respuestas.respuesta` (solo inserción)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `uuidv7()` |
| `expediente_id` | `uuid NOT NULL` | Referencia lógica a `recepcion.expediente` |
| `expediente_codigo` | `text NOT NULL` | Copia no personal, para listar |
| `area_id` | `uuid NOT NULL` | Área que responde (la del usuario en ese momento) |
| `area_nombre` | `text NOT NULL` | **Copia** del nombre al registrar: la consulta lo sigue mostrando si el área se desactiva |
| `responsable_id` | `uuid NOT NULL` | Usuario; **nunca** se muestra al administrado |
| `responsable_rol` | `text NOT NULL` | Rol en ese momento |
| `texto` | `text NOT NULL` | `CHECK (char_length(btrim(texto)) BETWEEN 1 AND 5000)` (FR-002; sin texto no se registra) |
| `corrige_id` | `uuid NULL REFERENCES respuestas.respuesta(id)` | La respuesta que esta corrige (FR-004); `UNIQUE` no: una respuesta puede tener varias correcciones |
| `envio_id` | `uuid NULL` | Referencia lógica al envío del aviso en `notificaciones` (D12); nulo si no hay correo |
| `clave_idempotencia` | `uuid NOT NULL` | |
| `registrada_en` | `timestamptz NOT NULL DEFAULT now()` | Hora del servidor; no editable |

Restricciones e índices:

- `UNIQUE (responsable_id, clave_idempotencia)` — reintento seguro.
- `CHECK (corrige_id IS NULL OR corrige_id <> id)`.
- Disparador `respuesta_inalterable`: `BEFORE UPDATE OR DELETE` → excepción; `BEFORE TRUNCATE`.
- Disparador de coherencia: si `corrige_id` no es nulo, la respuesta corregida debe ser **del mismo
  expediente** (`BEFORE INSERT`).
- Índice `respuesta_por_expediente (expediente_id, registrada_en)` — la consulta lee por expediente.

No tiene `estado`: una respuesta solo existe o no existe.

### 1.2 `respuestas.documento_respuesta` (solo inserción)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `uuidv7()`; es el último segmento de `ruta` |
| `respuesta_id` | `uuid NOT NULL REFERENCES respuestas.respuesta(id)` | |
| `expediente_id` | `uuid NOT NULL` | Duplicado a propósito: la descarga pública comprueba `id` **y** `expediente_id` en una sola condición (D4) |
| `nombre_original` | `text NOT NULL` | `CHECK (char_length BETWEEN 1 AND 255)` |
| `tipo_mime` | `text NOT NULL` | `CHECK (tipo_mime IN ('application/pdf','application/zip'))` (las mismas reglas de 002) |
| `tamano_bytes` | `bigint NOT NULL` | `CHECK (tamano_bytes > 0)` |
| `sha256` | `bytea NOT NULL` | `CHECK (octet_length(sha256) = 32)` |
| `ruta` | `text NOT NULL UNIQUE` | `CHECK (ruta ~ '^documentos/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}$' AND right(ruta, 36) = id::text)` — mismo formato que `recepcion.documento` |
| `incorporado_en` | `timestamptz NOT NULL DEFAULT now()` | |

Disparadores de inmutabilidad como la tabla anterior. Índices: `documento_respuesta_por_respuesta
(respuesta_id)` y `documento_respuesta_por_expediente (expediente_id, id)`.

### 1.3 Cambio en Notificaciones — migración `010`

`ALTER TABLE notificaciones.envio` reemplaza `envio_plantilla_valida` para aceptar `'AVISO_RESPUESTA'`
además de `'CODIGO_VERIFICACION'` y `'CARGO_RECEPCION'`.

---

## 2. Esquema `consulta` — migración `011_consulta.sql`

### 2.1 `consulta.contador_intento` (ADR-017)

| Columna | Tipo | Reglas |
|---|---|---|
| `tipo` | `text NOT NULL` | `CHECK (tipo IN ('CODIGO','ORIGEN'))` |
| `clave` | `bytea NOT NULL` | HMAC-SHA256 (32 bytes) de lo contado: el código normalizado, o el origen normalizado (IPv4 completa o prefijo IPv6 /64). `CHECK (octet_length(clave) = 32)` |
| `ventana_desde` | `timestamptz NOT NULL` | Inicio de la ventana fija actual |
| `intentos` | `integer NOT NULL` | `CHECK (intentos >= 0)`; **reservas** vigentes en la ventana (los aciertos se devuelven) |
| `bloqueado_hasta` | `timestamptz NULL` | Mientras sea mayor que `now()`, está bloqueado |
| `actualizado_en` | `timestamptz NOT NULL DEFAULT now()` | Para la limpieza |

`PRIMARY KEY (tipo, clave)`. Índice `contador_intento_vencimiento (actualizado_en)` para la limpieza.
**No es solo inserción**: es la única tabla de esta funcionalidad con `UPDATE` libre; no guarda datos
personales (solo HMAC), ni la clave de consulta, ni el código en claro. Los permisos del rol de la
aplicación son `SELECT, INSERT, UPDATE, DELETE` solo sobre ella.

**Orden y alcance** (research D2): se reserva primero `ORIGEN` y después `CODIGO`; con el origen
bloqueado se responde `429` sin tocar el contador del código; si el código está bloqueado se devuelve la
reserva del origen. Cada reserva y cada devolución es una sentencia **autónoma, con el `pool` y fuera de la
unidad de trabajo**, que no retiene el candado de fila durante la verificación.

**Reserva** (una sentencia atómica por clave; los parámetros son los límites de D10):

```text
Entradas:  tipo, clave, maximo, ventana, bloqueo
Efecto:    INSERT (tipo, clave, ventana_desde = now(), intentos = 1)
           ON CONFLICT (tipo, clave) DO UPDATE:
             si la ventana venció (now() >= ventana_desde + ventana)
                o el bloqueo ya expiró (bloqueado_hasta <= now()):
                 ventana_desde = now(), intentos = 1, bloqueado_hasta = NULL
             si no, y NO está bloqueado:
                 intentos = intentos + 1
             si no (bloqueado vigente): no cambia nada
           y, si el resultado deja intentos > maximo y no hay bloqueo vigente:
                 bloqueado_hasta = now() + bloqueo
Devuelve:  intentos, bloqueado_hasta, y si ESTA reserva fijó el bloqueo
```

**Devolución** (solo con clave correcta): `intentos = greatest(intentos - 1, 0)` donde `ventana_desde`
coincide con la reserva y `bloqueado_hasta` es nulo o vencido.

Reglas:

- Ambos contadores (`CODIGO` y `ORIGEN`) se reservan **siempre**, exista o no el expediente (D4).
- Un contador bloqueado no suma: los intentos durante el bloqueo no lo extienden.
- El máximo y las ventanas **no** se guardan en la fila: vienen de la configuración, así que cambiarlos
  (AC07) rige desde el siguiente intento sin migrar datos.
- **Limpieza** (tarea de pg-boss, `CONSULTA_LIMPIEZA_CRON`): `DELETE ... WHERE actualizado_en < now() -
  interval '2 hours'` y sin bloqueo vigente. Idempotente; si falla, solo crece la tabla.

---

## 3. Archivo — migración `012_archivo.sql`

### 3.1 `derivacion.archivo_expediente` (solo inserción)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `uuidv7()` |
| `expediente_id` | `uuid NOT NULL UNIQUE` | Un expediente se archiva una sola vez (no hay reapertura) |
| `expediente_codigo` | `text NOT NULL` | Copia no personal |
| `titulo` | `text NOT NULL` | `CHECK (titulo IN ('AREA','MESA_DE_PARTES'))` |
| `area_id` | `uuid NOT NULL` | Área que archivó (Mesa de Partes es un área) |
| `archivado_por` | `uuid NOT NULL` | Usuario |
| `archivador_rol` | `text NOT NULL` | Rol en ese momento |
| `motivo` | `text NOT NULL` | `CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 2000)` (escenario 9) |
| `archivado_en` | `timestamptz NOT NULL DEFAULT now()` | Hora del servidor |

Disparadores `impedir_modificacion()` (ya existe en el esquema) contra `UPDATE`, `DELETE` y `TRUNCATE`.
Índices: `archivo_por_fecha (archivado_en DESC)` y `archivo_por_area (area_id, archivado_en DESC)`.

### 3.2 Marca en `derivacion.derivacion`

`ALTER TABLE derivacion.derivacion ADD COLUMN archivada_en timestamptz NULL`.

- `proteger_derivacion()` se reemplaza: la lista de columnas modificables suma `archivada_en`; la
  columna solo puede pasar de **nula a un valor**, una sola vez, y nunca cambiar de estado por esa vía.
  Lo demás (datos inmutables, transiciones de estado válidas) **no cambia**.
- Es la **única** escritura sobre una derivación ya registrada (excepción a FR-006 de 003, FR-023 de la 005): ni el estado ni los datos de negocio cambian.
- Se escribe en **todas** las derivaciones del expediente al archivar (vigentes y cerradas), en la misma
  transacción que el acto.
- Índices (reemplazan a los de 009 con el predicado, D5):
  - `derivacion_bandeja_vigente (area_destino_id, creada_en) WHERE estado IN ('PENDIENTE_RECEPCION','RECIBIDA') AND archivada_en IS NULL`
  - `derivacion_enviados (area_origen_id, creada_en DESC) WHERE archivada_en IS NULL`
  - `derivacion_archivadas_destino (area_destino_id, archivada_en DESC) WHERE archivada_en IS NOT NULL`
  - `derivacion_archivadas_origen (area_origen_id, archivada_en DESC) WHERE archivada_en IS NOT NULL`
  - `derivacion_vigente_por_area` (acceso) **se conserva sin cambios**: el acceso de un archivado sigue.
  - `derivacion_bandeja` y `derivacion_por_expediente` **se conservan**.

### 3.3 Marca en `recepcion.expediente`

`ALTER TABLE recepcion.expediente ADD COLUMN archivado_en timestamptz NULL, ADD COLUMN archivado_por uuid
NULL` con `CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))`.

- `proteger_expediente()` suma ambas a las columnas editables y las protege como `derivado_en`: una sola
  escritura, nunca un cambio posterior.
- `expediente_por_derivar` se rehace con `WHERE derivado_en IS NULL AND archivado_en IS NULL`.
- El código, los datos presentados y las condiciones congeladas **siguen inmutables** (FR-024).

### 3.4 `derivacion.situacion` (no es una tabla)

`SituacionExpediente` (dominio de Derivación) gana el campo `archivado: boolean`, que se lee bajo el
bloqueo del expediente. Es lo que consultan **todos** los casos de uso de escritura (D5).

---

## 4. Conformidad del voucher — migración `013_conformidad.sql` *(fase recortable)*

### 4.1 `respuestas.conformidad_voucher` (solo inserción)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | `uuidv7()` |
| `expediente_id` | `uuid NOT NULL` | |
| `area_id` | `uuid NOT NULL` | Área de atención que revisó |
| `responsable_id` | `uuid NOT NULL` | |
| `responsable_rol` | `text NOT NULL` | |
| `resultado` | `text NOT NULL` | `CHECK (resultado IN ('CONFORME','NO_CONFORME'))` |
| `motivo` | `text NULL` | `CHECK ((resultado = 'NO_CONFORME') = (motivo IS NOT NULL AND char_length(btrim(motivo)) BETWEEN 1 AND 2000))` (escenario 2) |
| `sin_voucher` | `boolean NOT NULL` | Copia de `recepcion.expediente.sin_voucher` al registrar |
| `clave_idempotencia` | `uuid NOT NULL` | |
| `registrada_en` | `timestamptz NOT NULL DEFAULT now()` | |

- `CHECK (NOT sin_voucher OR resultado = 'NO_CONFORME')` — «recibido sin voucher» solo puede ser no
  conforme (escenario 3).
- `UNIQUE (responsable_id, clave_idempotencia)`; disparadores de inmutabilidad.
- Índice `conformidad_por_expediente (expediente_id, registrada_en DESC)`: **rige la última** (la de
  `registrada_en` más reciente, con `id` como desempate); las anteriores se conservan.
- Aplica solo a un trámite con costo: la política lo comprueba con las condiciones congeladas del
  expediente (escenario 4); la tabla no lo repite.

---

## 5. Entidades de dominio

### 5.1 `Respuesta` y `DocumentoRespuesta` (módulo `respuestas`)

Objetos de valor inmutables creados por `RegistrarRespuestaUseCase`. Sin estados.

**Regla de competencia** (`PoliticaRespuesta.puedeResponder`): el usuario tiene rol Usuario de área o
Dirección General, está activo, y su área tiene una derivación de **atención vigente** (`RECIBIDA`) sobre
el expediente, que **no** está archivado (FR-001, escenarios 4 y 9). Mesa de Partes no responde (no recibe
atención). La compuerta entrega `{ atencionVigente, pendienteDeRecepcion, archivado }`; la política decide.

### 5.2 `ConformidadVoucher` (fase 5)

**Regla** (`PoliticaConformidad`): requiere `atencionVigente`, no archivado, expediente de un trámite con
costo (`condiciones.costo` no nulo), y, si `sinVoucher`, solo `NO_CONFORME`. `NO_CONFORME` exige motivo.
La conformidad **vigente** es la última registrada.

### 5.3 `ArchivoExpediente` (módulo `derivacion`)

Objeto de valor creado por `ArchivarExpedienteUseCase`. Ver política en [research.md](research.md) D5.

### 5.4 Modelo de lectura pública (módulo `consulta`) — no se persiste

```text
SeguimientoPublico {
  codigo:        string                 // el que el administrado ya conoce
  estado:        'RECIBIDO' | 'EN_TRAMITE' | 'RESPONDIDO' | 'ARCHIVADO'   // se muestra con su texto
  areaActual:    string                 // nombre
  tipoTramite:   string | null
  recibidoEn:    ISO-8601 (America/Lima)
  recorrido:     PasoPublico[]
  respuestas:    RespuestaPublica[]
}
PasoPublico      { en: ISO-8601, area: string, texto: string }
RespuestaPublica { id, area: string, en: ISO-8601, texto: string, documentos: DocumentoPublico[] }
DocumentoPublico { id, nombre: string, tipoMime: string, tamanoBytes: number }
```

**Por construcción no tiene**: nombres de personal, roles, motivos, indicaciones, voucher, conformidad,
documentos presentados, documento de identidad ni correo (FR-014, SC-007). El modelo es la lista
blanca: lo que no está aquí no puede filtrarse por un descuido.

**Hechos neutros** que lo alimentan (tipos de los puertos, sin texto del administrado):

```text
HechosDeDerivacion { areaDestinoId, finalidad: 'ATENCION'|'CONOCIMIENTO', esDevolucion,
                     creadaEn, recibidaEn|null, vigente: boolean }
HechosDeArchivo    { archivadoEn, areaId }                 // o ausente
```

### 5.5 Máquina de estados del administrado

```text
                 ┌──────────────────────── (derivación) ───────────────────────┐
   RECIBIDO ─────┤                                                              ▼
                 └─ (archivo por Mesa de Partes) ─┐                        EN_TRÁMITE ── (respuesta) ──► RESPONDIDO
                                                   │                             │                          │
                                                   ▼                             ▼                          ▼
                                              ARCHIVADO ◄────────────────── (archivo) ◄──────────────────────┘
```

Es una **vista calculada**, no un estado guardado: precedencia `ARCHIVADO > RESPONDIDO > EN_TRÁMITE >
RECIBIDO` (research D6). No hay transición de salida de `ARCHIVADO` (sin reapertura).

---

## 6. Eventos del historial (catálogo ampliado)

Todos con `entidad.tipo = 'EXPEDIENTE'` (`id` = el expediente, salvo el caso sin expediente). Nunca llevan
la clave de consulta, el texto de la respuesta ni el contenido de un documento.

| Acción | Detalle (sin datos prohibidos) |
|---|---|
| `RESPUESTA_REGISTRADA` | `respuestaId`, `corrigeId?`, `cantidadDocumentos` |
| `DOCUMENTO_RESPUESTA_INCORPORADO` | `respuestaId`, `documentoId`, `nombreOriginal`, `tamanoBytes`, `sha256` |
| `CONFORMIDAD_VOUCHER_REGISTRADA` | `resultado`, `motivo?` |
| `EXPEDIENTE_ARCHIVADO` | `titulo`, `motivo`, `derivacionesMarcadas` |
| `SEGUIMIENTO_CONSULTADO` | `origen` (HMAC abreviado) |
| `DOCUMENTO_RESPUESTA_DESCARGADO` | `documentoId`, `origen` |
| `SEGUIMIENTO_DENEGADO` | `origen`, `codigoIntentado?` (solo si cumple la forma), `contadorCodigo`, `contadorOrigen` |
| `SEGUIMIENTO_BLOQUEADO` | `origen`, `limite` (`CODIGO`/`ORIGEN`), `bloqueadoHasta` — una vez por bloqueo |
| `ACCESO_DENEGADO` *(existente)* | `motivo` (`SIN_ATENCION_VIGENTE`, `EXPEDIENTE_ARCHIVADO`, `PENDIENTE_DE_RECEPCION`, `NO_ES_MESA_DE_PARTES`...) |

`CLAVE_PROHIBIDA` del historial (`clave.?consulta`, `token`, `hash`) ya rechaza esas claves en el
detalle; se agrega una prueba de que `origen` es un HMAC y no una dirección IP.

---

## 7. Resumen de cambios sobre lo existente

| Objeto | Cambio | Fase |
|---|---|---|
| `notificaciones.envio` | `CHECK` de plantilla suma `AVISO_RESPUESTA` | 1 |
| `historial/domain/evento.ts` | 8 acciones nuevas | 1 a 5 |
| `derivacion.derivacion` | columna `archivada_en`; disparador; 4 índices | 3 |
| `recepcion.expediente` | columnas `archivado_en` y `archivado_por`; disparador; índice | 3 |
| `Acceso` / `ConsultaAcceso` | campo `archivado`; `contarPendientesDeAccion` excluye archivados | 3 |
| `DocumentosExternos` de Recepción | de una fuente a una lista | 1 |
| Tablas `derivacion.operacion`, `derivacion.documento_derivacion`, `recepcion.documento`, `recepcion.administrado` | **sin cambios** | — |
