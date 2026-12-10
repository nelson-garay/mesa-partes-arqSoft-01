# Modelo de datos: Derivación interna de expedientes

**Fecha**: 2026-12-08 · **Plan**: [plan.md](plan.md) · **Decisiones**: [research.md](research.md)

PostgreSQL 18. Hay dos migraciones nuevas:

- `008_recepcion-derivado.sql`: cambio en el esquema `recepcion` de la 002;
- `009_derivacion.sql`: esquema nuevo `derivacion`.

Para el esquema `historial` no hay migración: las acciones son texto y su catálogo vive en el
dominio (`evento.ts`). Como en 001 y 002:

- no hay claves foráneas entre esquemas (regla 3 del C4 nivel 3, research D1);
- las fechas son `timestamptz` tomadas del reloj del servidor (America/Lima para mostrar);
- los id son `uuid`;
- nada se borra.

---

## Cambio en el esquema `recepcion` (módulo Recepción, de la 002)

### `expediente` *(columnas nuevas)*

| Columna | Tipo | Reglas |
|---|---|---|
| `derivado_en` | `timestamptz NULL` | Fecha de la **primera** derivación de Mesa de Partes. Se fija una sola vez (FR-012, research D1) |
| `derivado_por` | `uuid NULL` | Operador que derivó. `CHECK ((derivado_en IS NULL) = (derivado_por IS NULL))` |

- **Disparador** `recepcion.proteger_expediente` (se reemplaza). Además de `revisado_en` y
  `revisado_por`, admite cambiar `derivado_en` y `derivado_por` **solo de NULL a un valor**.
  Cualquier otro cambio sigue prohibido.
- **Permiso**: `GRANT UPDATE (derivado_en, derivado_por) ON recepcion.expediente TO app_mesa_partes`.
- **Índice**: `expediente_por_derivar (recibido_en) WHERE derivado_en IS NULL`, para la lista de
  "por derivar" (FR-012).
- **Datos existentes**: quedan con `derivado_en NULL`, es decir, por derivar, que es su estado
  real.
- **Reversión de la migración**: restaura el disparador de la 006 y elimina las dos columnas y el
  índice.

---

## Esquema `derivacion` (módulo Derivación, nuevo)

```text
operacion 1 ──< derivacion >── 0..1 derivacion (devuelve_id: la que devuelve)
    │                 └── 0..1 derivacion (deriva_desde_id: la del área que derivó)
    └──< documento_derivacion (0..1 por operación en esta funcionalidad)
```

### `operacion`

Una acción de una persona: una derivación (de uno o varios destinos) o una devolución. Agrupa la
derivación múltiple (FR-023) y lleva la idempotencia.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `tipo` | `text` | `CHECK (tipo IN ('DERIVACION','DEVOLUCION'))` |
| `usuario_id` | `uuid` | Quien actuó |
| `clave_idempotencia` | `uuid` | `UNIQUE (usuario_id, clave_idempotencia)` (research D2) |
| `creada_en` | `timestamptz` | `DEFAULT now()` |

Solo `INSERT`, con un disparador contra `UPDATE`, `DELETE` y `TRUNCATE`.

### `derivacion`

