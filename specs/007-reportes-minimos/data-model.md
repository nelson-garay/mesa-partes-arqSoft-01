# Modelo de datos: Reportes mínimos de expedientes (007)

**Plan**: [plan.md](plan.md) · **Decisiones**: [research.md](research.md) (D1, D3, D6)

**Esta funcionalidad no crea tablas, columnas, índices obligatorios, restricciones, disparadores ni
permisos.** Solo lee. Este documento deja explícito **qué lee**, **de dónde sale cada hecho** y **qué
objetos de dominio** (en memoria) se arman con eso. Marcas: **[PROPUESTA]**, **[SUPUESTO]**,
**[PENDIENTE]**.

## 1. Lo que lee (cuatro tablas y un puerto, solo SELECT)

| Tabla | Columnas que usa la consulta | Para qué | Quién es dueño | GRANT que ya existe |
|---|---|---|---|---|
| `recepcion.expediente` | `id`, `recibido_en` | Universo del periodo: expedientes cuyo `recibido_en` cae en el rango de Lima | Recepción | `SELECT, INSERT` (`006_recepcion.sql:252`) |
| `derivacion.archivo_expediente` | `expediente_id` | Hecho `archivado`: existe un registro de archivo | Derivación | `SELECT, INSERT` (`012_archivo.sql:103`) |
| `respuestas.respuesta` | `expediente_id` | Hecho `conRespuesta`: existe al menos una respuesta | Respuestas | `SELECT, INSERT` (`010_respuestas.sql:103`) |
| `derivacion.derivacion` | `expediente_id`, `area_origen_id`, `area_destino_id`, `archivada_en` | Hecho `conDerivacion`: existe alguna fila (cualquier estado); y, con un área, el **alcance** | Derivación | `SELECT, INSERT` + `UPDATE` por columnas (`009_derivacion.sql:171-175`) |
| — (puerto) | nombre de un área por id | Mostrar el nombre del área filtrada | Administración | Lo entrega `aplicacion.ts` (no es SQL de `reportes`) |

- **No lee** ninguna otra columna: ni `codigo`, ni `condiciones`, ni `clave_consulta_hash`, ni
  `recepcion.administrado`, ni documentos, ni textos de respuesta, ni indicaciones de derivación.
  Es la garantía estructural de FR-013 y FR-010: aunque la consulta tuviera un defecto, **no hay dato
  personal que filtrar** porque nunca sale de la base.
- **No escribe** nada. La consulta se ejecuta en una transacción `READ ONLY` (D2).
- `USAGE` sobre `recepcion`, `derivacion` y `respuestas` lo dieron 006, 009 y 010 a `app_mesa_partes`.
  **No hace falta ningún GRANT nuevo.**

## 2. Hechos y estado: de dónde sale cada uno

Los tres hechos son los mismos que alimentan la consulta pública (`research.md`, «Hechos verificados»):

| Hecho | Definición en `reportes` | Equivale a, en la consulta pública |
|---|---|---|
| `archivado` | Existe una fila de `derivacion.archivo_expediente` con ese `expediente_id` | `hechos.archivo !== null` (`postgres-seguimiento.ts`) |
| `conRespuesta` | Existe al menos una fila de `respuestas.respuesta` con ese `expediente_id` | `respuestas.length > 0` (`postgres-respuestas-publicas.ts`) |
| `conDerivacion` | Existe al menos una fila de `derivacion.derivacion` con ese `expediente_id` (vigente o no, de cualquier finalidad, incluidas las devoluciones) | `derivaciones.length > 0` (`postgres-seguimiento.ts`) |

**Precedencia** (dominio de `reportes`, `estado-reporte.ts`; equivalente a `calcularEstado`):

| `archivado` | `conRespuesta` | `conDerivacion` | Estado | Pendientes |
|---|---|---|---|---|
| sí | (cualquiera) | (cualquiera) | `ARCHIVADO` | no |
| no | sí | (cualquiera) | `RESPONDIDO` | no |
| no | no | sí | `EN_TRAMITE` | sí |
| no | no | no | `RECIBIDO` | sí |

Las 8 combinaciones posibles se asignan a exactamente un estado: la suma de los cuatro estados es el
total (SC-001). Un expediente respondido y luego archivado cuenta como `ARCHIVADO` (fila 1).

**[SUPUESTO]** Un expediente «archivado sin derivación» (Mesa de Partes archiva lo que ingresó y no
requiere más curso, `politica-archivo.ts:106-118`) tiene `archivado = sí` y `conDerivacion = no`; es
`ARCHIVADO` y lo cuentan el Operador y el Administrador, pero ningún área (aclaración de la spec).

## 3. Alcance: qué expedientes entran

| Alcance | Condición sobre el expediente |
|---|---|
| `GLOBAL` | Ninguna (todos los del periodo) |
| `AREA(a)` | El expediente está en el conjunto «`id` de las derivaciones con `area_destino_id = a`» **unido** al de «`area_origen_id = a`», sin importar el estado ni `archivada_en` |

- Se expresa como **pertenencia a un conjunto** (semiunión), no como unión de tablas: un expediente con
  varias derivaciones de la misma área se cuenta **una vez** (FR-012).
- A diferencia de la vista de archivados (`postgres-derivacion.repository.ts:392-404`, que exige
  `archivada_en IS NOT NULL`), aquí cuenta **cualquier** derivación. Es la corrección de la
  aclaración 2026-12-12 de la spec.
- El valor de `a` sale de la **sesión** (Usuario de área y Dirección) o del filtro validado del Operador
  (D4). Nunca de otro lugar.

## 4. Periodo: cómo se convierte en un rango

