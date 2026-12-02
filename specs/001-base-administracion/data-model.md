# Modelo de datos: Base y administración del sistema

**Funcionalidad**: [spec.md](spec.md) · **Decisiones**: [research.md](research.md)

Cada módulo tiene su propio esquema de PostgreSQL y nunca lee ni escribe el de otro módulo
(C4 nivel 3, regla 3). Las fechas son `timestamptz`, se toman del reloj del servidor y se
muestran en America/Lima. Los identificadores son `uuid` (v7, ordenables por fecha).

**Nada se borra (FR-031)**: el rol de la aplicación, `app_mesa_partes`, tiene `SELECT`, `INSERT`
y `UPDATE` sobre las tablas de `administracion`, y nunca `DELETE` ni `TRUNCATE`. Los registros
solo se desactivan o se cierran.

Las referencias a escenarios usan la forma **Hn-Ek** (historia *n*, escenario *k* de la
spec), para no confundirlas con las historias HU18 y HU19 de `docs/`.

## Esquema `administracion` (módulo Administración)

### `area`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `nombre` | text | Obligatorio, de 3 a 120 caracteres, sin espacios al inicio ni al final |
| `nombre_normalizado` | text | `lower(unaccent(trim(nombre)))`, **UNIQUE** (FR-018, caso "nombres parecidos") |
| `estado` | text | `ACTIVA` \| `DESACTIVADA` |
| `version` | integer | Bloqueo optimista (D6); empieza en 1 |
| `creada_en`, `actualizada_en` | timestamptz | Del servidor |

**Estados**: `ACTIVA ⇄ DESACTIVADA`. Para desactivar no debe haber usuarios con una asignación
vigente en el área ni tipos de trámite activos cuya condición vigente la tenga como destino
(FR-020). Nunca se elimina (FR-031).

### `usuario`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `nombre_usuario` | text | Obligatorio, de 3 a 50 caracteres: letras, números, `.`, `_` y `-` |
| `nombre_usuario_normalizado` | text | `lower(trim(...))`, **UNIQUE**, incluso frente a usuarios desactivados (escenario H3-E2) |
| `nombre_completo` | text | Obligatorio, de 3 a 150 caracteres |
| `hash_contrasena` | text | Argon2id en formato PHC (D1). **Nunca** la contraseña legible (FR-005) |
| `hash_contrasena_asignada` | text, nulo | Hash de la última contraseña asignada por el administrador; se usa para exigir que la nueva sea distinta (FR-033) y se vacía tras el cambio |
| `debe_cambiar_contrasena` | boolean | `true` al crear la cuenta o al reasignar la contraseña (FR-032) |
| `estado` | text | `ACTIVO` \| `DESACTIVADO` |
| `intentos_fallidos` | integer | Intentos fallidos seguidos; vuelve a 0 tras un inicio exitoso (FR-007) |
| `bloqueado_hasta` | timestamptz, nulo | Fin del bloqueo temporal |
| `version` | integer | Bloqueo optimista |
| `creado_en`, `actualizado_en` | timestamptz | |

**Estados**:

```text
ACTIVO ──desactivar──▶ DESACTIVADO ──reactivar──▶ ACTIVO
  │  (cierra todas sus sesiones; prohibido si es el último administrador o es uno mismo)
  └─ bloqueo temporal (ortogonal): bloqueado_hasta > ahora ⇒ no puede iniciar sesión
```

### `asignacion` (encargo de rol y área en el tiempo)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `usuario_id` | uuid | FK → `usuario` |
| `rol` | text | `OPERADOR_MESA_PARTES` \| `USUARIO_AREA` \| `DIRECCION_GENERAL` \| `ADMINISTRADOR_SISTEMA` (FR-011) |
| `area_id` | uuid | FK → `area`; obligatoria para todos los roles (FR-010); el área debe estar activa al asignarla |
| `vigente_desde` | timestamptz | |
| `vigente_hasta` | timestamptz, nulo | Nulo = asignación vigente |
| `registrada_por` | uuid, nulo | FK → `usuario` (nulo solo para el administrador inicial creado por `SISTEMA`) |

- `EXCLUDE USING gist (usuario_id WITH =, tstzrange(vigente_desde, vigente_hasta) WITH &&)`: un
  usuario tiene **una sola** asignación en cada momento (FR-010; las asignaciones no se
  superponen).
- Cambiar el rol o el área cierra la asignación vigente e inserta otra en la misma transacción
  (FR-012). Las filas nunca se modifican después, salvo para cerrar `vigente_hasta`.

