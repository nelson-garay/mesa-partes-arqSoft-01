# Modelo de datos: Observación y subsanación (004)

**Plan**: [plan.md](plan.md) · **Decisiones**: [ADR-024](adr/ADR-024-esquema-observaciones-solo-anexado.md),
[ADR-026](adr/ADR-026-almacenamiento-y-validacion-de-archivos-de-subsanacion.md),
[ADR-029](adr/ADR-029-aviso-de-observacion-por-correo.md)

Una sola migración: **`backend/migrations/013_observaciones.sql`**. Estas son definiciones de diseño, no el
SQL final. Marcas: **[PROPUESTA]**, **[SUPUESTO]**.

**La 013 está libre** (verificado el 2026-12-13): `backend/migrations/` termina en `012_archivo.sql`; la 007 no
escribió índice (ADR-020); la reserva `013_conformidad.sql` de la fase 5 de la 005 no está implementada y
pasaría a la `014` si algún día se hace (`checkOrder: true` impide saltar números). Antes de escribirla, la
primera tarea vuelve a listar el directorio.

## 1. Esquema y reglas comunes

- `CREATE SCHEMA observaciones; GRANT USAGE ON SCHEMA observaciones TO app_mesa_partes;`
- `observaciones.impedir_modificacion()`: función que lanza «No se permite % sobre observaciones.% (Principio
  II)». Se usa en los tres disparadores de cada tabla: `BEFORE UPDATE OR DELETE` (por fila) y `BEFORE
  TRUNCATE` (por sentencia), como `respuestas` (010).
- Sin claves foráneas hacia otros esquemas: `expediente_id`, `area_id`, `responsable_id`, `envio_id` y
  `reemplaza_documento_id` (de origen `RECEPCION`) son **referencias lógicas** (C4 nivel 3, regla 3).
- `REVOKE ALL ON ALL TABLES IN SCHEMA observaciones FROM PUBLIC;` y
  `GRANT SELECT, INSERT ON … TO app_mesa_partes` en las tres tablas: **sin `UPDATE` ni `DELETE`**.
- Los identificadores son `uuid` con `DEFAULT uuidv7()` (como el resto). Las fechas son `timestamptz`; la
  hora de Lima se obtiene al mostrar.

## 2. `observaciones.observacion`

Un registro por observación. Inmutable.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | `DEFAULT uuidv7()` |
| `expediente_id` | uuid NOT NULL | Referencia lógica a `recepcion.expediente` |
| `expediente_codigo` | text NOT NULL | Copia no personal, para listar |
| `numero` | integer NOT NULL | `CHECK (numero >= 1)`; 1, 2, 3… por expediente |
| `motivo` | text NOT NULL | `CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 2000)`; se guarda **sin** espacios sobrantes de los extremos (FR-002) |
| `area_id` | uuid NOT NULL | El área que observa (la de la sesión) |
| `area_nombre` | text NOT NULL | Copia al registrar: el administrado la sigue viendo si el área se desactiva |
| `responsable_id` | uuid NOT NULL | Nunca se muestra al administrado |
| `responsable_rol` | text NOT NULL | `CHECK (responsable_rol IN ('USUARIO_AREA','DIRECCION_GENERAL'))` |
| `envio_id` | uuid NULL | Envío del aviso en `notificaciones`; **nulo si el expediente no tiene correo**. Se genera antes de guardar (ADR-029) |
| `clave_idempotencia` | uuid NOT NULL | `Idempotency-Key` del formulario |
| `registrada_en` | timestamptz NOT NULL | `DEFAULT now()`; hora del servidor, no editable (FR-002) |

Restricciones:

- `UNIQUE (expediente_id, numero)`: dos inserciones simultáneas con el mismo número no coexisten.
- `UNIQUE (responsable_id, clave_idempotencia)`: la repetición del mismo formulario no duplica.
- Disparador `BEFORE INSERT` `observacion_anterior_subsanada`: si `numero > 1`, debe existir la observación
  `numero - 1` del mismo expediente **y tener una fila en `subsanacion`**; si no, lanza «ya hay una
  observación vigente» (el repositorio lo traduce a `OBSERVACION_YA_VIGENTE`). Si `numero = 1`, no debe haber
  otra del expediente (la `UNIQUE` lo asegura).
- Índice: `observacion_por_expediente (expediente_id, numero)` (lo cubre la `UNIQUE`).
- **«Vigente»** = no existe `subsanacion` con `observacion_id = observacion.id`.

## 3. `observaciones.subsanacion`