Cada fila es una derivación hacia **un** área (FR-004).

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | Estable: punto de extensión de la firma (FR-025, research D13) |
| `operacion_id` | `uuid` FK → `operacion` | `NOT NULL` |
| `expediente_id` | `uuid` | `NOT NULL`. Id de Recepción (sin FK entre esquemas) |
| `expediente_codigo` | `text` | `NOT NULL`. Copia **no personal** para buscar y mostrar |
| `area_origen_id` | `uuid` | `NOT NULL` |
| `area_destino_id` | `uuid` | `NOT NULL`. `CHECK (area_destino_id <> area_origen_id)` (RN-03, confirmada) |
| `area_sugerida_id` | `uuid NULL` | Solo en la derivación de ingreso: el área de las condiciones congeladas (FR-002, H1-E2) |
| `responsable_id` | `uuid` | `NOT NULL` |
| `responsable_rol` | `text` | Rol vigente al derivar (FR-013 de 001) |
| `responsable_area_id` | `uuid` | Área vigente al derivar. Es igual a `area_origen_id` |
| `creada_en` | `timestamptz` | `DEFAULT now()`. No editable |
| `indicaciones` | `text` | `NOT NULL`, de 1 a 2000 caracteres sin contar los espacios de los extremos. En una devolución, guarda el **motivo** (FR-020) |
| `finalidad` | `text` | `CHECK (finalidad IN ('ATENCION','CONOCIMIENTO'))` |
| `es_devolucion` | `boolean` | `NOT NULL DEFAULT false` |
| `devuelve_id` | `uuid NULL` FK → `derivacion` | `UNIQUE`. `CHECK (es_devolucion = (devuelve_id IS NOT NULL))` |
| `deriva_desde_id` | `uuid NULL` FK → `derivacion` | La derivación del área de origen que habilitó esta (NULL en el ingreso). Sirve para el recorrido |
| `estado` | `text` | `CHECK (estado IN ('PENDIENTE_RECEPCION','RECIBIDA','DEVUELTA','DERIVADA'))`. Nombres **[PENDIENTE]** (research D11) |
| `recibida_en` / `recibida_por` | `timestamptz NULL` / `uuid NULL` | Se fijan juntas y una sola vez |
| `cerrada_en` / `cerrada_por` | `timestamptz NULL` / `uuid NULL` | Se fijan juntas y una sola vez |
| `cerrada_por_derivacion_id` | `uuid NULL` FK → `derivacion` | En DEVUELTA, la devolución creada; en DERIVADA, la derivación nueva |

**Restricciones adicionales**:

- `UNIQUE (operacion_id, area_destino_id)`: no se repite un área en una derivación múltiple.
- Coherencia entre el estado y las demás columnas (`CHECK`):
  - en `PENDIENTE_RECEPCION`, no hay datos de recepción ni de cierre;
  - en `RECIBIDA`, hay datos de recepción y no de cierre;
  - en `DEVUELTA` y `DERIVADA`, hay datos de cierre y `cerrada_por_derivacion_id`;
  - `DERIVADA` exige además los datos de recepción.

**Disparador `proteger_derivacion`** (research D4):

- prohíbe `DELETE` y `TRUNCATE`;
- en un `UPDATE`, compara `to_jsonb(NEW)` y `to_jsonb(OLD)` sin las columnas de estado, que deben
  ser iguales;
- solo admite las transiciones válidas:

| Desde | Hacia | Acción | Requisito |
|---|---|---|---|
| (inserción) | PENDIENTE_RECEPCION | Derivar, o devolver (la fila nueva) | FR-004, FR-021 |
| PENDIENTE_RECEPCION | RECIBIDA | Confirmar la recepción | FR-011 |
| PENDIENTE_RECEPCION | DEVUELTA | Devolver sin confirmar | FR-019 |
| RECIBIDA | DEVUELTA | Devolver después de confirmar | FR-019 |
| RECIBIDA | DERIVADA | Derivar a otra área para atención, o Mesa de Partes que vuelve a derivar una devolución | FR-018 |

**Permisos**: `SELECT` e `INSERT`; `UPDATE (estado, recibida_en, recibida_por, cerrada_en,
cerrada_por, cerrada_por_derivacion_id)`. Sin `DELETE`.

**Índices** (research D7):

| Índice | Columnas | Uso |
|---|---|---|
| `derivacion_bandeja_vigente` | `(area_destino_id, creada_en) WHERE estado IN ('PENDIENTE_RECEPCION','RECIBIDA')` | Bandeja por defecto (FR-010) |
| `derivacion_bandeja` | `(area_destino_id, estado, finalidad, creada_en)` | Bandeja con filtros (FR-009) |
| `derivacion_enviados` | `(area_origen_id, creada_en DESC)` | Enviados (FR-031) |
| `derivacion_por_expediente` | `(expediente_id, creada_en)` | Recorrido (FR-027) |
| `derivacion_vigente_por_area` | `(expediente_id, area_destino_id) WHERE estado IN ('PENDIENTE_RECEPCION','RECIBIDA')` | Acceso (FR-026), reglas FR-001 y FR-017 |
| `derivacion_por_codigo` | `(expediente_codigo)` | Búsqueda por código |