### `sesion`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `token_hash` | bytea | SHA-256 del token de la cookie, **UNIQUE**; el token nunca se guarda (D2) |
| `usuario_id` | uuid | FK → `usuario` |
| `creada_en` | timestamptz | |
| `ultima_actividad` | timestamptz | Se actualiza como máximo una vez por minuto |
| `expira_absoluta` | timestamptz | `creada_en + SESION_DURACION_MAXIMA_HORAS` |
| `cerrada_en` | timestamptz, nulo | |
| `motivo_cierre` | text, nulo | `CIERRE_USUARIO` \| `INACTIVIDAD` \| `DURACION_MAXIMA` \| `USUARIO_DESACTIVADO` \| `CONTRASENA_REASIGNADA` \| `CONTRASENA_CAMBIADA` |

Una sesión es **válida** si `cerrada_en` es nulo, `ultima_actividad` es posterior a
`ahora − inactividad`, `expira_absoluta` es posterior a ahora y el usuario está `ACTIVO`. Las
sesiones cerradas se conservan (están pendientes los plazos de conservación).

### `tipo_tramite`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `nombre` | text | Obligatorio, de 3 a 200 caracteres |
| `nombre_normalizado` | text | `lower(unaccent(trim(nombre)))`, igual que en `area`; **UNIQUE** (FR-022) |
| `estado` | text | `ACTIVO` \| `DESACTIVADO` |
| `version` | integer | Bloqueo optimista |
| `creado_en`, `actualizado_en` | timestamptz | |

### `condicion_tipo_tramite` (versión inmutable de las condiciones, FR-023)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK; es el que guardará el expediente en Recepción (FR-024) |
| `tipo_tramite_id` | uuid | FK → `tipo_tramite` |
| `numero_version` | integer | 1, 2, 3… por tipo; UNIQUE (`tipo_tramite_id`, `numero_version`) |
| `requisitos` | jsonb | Arreglo ordenado de textos (de 1 a 500 caracteres cada uno); **cero o más** (FR-022) |
| `costo` | numeric(10,2) | `CHECK (costo >= 0)`; 0 = gratuito; en soles (PEN) |
| `plazo_dias_habiles` | integer | `CHECK (plazo_dias_habiles > 0)` |
| `area_destino_id` | uuid | FK → `area`; debe estar activa al registrar la versión |
| `vigente_desde`, `vigente_hasta` | timestamptz | Igual que en `asignacion`; `EXCLUDE` sin superposición por tipo |
| `registrada_por` | uuid | FK → `usuario` |

**Tipo ofrecible (FR-025)**: `tipo_tramite.estado = 'ACTIVO'` **y** el área destino de su
condición vigente está `ACTIVA`.

## Esquema `historial` (módulo Historial)

### `evento` (solo anexar; FR-026 a FR-031)

| Campo | Tipo | Reglas |
|---|---|---|
| `secuencia` | bigint | PK, sin huecos, asignada bajo `pg_advisory_xact_lock` (D3) |
| `id` | uuid | UNIQUE |
| `fecha_hora` | timestamptz | Del servidor |
| `actor_tipo` | text | `USUARIO` \| `SISTEMA` \| `ANONIMO` (intento de inicio de sesión con un usuario inexistente) |
| `actor_id` | uuid, nulo | Id del usuario; no es una FK (Historial no conoce las tablas de Administración) |
| `actor_nombre_usuario` | text, nulo | Usuario autenticado o **usuario intentado** (FR-004) |
| `actor_rol` | text, nulo | Rol **en el momento** de la actuación (FR-013) |
| `actor_area_id`, `actor_area_nombre` | uuid, text, nulos | Área en el momento de la actuación |
| `accion` | text | Catálogo de acciones (abajo) |
| `entidad_tipo` | text | `USUARIO`, `AREA`, `TIPO_TRAMITE`, `SESION`, `HISTORIAL`, … (y `EXPEDIENTE` en el futuro) |
| `entidad_id` | text, nulo | |
| `entidad_etiqueta` | text, nulo | Nombre legible en ese momento (FR-031: se sigue identificando aunque luego se desactive) |
| `detalle` | jsonb | Valores anteriores y nuevos, motivo, resultado. **Nunca** contraseñas ni hashes |
| `evento_corregido_id` | uuid, nulo | Referencia al evento que corrige (FR-028) |
| `hash_anterior` | bytea (32) | |
| `hash` | bytea (32) | `SHA-256(hash_anterior ‖ JCS(evento sin hash))` |

**Protección**: el rol de la aplicación solo tiene `INSERT` y `SELECT`, y un disparador
`BEFORE UPDATE OR DELETE` lanza un error (D3).