Un registro por envío del administrado. Inmutable. **Su existencia cierra la observación.**

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | `DEFAULT uuidv7()` |
| `observacion_id` | uuid NOT NULL | `REFERENCES observaciones.observacion (id)`; **`UNIQUE`**: una observación se cierra una sola vez |
| `expediente_id` | uuid NOT NULL | Duplicado a propósito, para las lecturas por expediente |
| `clave_idempotencia` | uuid NOT NULL | `Idempotency-Key` del formulario público |
| `recibida_en` | timestamptz NOT NULL | `DEFAULT now()` |

Restricciones:

- `UNIQUE (observacion_id)` y `UNIQUE (expediente_id, clave_idempotencia)`: reenviar el mismo formulario
  después de autenticar devuelve la subsanación ya registrada.
- Disparador `BEFORE INSERT`: `expediente_id` debe ser el de la observación.
- Una subsanación **no tiene actor** guardado: es del administrado identificado por el expediente. Quién y
  cuándo lo cuenta el evento del historial (ADR-030).

## 4. `observaciones.documento_subsanacion`

Una fila por documento incorporado. Inmutable. Es una **versión** de un documento.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | uuid PK | También es el nombre del archivo: `ruta` termina en `id` |
| `subsanacion_id` | uuid NOT NULL | `REFERENCES observaciones.subsanacion (id)` |
| `expediente_id` | uuid NOT NULL | Duplicado a propósito (la comprobación pública mira `id` y `expediente_id` en una condición, como en 010) |
| `orden` | smallint NOT NULL | Posición del archivo en el envío, desde 1; `UNIQUE (subsanacion_id, orden)` |
| `declaracion` | text NOT NULL | `CHECK (declaracion IN ('AGREGA','REEMPLAZA'))`: lo que el administrado declara de este documento. En la API y en el dominio el campo se llama `accion`; el nombre de la columna evita chocar con la guarda de la 007 sobre `historial.evento.accion` |
| `clase` | text NOT NULL | `CHECK (clase IN ('SOLICITUD','DOCUMENTO','VOUCHER','DIGITALIZADO'))`: la del documento reemplazado, o `DOCUMENTO` si agrega **[PROPUESTA]** |
| `reemplaza_documento_id` | uuid NULL | Versión que reemplaza |
| `reemplaza_origen` | text NULL | `CHECK (reemplaza_origen IN ('RECEPCION','SUBSANACION'))` |
| `nombre_original` | text NOT NULL | `CHECK (char_length BETWEEN 1 AND 255)` |
| `tipo_mime` | text NOT NULL | `CHECK (tipo_mime IN ('application/pdf','application/zip'))` |
| `tamano_bytes` | bigint NOT NULL | `CHECK (> 0)` |
| `sha256` | bytea NOT NULL | `CHECK (octet_length = 32)` |
| `ruta` | text NOT NULL | `UNIQUE`; `CHECK (ruta ~ '^documentos/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}$' AND right(ruta, 36) = id::text)` |
| `incorporado_en` | timestamptz NOT NULL | `DEFAULT now()` |

Restricciones:

- `CHECK ((declaracion = 'AGREGA' AND reemplaza_documento_id IS NULL AND reemplaza_origen IS NULL) OR (declaracion =
  'REEMPLAZA' AND reemplaza_documento_id IS NOT NULL AND reemplaza_origen IS NOT NULL))`.
- **`UNIQUE INDEX documento_subsanacion_un_reemplazo ON (reemplaza_documento_id) WHERE reemplaza_documento_id
  IS NOT NULL`**: una versión solo se reemplaza una vez (SC-010). Defensa en profundidad de la sección
  crítica (ADR-027).
- Disparador `BEFORE INSERT`: (a) `expediente_id` coincide con el de la subsanación; (b) si `reemplaza_origen
  = 'SUBSANACION'`, el destino es otra fila de esta tabla **del mismo expediente**; (c) un documento no se
  reemplaza a sí mismo. Con `reemplaza_origen = 'RECEPCION'` el destino está en otro esquema: lo comprueba la
  aplicación contra Recepción (**no hay FK**).
- Índices: `documento_subsanacion_por_subsanacion (subsanacion_id, orden)` y
  `documento_subsanacion_por_expediente (expediente_id, id)`.
- **No se escribe en `recepcion.documento`**: su trigger `UPDATE/DELETE`, su `UNIQUE (expediente_id, sha256)` y
  sus CHECK no cambian.

## 5. Notificaciones (misma migración)