### `documento_derivacion`

Archivo opcional que acompaña a una operación de derivación (FR-005, research D9). El archivo está
en el volumen de ADR-012, guardado por Recepción.

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` PK | |
| `operacion_id` | `uuid` FK → `operacion` | `UNIQUE`: un documento por operación en esta funcionalidad |
| `nombre_original` | `text` | |
| `tipo_mime` | `text` | `CHECK (tipo_mime IN ('application/pdf','application/zip'))` |
| `tamano_bytes` | `bigint` | `> 0` |
| `sha256` | `bytea` | `octet_length = 32` |
| `ruta` | `text` | `UNIQUE`. Relativa al volumen (`documentos/AAAA/MM/<uuid>`) |
| `incorporado_en` / `incorporado_por` | `timestamptz` / `uuid` | |

Solo `INSERT`, con un disparador contra `UPDATE`, `DELETE` y `TRUNCATE`.

---

## Entidades de dominio (módulo Derivación)

| Entidad o valor | Archivo | Responsabilidad |
|---|---|---|
| `Derivacion` | `domain/derivacion.ts` | Crea derivaciones válidas: indicaciones obligatorias, origen distinto del destino y finalidad. Aplica las transiciones: `confirmarRecepcion(areaUsuario)`, `devolver(areaUsuario, rol, motivo)` (que devuelve la fila nueva), `cerrarPorDerivacion(nuevaId)` |
| `EstadoDerivacion` | `domain/estado-derivacion.ts` | Los cuatro estados; `esVigente()` |
| `Finalidad` | `domain/finalidad.ts` | `ATENCION` o `CONOCIMIENTO` |
| `PoliticaDerivacion` | `domain/politica-derivacion.ts` | Reglas configurables (research D8) y las de quién deriva (FR-001), multiplicidad (FR-017, FR-023 y FR-024) y cierre (FR-018). Recibe el **estado del expediente**: lista de derivaciones vigentes, `derivadoEn` y `claseDocumento` |
| `SituacionExpediente` | `domain/situacion-expediente.ts` | Vista de las derivaciones de un expediente, leída bajo el bloqueo. Responde `vigentesDe(area)`, `atencionesVigentes()` y `habilitaDerivar(area, rol)` |
| `ResumenExpediente` | `domain/resumen-expediente.ts` | Lo que Derivación necesita de Recepción: `id`, `codigo`, `canal`, `areaDestinoId` congelada, `claseDocumento`, `revisadoEn`, `derivadoEn` |
| `Acceso` | `domain/acceso.ts` | `{ datos, documentos, voucher, motivo }`, que calcula `ConsultaAcceso` (research D5 y D6). `voucher` solo es verdadero con una derivación vigente de ATENCION |

### Reglas de validación (resumen)

| Regla | Dónde | Error |
|---|---|---|
| Indicaciones o motivo obligatorios, de 1 a 2000 caracteres | Esquema HTTP + entidad | 400 `ENTRADA_INVALIDA` |
| Finalidad obligatoria por destino | Esquema HTTP | 400 |
| Destino activo y distinto del origen (FR-007) | Política + `ConsultaAreas` | 409 `AREA_INACTIVA` / `AREA_DESTINO_IGUAL_ORIGEN` |
| Solo derivan los habilitados (FR-001) | Política | 403 `SIN_PERMISO_DERIVAR` + `ACCESO_DENEGADO` |
| Ingreso ya derivado y sin devolución (H1-E6) | `derivado_en` + política | 409 `EXPEDIENTE_YA_DERIVADO` |
| Recepción no confirmada antes de derivar (H3-E2) | Política | 409 `RECEPCION_NO_CONFIRMADA` |
| Varios destinos solo en documentos de comunicación (FR-024) | Política | 409 `DERIVACION_MULTIPLE_NO_PERMITIDA` |
| Área repetida en una derivación múltiple | Esquema + `UNIQUE` | 400 |
| Más de una atención vigente con FR-017 = no | Política, bajo el bloqueo | 409 `ATENCION_YA_VIGENTE` |
| Estado cambiado por otra persona | `UPDATE` condicional | 409 `DERIVACION_CAMBIO_ESTADO` (con el estado actual) |
| Mesa de Partes intenta devolver | Política | 409 `MESA_PARTES_NO_DEVUELVE` |
| Devolver a un área desactivada | `ConsultaAreas.bloquearActivas` | 409 `AREA_INACTIVA` (confirmada, D16) |
| Voucher sin una derivación vigente de ATENCION | `Acceso.voucher` | 403 `VOUCHER_SOLO_ATENCION` + `ACCESO_DENEGADO` (D5) |

RN-04 (no derivar un expediente archivado) se pospone a la 005: en la 003 ningún expediente está
archivado, así que no hay regla ni campo que lo represente.

## Relaciones con otros módulos

| Necesita | De | Por (`index.ts`) |
|---|---|---|
| Resumen, nombres por lote, detalle y descarga de documentos del expediente; marcas de revisado y derivado | Recepción | `expedientes.*`, `documentos.*` |
| Subir, confirmar y leer el documento de derivación | Recepción | `archivos.*` (research D9) |
| Áreas activas con la cantidad de personal activo; existencia de un área; bloqueo `FOR SHARE` de las áreas destino (D16) | Administración | `areas.listarActivas()`, `areas.existeActiva()`, `areas.bloquearActivas(areaIds)`, `usuarios.activosPorArea()` *(nuevos)* |
| Registrar eventos | Historial | `registrarEvento` |
| Regla de acceso por expediente y conteo de las derivaciones de un área que requieren acción | (Derivación la ofrece a Recepción y a Administración) | `crearConsultaAcceso(pool)`: `accesoDeArea`, `tieneDerivacionVigente`, `contarPendientesDeAccion` (ADR-015) |

## Correspondencia con los requisitos

| Requisito | Dónde |
|---|---|
| FR-001 | `PoliticaDerivacion.habilitaDerivar`; `requerirRol` de las rutas |
| FR-002, FR-003 | `GET …/preparacion`: área sugerida desde `ResumenExpediente.areaDestinoId`; `area_sugerida_id` |
| FR-004, FR-006 | Columnas de `derivacion`; disparador `proteger_derivacion` |
| FR-005 | `documento_derivacion` + `archivos.*` de Recepción |
| FR-007, FR-008 | `CHECK` de origen y destino; Derivación nunca escribe en `recepcion` salvo `derivado_en` |
| FR-009, FR-010, FR-031 | Índices de bandeja y enviados |
| FR-011 | Transición a RECIBIDA |
| FR-012 | `recepcion.expediente.derivado_en` + `expediente_por_derivar` |
| FR-013, FR-014 | `finalidad`; la 005 tomará solo las de ATENCION |
| FR-015 a FR-017, FR-024, FR-030 | `PoliticaDerivacion` + variables (research D8) |
| FR-018 | Transición a DERIVADA + `cerrada_por_derivacion_id` |
| FR-019 a FR-022 | `es_devolucion`, `devuelve_id UNIQUE`, transición a DEVUELTA |
| FR-023 | `operacion` + `UNIQUE (operacion_id, area_destino_id)` |
| FR-025 | `derivacion.id` estable + `sha256` del documento |
| FR-026, FR-027 | `ConsultaAcceso` + `derivacion_vigente_por_area`; recorrido por `derivacion_por_expediente` |
| FR-028 | Eventos de research D12 en la misma transacción |
| FR-029 | Ninguna operación de la 004 tendrá `UPDATE` sobre `derivacion` (permisos por columna) |
| FR-032 | `marcarRevisadoSiFalta` en la misma transacción (research D14) |