**Catálogo inicial de acciones**: `INICIO_SESION_EXITOSO`, `INICIO_SESION_FALLIDO` (motivo:
`CREDENCIALES_INVALIDAS` \| `USUARIO_DESACTIVADO` \| `CUENTA_BLOQUEADA`), `CUENTA_BLOQUEADA`,
`CUENTA_DESBLOQUEADA` (detalle: `bloqueadoHasta`, la hora real en que venció el bloqueo; el
evento se registra en el primer intento posterior), `SESION_CERRADA` (motivo), `CONTRASENA_CAMBIADA`,
`CONTRASENA_REASIGNADA`, `ACCESO_DENEGADO`, `USUARIOS_CONSULTADOS` (FR-035; detalle: los
filtros y la página consultados), `USUARIO_CONSULTADO` (FR-035; `entidad_id` = el usuario
consultado; detalle: `recurso` = `DETALLE` \| `ASIGNACIONES`), `USUARIO_CREADO`, `USUARIO_EDITADO`,
`USUARIO_ACTIVADO`, `USUARIO_DESACTIVADO`, `ASIGNACION_CAMBIADA`, `AREA_CREADA`,
`AREA_EDITADA`, `AREA_ACTIVADA`, `AREA_DESACTIVADA`, `TIPO_TRAMITE_CREADO`,
`TIPO_TRAMITE_EDITADO`, `CONDICIONES_TIPO_TRAMITE_CAMBIADAS`, `TIPO_TRAMITE_ACTIVADO`,
`TIPO_TRAMITE_DESACTIVADO`, `INTEGRIDAD_VERIFICADA`, `INTEGRIDAD_ALTERADA`, `INTEGRIDAD_ERROR`
(FR-029: toda verificación queda registrada con su resultado), `ALERTA_INTEGRIDAD_REVISADA`.

Los eventos de consulta (FR-035) guardan qué se pidió, **nunca** los datos devueltos.

**Corrección de eventos (FR-028)**: un evento que corrige a otro lleva su `id` en
`evento_corregido_id`; `registrarEvento` rechaza un `evento_corregido_id` que no exista.

**Ancla externa**: tras confirmar cada evento se anexa la línea `fecha|secuencia|hash` a
`/datos/historial/anclas.log` (research D3). El ancla no es una tabla: vive en el volumen de
archivos para que alterar la base de datos no baste para ocultar un cambio.

### `verificacion_integridad`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK (también es el id de la tarea en pg-boss) |
| `origen` | text | `PROGRAMADA` \| `MANUAL` |
| `solicitada_por` | uuid, nulo | Administrador, si es manual |
| `estado` | text | `PENDIENTE` → `EN_CURSO` → `CORRECTA` \| `ALTERADA` \| `ERROR` |
| `iniciada_en`, `finalizada_en` | timestamptz, nulos | |
| `eventos_verificados` | bigint | |
| `ultima_secuencia` | bigint, nulo | |
| `primera_secuencia_afectada` | bigint, nulo | Punto del historial afectado (escenario H2-E4) |
| `detalle` | jsonb | Hallazgos por tipo: `HUELLA_INVALIDA`, `SECUENCIA_FALTANTE`, `NO_COINCIDE_CON_ANCLA` (⇒ `ALTERADA`) y `SIN_ANCLA` (⇒ `ERROR` si no hay otros) |

### `alerta_integridad`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | uuid | PK |
| `verificacion_id` | uuid | FK → `verificacion_integridad` |
| `creada_en` | timestamptz | |
| `revisada_por`, `revisada_en` | uuid, timestamptz, nulos | Mientras sean nulos, la alerta aparece al iniciar sesión a todo Administrador del sistema |

Se crea una alerta por cada verificación con estado `ALTERADA` o `ERROR` (FR-029); el motivo y
la primera secuencia afectada, si la hay, se leen de su `verificacion_integridad`.

## Relaciones

```text
administracion.area 1 ──< asignacion >── 1 usuario 1 ──< sesion
administracion.area 1 ──< condicion_tipo_tramite >── 1 tipo_tramite
historial.evento ··· (referencias lógicas por id y etiqueta, sin FK entre esquemas)
historial.verificacion_integridad 1 ──< alerta_integridad
```

## Correspondencia con los requisitos

| Requisito | Dónde se cumple |
|---|---|
| FR-003, FR-008, FR-032 | `sesion` + `usuario.debe_cambiar_contrasena` |
| FR-004, FR-006, FR-007 | `usuario.intentos_fallidos`, `bloqueado_hasta`; eventos `INICIO_SESION_*` |
| FR-010, FR-012, FR-013, SC-008 | `asignacion` (exclusión temporal) + `evento.actor_rol` y `actor_area_*` |
| FR-016, FR-020 | Reglas del dominio + bloqueos en la transacción (research D6) |
| FR-035 | Eventos `USUARIOS_CONSULTADOS` y `USUARIO_CONSULTADO` en `historial.evento` |
| FR-022 a FR-025, SC-008 | `tipo_tramite` + `condicion_tipo_tramite` |
| FR-026 a FR-031, SC-001, SC-002 | `historial.evento`, `verificacion_integridad`, `alerta_integridad` |