```sql
ALTER TABLE notificaciones.envio DROP CONSTRAINT envio_plantilla_valida;
ALTER TABLE notificaciones.envio ADD CONSTRAINT envio_plantilla_valida
  CHECK (plantilla IN ('CODIGO_VERIFICACION','CARGO_RECEPCION','AVISO_RESPUESTA','AVISO_OBSERVACION'));
```

`envio_referencia_valida` (`referencia_tipo IN ('EXPEDIENTE','VERIFICACION_CORREO')`) **no se toca**: el aviso
se refiere al expediente. **Down**: restaura el CHECK de tres plantillas y `DROP SCHEMA observaciones CASCADE`
(falla si ya hay avisos de observación; igual que la 010).

## 6. Lo que se calcula (no se guarda)

| Concepto | Cómo se obtiene |
|---|---|
| **Observado** | Existe una `observacion` del expediente sin `subsanacion` |
| **Observación vigente** | La `observacion` del expediente de mayor `numero` sin `subsanacion` (a lo sumo una) |
| **Versión vigente de un documento** | La que ninguna fila de `documento_subsanacion` reemplaza (`reemplaza_documento_id`) |
| **Documentos vigentes del expediente** | `recepcion.documento` (por Recepción) y `documento_subsanacion` del expediente, sin los reemplazados |
| **Cadena de un documento** | Se sigue `reemplaza_documento_id` hacia atrás hasta un documento de Recepción |
| **Estado del aviso** | Último envío de la cadena `envio_id` → `reenvioDe` en `notificaciones` (ADR-029); `SIN_CORREO` si `envio_id` es nulo |
| **Estado público del expediente** | **No cambia** (`calcularEstado`, ADR-028) |

Consultas clave (todas con índice):

```text
vigente de un expediente
  SELECT o.* FROM observaciones.observacion o
   WHERE o.expediente_id = $1
     AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id)
   ORDER BY o.numero DESC LIMIT 1;                       -- observacion_por_expediente + subsanacion_observacion_id_key

marca «observado» de una página de la bandeja (máx. 50 ids; ADR-028)
  SELECT DISTINCT o.expediente_id FROM observaciones.observacion o
   WHERE o.expediente_id = ANY($1)
     AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id);

documentos reemplazados de un expediente
  SELECT reemplaza_documento_id FROM observaciones.documento_subsanacion
   WHERE expediente_id = $1 AND reemplaza_documento_id IS NOT NULL;   -- por_expediente
```

## 7. Reglas de integridad y transiciones

```text
(sin observación) ──observar──► observación VIGENTE (numero n) ──subsanar──► observación CERRADA (con su subsanación)
                                      ▲                                              │
                                      └────────────── observar (numero n+1) ◄────────┘
```

- Una sola vigente por expediente: bloqueo por expediente (ADR-027) **y** `UNIQUE (expediente_id, numero)` +
  disparador (ADR-024).
- Observar: sin archivado (política); subsanar: sin archivado (`bloquear` devuelve `archivado`).
- Una subsanación incorpora de 1 a `SUBSANACION_MAX_ARCHIVOS` documentos y siempre cierra la vigente.
- **Reemplazo válido**: el destino es una versión **vigente** del **mismo expediente**: o un documento de
  Recepción que ninguna fila reemplaza, o un `documento_subsanacion` del expediente que ninguna otra reemplaza.
  [PROPUESTA] Se pueden reemplazar los documentos presentados (también el voucher) y las versiones de
  subsanaciones anteriores; **no** los documentos de derivación ni de respuesta (spec, supuestos).
- Un envío rechazado no deja filas, ni archivos en `documentos/`, ni eventos de incorporación.

## 7 bis. Dueño efímero del adjunto temporal (ADR-026) **[DECISIÓN]**

Para validar los archivos de una subsanación sin sesión, se usa `recepcion.adjunto_temporal` con
`token_envio_hash` = SHA-256 de 32 bytes aleatorios generados por petición, que nunca salen del servidor.
No hay cambios de esquema en `recepcion`. El nombre de la columna no describe este uso; se documenta en el código.

## 8. Lo que no cambia

- `recepcion.expediente`, `recepcion.documento`, `recepcion.administrado`, `derivacion.*`, `respuestas.*` y
  `reportes` (sin esquema propio). `historial.evento` solo gana filas con acciones nuevas (sin migración).
- Ningún esquema ajeno recibe `GRANT` nuevo: `observaciones` lee `recepcion` y `derivacion` por puertos
  (código), y los consumidores leen `observaciones` con el mismo pool y rol (patrón de 005).