| Periodo | `valor` | `desde` (incluido) | `hasta` (excluido) |
|---|---|---|---|
| `DIA` | `2026-12-31` | 2026-12-31 | 2027-01-01 |
| `MES` | `2026-12` | 2026-12-01 | 2027-01-01 |
| `ANIO` | `2026` | 2026-01-01 | 2027-01-01 |

Las fechas son **de calendario, sin zona**. La consulta las convierte a instantes con
`AT TIME ZONE 'America/Lima'` y compara `recibido_en >= desde AND recibido_en < hasta` (D3, D7). Lima
es UTC−5 todo el año.

## 5. Objetos de dominio (en memoria, no persistentes)

Nombres y campos conceptuales; las firmas exactas se fijan al implementar.

### `Periodo` (valor)

| Campo | Tipo | Regla |
|---|---|---|
| `tipo` | `DIA \| MES \| ANIO` | Obligatorio |
| `valor` | texto | Formato según el tipo; fecha real; año entre 2000 y 2100 **[PROPUESTA G]** |
| `desde`, `hasta` | fecha de calendario | Derivadas del tipo y del valor (sección 4) |

### `Alcance` (valor)

| Campo | Tipo | Regla |
|---|---|---|
| `tipo` | `GLOBAL \| AREA` | Lo decide `alcanceDe(usuario, filtros)` (D4) |
| `areaId` | uuid, solo si `AREA` | De la sesión o del filtro del Operador |

### `ConteoPorHechos` (lo que devuelve el puerto de lectura)

Una fila por combinación de hechos con al menos un expediente: `archivado`, `conRespuesta`,
`conDerivacion` y `cantidad` (entero ≥ 1). Como máximo 8 filas. Vacío = cero expedientes.

### `Reporte` (resultado del caso de uso)

| Campo | Tipo | Regla |
|---|---|---|
| `periodo` | `Periodo` | Repetido en la respuesta |
| `alcance` | `Alcance` + `areaNombre` | `areaNombre` por el puerto de áreas |
| `estadoDestacado` | estado o nulo | El filtro `estado` (presentación, D8) |
| `total` | entero ≥ 0 | Suma de las filas |
| `porEstado` | `{RECIBIDO, EN_TRAMITE, RESPONDIDO, ARCHIVADO}` | Siempre los cuatro, con 0 si no hay |
| `pendientes` | entero ≥ 0 | `RECIBIDO + EN_TRAMITE`; agrupación, no estado |
| `generadoEn` | instante | `Reloj.ahora()` |

**Invariante**: `total = RECIBIDO + EN_TRAMITE + RESPONDIDO + ARCHIVADO` (SC-001). Se comprueba al armar
el `Reporte`; si no se cumpliera, es un error de programación y no se entrega un número engañoso.

### `DatosDelInforme` (entrada del generador de PDF, fase 3)

`Reporte` + `institucion` + `generadoPor` (nombre completo y rol del usuario de la sesión) + los filtros
aplicados en texto + el aviso del estado actual + la leyenda de no firmado. **Sin ningún dato del
administrado.**

## 6. Evento de auditoría (fase 3)

| Campo | Valor |
|---|---|
| `accion` | `REPORTE_EXPEDIENTES_GENERADO` (nueva en `ACCIONES`) |
| `entidad.tipo` | `REPORTE` (nuevo en `TIPOS_ENTIDAD`); sin `id` |
| `entidad.etiqueta` | «Reporte de expedientes <periodo> <valor>» |
| `actor` | `USUARIO`, con id, nombre de usuario, rol y área de la sesión |
| `detalle` | `periodo`, `valor`, `estado` (o nulo), `areaId` (o nulo), `formato: 'PDF'`, `generadoEn` |

Va a `historial.evento` (tabla existente, solo anexar). **No requiere migración**: `accion` y
`entidad_tipo` son `text` sin `CHECK` (`004_historial.sql`). El catálogo está en código
(`historial/domain/evento.ts`). Ver el reporte en pantalla **no** genera evento (FR-016).

## 7. Índices

| Índice | Estado | Uso en esta funcionalidad |
|---|---|---|
| `archivo_expediente_unico (expediente_id)` | Existe | Hecho `archivado` |
| `respuesta_por_expediente (expediente_id, registrada_en)` | Existe | Hecho `conRespuesta` |
| `derivacion_por_expediente (expediente_id, creada_en)` | Existe | Hecho `conDerivacion` |
| `derivacion_bandeja (area_destino_id, estado, finalidad, creada_en)` | Existe (completo) | Alcance por destino |
| `derivacion_enviados` + `derivacion_archivadas_origen` (parciales) | Existen | Alcance por origen, si la consulta enuncia las dos ramas de `archivada_en` (D3, punto 4) |
| `expediente_por_ingreso (recibido_en)` en `recepcion.expediente` | **No existe. CONDICIONAL [PROPUESTA]** | Periodos cortos sobre una tabla grande; **solo si** la medición lo exige (D3, punto 6). Migración `014`, **no escrita** |

## 8. Trazabilidad

| Requisito | Elemento |
|---|---|
| FR-001, FR-002 | `recibido_en` y rango de Lima (secciones 1 y 4); no se lee `fecha_presentacion` |
| FR-003, FR-004 | Hechos y precedencia (sección 2); invariante de suma (sección 5) |
| FR-005 | `pendientes` (sección 5) |
| FR-007 | Aviso del estado actual (`Reporte` y `DatosDelInforme`) |
| FR-008 a FR-012 | Alcance (sección 3) |
| FR-013 | Lista de columnas leídas (sección 1): ninguna personal |
| FR-014 | Cero filas → ceros (sección 5) |
| FR-016, FR-020 | Evento (sección 6) |
| FR-022 | Ninguna dependencia entre módulos: el SQL vive en `reportes` y solo usa el `pool` |
