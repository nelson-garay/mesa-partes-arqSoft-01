# Investigación y decisiones: Reportes mínimos de expedientes (007)

**Plan**: [plan.md](plan.md) · **Spec**: [spec.md](spec.md)

Cada decisión tiene la forma *Decisión · Justificación · Alternativas descartadas*. Las cinco que el
responsable pidió analizar tienen además un ADR corto en [adr/](adr/). Marcas: **[PROPUESTA]** espera
aprobación; **[SUPUESTO]** no comprobado; **[PENDIENTE]** depende del docente o del instituto.

No quedan `NEEDS CLARIFICATION`. **No se ejecutó Docker, ni pruebas, ni k6, ni `EXPLAIN`**: todo lo que
se dice del plan de consulta es razonamiento sobre las migraciones existentes y está marcado como **sin
verificar**.

## Hechos verificados en el código

Fundamentan las decisiones. Cada uno se leyó en el archivo indicado.

**Estado público**

- `backend/src/modules/consulta/domain/estado-publico.ts:14-24`: `calcularEstado` devuelve ARCHIVADO si
  hay `archivo`; si no, RESPONDIDO si hay al menos una respuesta; si no, EN_TRAMITE si hay al menos una
  derivación; si no, RECIBIDO. **Cuenta cualquier derivación**, vigente o no (una devolución también).
- `consulta/application/consultar-seguimiento.use-case.ts:40-56`: el estado se arma con
  `seguimiento.hechosDe` (derivaciones y archivo) y `respuestas.deExpediente`.
- `derivacion/infrastructure/postgres-seguimiento.ts:13-48`: el archivo sale de
  `derivacion.archivo_expediente`; las derivaciones, de **todas** las filas de `derivacion.derivacion`
  del expediente. `respuestas/infrastructure/postgres-respuestas-publicas.ts:11-22`: las respuestas son
  **todas** las filas de `respuestas.respuesta` del expediente (sin filtro).

**Fecha de ingreso** (confirmado en la aclaración de la spec)

- `recepcion/application/registrar-expediente.ts:155`: `recibidoEn = reloj.ahora()`.
- `recepcion/presentation/recepcion.schema.ts:42-56`: esquema estricto; `recibido_en` no viaja.
- `006_recepcion.sql:26`: `recibido_en timestamptz NOT NULL`; trigger `expediente_protegido` (líneas
  79-100; ampliado en 008 y 012).

**Permisos de base de datos**

- `postgres/initdb/01-roles.sh`: **dos** roles, `migrador` (dueño de los esquemas) y `app_mesa_partes` (el
  único que usa la API; un solo `pg.Pool`).
- `001_esquemas-y-permisos.sql:14-21`: USAGE sobre `administracion` e `historial`; privilegios por
  defecto solo en `administracion`.
- Cada migración da su propio USAGE y sus GRANT tabla por tabla:
  `006_recepcion.sql:9,251-255` (SELECT e INSERT sobre `recepcion.expediente`),
  `009_derivacion.sql:8,171-175`, `010_respuestas.sql:8,102-103`, `012_archivo.sql:103`
  (`SELECT, INSERT ON derivacion.archivo_expediente`).
- **Conclusión**: `app_mesa_partes` **ya puede** leer las cuatro tablas que necesita el reporte.

**Cómo resolvieron 002, 003 y 005 la lectura entre módulos** (precedente)

- 002: `recepcion` recibe `accesoDocumentos` y `documentosExternos` por puertos que arma `aplicacion.ts`
  con fábricas de Derivación y Respuestas (`aplicacion.ts:150-157`).
- 003: ADR-015, `crearConsultaAcceso(pool)`: el **proveedor** exporta por su `index.ts` una fábrica de
  solo lectura; el **consumidor** declara el puerto; `aplicacion.ts` inyecta. Se descartó expresamente
  «que Recepción lea las tablas de Derivación (rompe la regla 3 del C4 nivel 3)».
- 005: `crearSeguimientoPublico(pool)` y `crearRespuestasPublicas(pool)` para `consulta`. El mismo
  rol, el mismo pool; **ningún GRANT nuevo** para la lectura entre esquemas.

**Índices existentes** (los vigentes tras la 012)

- `recepcion.expediente`: PK `id`; `expediente_bandeja (canal, revisado_en, recibido_en)`;
  `expediente_por_tipo (tipo_tramite_id, recibido_en)`; `expediente_por_derivar (recibido_en) WHERE
  derivado_en IS NULL` (008:14). **Ninguno tiene `recibido_en` como primera columna sin predicado.**
- `derivacion.derivacion`: `derivacion_por_expediente (expediente_id, creada_en)`;
  `derivacion_bandeja (area_destino_id, estado, finalidad, creada_en)` (completo, se conserva);
  `derivacion_vigente_por_area (expediente_id, area_destino_id) WHERE estado IN (...)`;
  `derivacion_bandeja_vigente` y `derivacion_enviados (area_origen_id, creada_en DESC)`, ambos
  **parciales con `archivada_en IS NULL`**; `derivacion_archivadas_destino` y `derivacion_archivadas_origen`,
  **parciales con `archivada_en IS NOT NULL`** (012:89-98).
- `derivacion.archivo_expediente`: `UNIQUE (expediente_id)`.
- `respuestas.respuesta`: `respuesta_por_expediente (expediente_id, registrada_en)` (010:64).

**Catálogo de eventos**

- `historial/domain/evento.ts`: `ACCIONES` y `TIPOS_ENTIDAD` son listas en
  código; `validarNuevoEvento` las usa (rechaza con `EVENTO_INVALIDO` lo que no esté en ellas).
- `004_historial.sql`: `accion` y `entidad_tipo` son `text NOT NULL` **sin `CHECK`**.
  `005_historial-actor-administrado.sql` solo cambia el `CHECK` de `actor_tipo`. **Agregar una acción o
  un tipo de entidad no requiere migración.** Contraste: `notificaciones.envio.plantilla` sí tiene
  `CHECK` (por eso 005 tocó esa tabla).

**Migraciones**

- `backend/migrations/` llega hasta `012_archivo.sql`. `specs/005-respuesta-consulta-archivo/tasks.md`
  reserva `013_conformidad.sql` para la fase 5 (T118, T124; «ninguna otra migración la referencia»); sin
  implementar (T118 y T124 sin marcar).
- `backend/src/shared/db/migraciones.ts:33`: `checkOrder: true` (node-pg-migrate rechaza aplicar una
  migración anterior a una ya aplicada).

**PDF y auditoría del cargo**

- `recepcion/application/generar-cargo.use-case.ts:46-61`: el evento `CARGO_REIMPRESO` se registra
  **antes** de `generadorCargo.generar`; si falla, la excepción sube y no hay PDF.
- `recepcion/infrastructure/cargo-pdf.ts:6-8`: `@cantoo/pdf-lib`, A4, Helvetica, todo texto por `aWinAnsi`.
- `recepcion/infrastructure/win-ansi.ts`: puro, sin imports; lo usan `cargo-pdf.ts` y
  `tests/unit/recepcion/win-ansi.test.ts`.
- `recepcion/presentation/recepcion.controller.ts:253-261`: el PDF se entrega con `Cache-Control:
  no-store` y `Content-Disposition: attachment`. La reimpresión es un `GET` solo del Operador
  (`recepcion.routes.ts:68-73`).
- `INSTITUCION` es una constante de `recepcion.module.ts:61`, **no** se exporta por `index.ts`.

**Otros**

- `GET /areas`: cualquier usuario autenticado (`administracion/presentation/areas.routes.ts:17`);
  sirve para llenar el filtro de área del Operador sin ruta nueva.
- `shared/errores.ts`: no hay una clase para «servicio no disponible» (503).
- `perf/`: `comun.js`, `credenciales.json` (lo escribe `sembrar-perf`), `precargar-derivacion.sql` y
  `precargar-respuestas.sql` dan volumen; `respuestas.k6.js` es el patrón.

---

## D1. Cómo obtiene `reportes` los estados sin importar módulos → [ADR-018](adr/ADR-018-estados-del-reporte-sin-importar-modulos.md)

**Decisión [PROPUESTA].**

1. `reportes` **declara** un puerto `LecturaDeConteos` en su dominio. Recibe un periodo (rango de fechas
   de Lima) y un alcance (global o un área) y devuelve **cuántos expedientes hay por combinación de tres
   hechos**: `archivado`, `conRespuesta`, `conDerivacion`. Son como máximo 8 filas.
2. Una **única** sentencia SQL de solo lectura, en `reportes/infrastructure/`, la implementa. **No
   calcula el estado**: solo los tres hechos y su conteo.
3. La **precedencia** vive en `reportes/domain/estado-reporte.ts` (tres comparaciones). El dominio
   convierte las 8 combinaciones en 4 estados y suma. Así la regla de negocio está en TypeScript, probable
   sin base de datos.
4. La **coherencia con la consulta del ciudadano** no se confía a la disciplina: la garantiza una
   **matriz de equivalencia** (D10) que compara las 8 combinaciones contra `calcularEstado` y, de extremo a
   extremo, el estado que cuenta el reporte contra el que devuelve `POST /publico/seguimiento` para
   expedientes reales en cada estado.
5. La consulta se instancia dentro del propio módulo con el `pool` que recibe (como todo repositorio
   postgres); **`aplicacion.ts` no contiene SQL**. `aplicacion.ts` inyecta solo lo que es de otros
   módulos: el registro de auditoría y los nombres de área.

**Por qué no el SQL en `aplicacion.ts`, tal como se planteó.** Es viable, pero: (a) pone consultas dentro de
la raíz de composición, que hoy solo crea y conecta; (b) no se puede probar por separado sin levantar toda
la aplicación; (c) el límite que ADR-015 quiere proteger (que ningún módulo dependa de tablas ajenas) se
vuelve invisible en lugar de acotado. Con la consulta en `reportes/infrastructure/` el acoplamiento a
esquemas ajenos queda en **un archivo con nombre propio**, bajo prueba. El costo es el mismo.

**Alternativas evaluadas** (detalle en el ADR):

| | Alternativa | Veredicto |
|---|---|---|
| A | Puerto de `reportes` + SQL en `aplicacion.ts` | Viable; peor ubicación que la propuesta |
| **B** | **Puerto de `reportes` + SQL en `reportes/infrastructure`, con hechos y matriz de equivalencia** | **Propuesta** |
| C | Tres puertos, uno por proveedor, y `reportes` combina en memoria | Descartada: ids por millar de filas, tres instantáneas, y repite igual la precedencia |
| D | Una vista SQL de `reportes` creada por migración que une los tres esquemas | Descartada para esta entrega: necesita migración (y número), y esconde la precedencia en SQL; es la opción si el reporte crece |
| E | Mover `calcularEstado` a `shared/` y que ambos módulos la usen | Mejor contra la contradicción, pero edita código de 005 ya entregado y probado; queda como **alternativa a aprobar** si prefiere cero duplicación |
| F | Llamar a la consulta pública por expediente | Descartada: N+1 y verificación Argon2id por cada uno |
| G | Guardar el estado en una columna | Descartada por la spec: el estado no se guarda |

**Consecuencias.** Una excepción a la regla 3 del C4 nivel 3, acotada a cuatro tablas y solo SELECT. Si
cambia el nombre de una columna leída, la prueba de integración de la consulta falla (no el runtime en
producción). La precedencia está en dos sitios; la matriz de equivalencia es **obligatoria** y no
recortable.

## D2. Permisos de base de datos → [ADR-019](adr/ADR-019-permisos-de-base-de-datos-del-reporte.md)

**Decisión [PROPUESTA].**

- Las consultas de lectura las ejecuta **`app_mesa_partes`**, el mismo rol de toda la API.
- **No hace falta ningún GRANT nuevo**: ya tiene USAGE sobre `recepcion`, `derivacion` y `respuestas` y
  SELECT sobre `recepcion.expediente`, `derivacion.derivacion`, `derivacion.archivo_expediente` y
  `respuestas.respuesta` (hechos arriba).
- El mínimo privilegio se aplica **dentro de la conexión**: la consulta se ejecuta en una transacción
  `READ ONLY` (`BEGIN READ ONLY`). Aunque alguien añadiera por error un `UPDATE`, la base lo rechaza.
- Una prueba de integración comprueba tres cosas: que la consulta corre con el rol de la aplicación, que
  una escritura dentro de esa transacción falla, y que **no se concedió nada nuevo** (comparar los
  privilegios de `app_mesa_partes` antes y después).

**Por qué.** Es lo que hicieron 002, 003 y 005: un pool y un rol. Un rol `lector_reportes` solo tendría
efecto con un segundo pool y exige tocar `postgres/initdb/01-roles.sh`, que **solo corre cuando el volumen
de PostgreSQL está vacío**: en un despliegue existente habría que crear el rol a mano y migrar la
configuración. El valor de seguridad es bajo: el módulo ya está acotado por dependency-cruiser y por la
transacción de solo lectura.

**Alternativas.** (1) Rol `lector_reportes` con SELECT por columnas: máximo aislamiento, costo operativo
alto, no aplica a despliegues existentes. (2) Vista en el esquema `reportes` propiedad del `migrador` que
el rol solo lee: el rol de la API no tocaría las tablas base, pero exige migración y número (D6). Ambas
quedan como camino de endurecimiento futuro, no para esta entrega.

## D3. Rendimiento de los conteos por periodo → [ADR-020](adr/ADR-020-rendimiento-de-conteos-por-periodo.md)

**Decisión [PROPUESTA].**

1. **Predicado sargable.** El periodo se expresa como un rango sobre `recibido_en`, con los extremos
   convertidos a instantes de Lima en la consulta (mismo mecanismo que el predicado de fechas de la vista
   de archivados, `postgres-derivacion.repository.ts:411-415`). **No** se usa el patrón de la lista de
   Recepción (`(recibido_en AT TIME ZONE 'America/Lima')::date`, `postgres-expediente.repository.ts:257`),
   porque aplica la función a la **columna** y ningún índice sobre `recibido_en` podría usarse. La
   semántica es la misma: un ingreso a las 23:30 de Lima cuenta en ese día.
2. **Los hechos usan índices que ya existen**: `archivo_expediente (expediente_id)` único;
   `respuesta_por_expediente`; `derivacion_por_expediente`. Cada uno es una sola búsqueda por expediente,
   así que no hace falta ningún índice nuevo para los hechos.
3. **Alcance por área sin duplicados.** El filtro de área se escribe como «el expediente está en el
   conjunto de expedientes de esa área» (semiunión), **no** como un JOIN: así un expediente con varias
   derivaciones se cuenta una vez (FR-012) y la suma sigue igualando al total (SC-001).
4. **Predicado del área escrito para usar los índices parciales.** `derivacion_enviados` solo cubre
   `archivada_en IS NULL` y `derivacion_archivadas_origen` solo `IS NOT NULL`; ninguno se puede usar con
   un predicado que no mencione `archivada_en`. El alcance dice «archivada o no», así que la consulta
   debe enunciar las dos ramas (`... AND archivada_en IS NULL` **o** `... AND archivada_en IS NOT NULL`)
   para que el planificador pueda combinar los dos índices parciales. Para el destino basta
   `derivacion_bandeja`, que es completo. **[SUPUESTO sin verificar]**: que el planificador elija esa
   combinación.
5. **Lo que probablemente falta**: un índice con `recibido_en` como primera columna en
   `recepcion.expediente`. Sin él, un día o un mes recorre toda la tabla para devolver unas decenas o
   cientos de filas. Con el volumen de AC06 (180 000 expedientes) eso son cientos de milisegundos en
   caliente y más en frío; con el volumen de la base de pruebas de la 002, es indiferente. PostgreSQL 18 puede
   usar `expediente_por_tipo (tipo_tramite_id, recibido_en)` con un «salto» sobre la primera columna
   **[SUPUESTO sin verificar]**; no se debe contar con eso.
6. **Decisión sobre el índice: medir primero.** La propuesta es **no** crear el índice por adelantado
   (Principio VI) y definir una **puerta de decisión** en la fase 4: si en la base de rendimiento
   (`perf/precargar-*.sql`) el `EXPLAIN (ANALYZE, BUFFERS)` de la consulta de un **día** muestra un
   `Seq Scan` sobre `recepcion.expediente` y el p95 de k6 supera 2 s, se escribe la migración **013** con:
   `expediente_por_ingreso ON recepcion.expediente (recibido_en)`. Si no, se deja constancia en
   `validacion.md` de que no hizo falta.
7. **Evidencia sin Docker**: este plan **no pudo** obtener un plan de ejecución. Se deja una prueba de
   integración (`reportes-plan-consulta.test.ts`, escrita en la fase 4, **sin ejecutar** aquí) que
   ejecuta `EXPLAIN (FORMAT JSON)` de las tres granularidades y del filtro de área, y falla si encuentra
   un `Seq Scan` sobre `derivacion.derivacion` o `respuestas.respuesta` (los hechos). Sobre
   `recepcion.expediente` solo informa, para la puerta del punto 6.
8. **k6 acotada** (D10): `perf/reportes.k6.js`, 2 minutos, 20 usuarios; umbral p95 ≤ 2 s (margen sobre el
   límite de 5 s de SC-008) y 0 % de errores.

**Alternativas.** (1) Crear el índice ya: sencillo, pero obliga a una migración ahora y a coordinar con la
013. (2) Un índice por expresión sobre la fecha de Lima: sirve al patrón de Recepción pero solo al día;
mes y año quedarían a medias. (3) Una tabla de conteos precalculados: contradice «el estado es el actual»
y añade un trabajo de actualización que hay que mantener. Descartadas.

## D4. Alcance por rol en el servidor → [ADR-021](adr/ADR-021-alcance-por-rol-en-el-servidor.md)

**Decisión [PROPUESTA].**

| Rol | Puede consultar | Alcance que aplica el servidor | Filtro de área | Informe PDF |
|---|---|---|---|---|
| Operador de Mesa de Partes | Sí | **Global**; con `areaId`, expedientes de esa área | Sí | Sí |
| Usuario de área | Sí | Los expedientes **de su área** (origen o destino de alguna derivación) | **No** | No (403) |
| Dirección General | Sí | Igual que Usuario de área | **No** | No (403) |
| Administrador del sistema | Sí | **Global** (solo conteos) | **No** | No (403) |
| Sin sesión | No | — | — | — |

- El **alcance** se calcula en el caso de uso con una función pura `alcanceDe(usuario, filtros)` que
  recibe el rol y el `areaId` **de la sesión** (`UsuarioEnSesion`), nunca de la petición. Para un Usuario
  de área o de Dirección el `areaId` de la sesión **es** el alcance; no existe ningún camino por el que un
  valor de la petición lo reemplace.
- Si un rol distinto del Operador envía `areaId`, la respuesta es **400 `FILTRO_NO_PERMITIDO`**, no se
  ignora en silencio, para que un intento de manipulación sea visible y comprobable en las pruebas (FR-011,
  SC-003). El Administrador tampoco tiene filtro de área (la spec le da «conteos globales»).
- El rol se exige con `requerirRol(...)` del mismo modo que el resto (una denegación responde 403 y queda
  como `ACCESO_DENEGADO`, FR-015 de 001). Para el informe, `requerirRol('OPERADOR_MESA_PARTES')`.
- La **respuesta no incluye** ninguna columna de expediente (ni código, ni administrado, ni id), solo
  números. El Administrador recibe exactamente la misma forma: la garantía de FR-010 es estructural, no una
  máscara.
- Un expediente **sin ninguna derivación** (Recibido, o archivado por Mesa de Partes sin derivar) no está
  en el alcance de ningún área: lo cuentan solo el Operador y el Administrador (aclaración de la spec).
- **[SUPUESTO]** Un Operador cuyo reporte pida el área «Mesa de Partes» obtiene los expedientes donde esa
  área fue origen o destino de alguna derivación, lo que incluye casi todos los derivados; es la misma regla
  y no un caso especial.
- **[PENDIENTE]** (spec, FR-010) validar con el docente los permisos del Administrador y la diferencia con
  la HU21 («Dirección u operador»). El plan los implementa **como están en la spec** y concentra la tabla de
  arriba en una sola función, para que cambiarlos sea editar un lugar.

**Alternativas.** (1) Filtrar en la pantalla: no es una barrera (Principio IV). (2) Ignorar `areaId` en
silencio para los demás roles: menos ruido, pero oculta intentos y hace más difícil probar FR-011.
(3) Dar al Administrador el filtro por área: da conteos por área, que la spec no pide.

## D5. Informe PDF y auditoría → [ADR-022](adr/ADR-022-informe-pdf-y-auditoria-previa.md)

**Decisión [PROPUESTA].**

- **Generador**: `reportes/infrastructure/informe-pdf.ts` con `@cantoo/pdf-lib` (A4, Helvetica), detrás del
  puerto `GeneradorInformeReporte` (`generar(datos): Promise<Buffer>`). El contenido (líneas de texto) se
  arma en una función pura probada aparte, como `lineasDelCargoConEstilo` del cargo.
- **Texto en WinAnsi**: todo texto pasa por `aWinAnsi`. Como `reportes` no puede importar `recepcion`
  (FR-022), el helper **[PROPUESTA E]** se mueve a `src/shared/pdf/win-ansi.ts` (puro, sin imports) y
  `recepcion/infrastructure/win-ansi.ts` queda como una línea que lo reexporta, de modo que
  `cargo-pdf.ts` y `tests/unit/recepcion/win-ansi.test.ts` no cambian. Alternativa: copiarlo (dos copias a
  mantener). El nombre de un área puede traer caracteres fuera de WinAnsi; por eso pasa por aquí.
- **Contenido del informe**: institución (dato inyectado, **[PROPUESTA H]**: se exporta `INSTITUCION` de
  Recepción y `aplicacion.ts` lo pasa), título «Reporte de expedientes», periodo (tipo y valor, con el
  rango en hora de Lima), filtros aplicados (estado, área o «todas»), alcance, tabla de conteos (los cuatro
  estados, «Pendientes» y total), **«Quién lo generó»** (nombre completo y rol del usuario de la sesión),
  **fecha y hora de generación** (Lima, del `Reloj`), la aclaración de que **los estados son los actuales**
  y la leyenda **«Este informe no es un documento firmado digitalmente.»** (FR-018). Sin nombres del
  administrado ni datos personales (FR-013).
- **Evento nuevo** `REPORTE_EXPEDIENTES_GENERADO`, tipo de entidad nuevo `REPORTE`, sin id (un informe no
  tiene identificador propio) y con etiqueta «Reporte de expedientes <periodo>». Detalle: periodo,
  valor, estado y área filtrados, `formato: 'PDF'` y `generadoEn`. Actor: el usuario de la sesión (rol y
  área de ese momento).
- **Orden y fallo** (patrón de `generar-cargo.use-case.ts:46-61`): (1) obtener los conteos, (2) registrar el
  evento, (3) generar el PDF. Si el paso 2 falla, no hay PDF.
  **[PROPUESTA E]** el fallo se traduce en **503 `AUDITORIA_NO_DISPONIBLE`** con un mensaje claro («No se
  pudo registrar la generación del informe. No se entregó el PDF. Inténtelo de nuevo.»), para cumplir
  «el usuario ve un aviso claro» (spec, escenario 4 de la historia 3). El cargo deja subir un error
  genérico; aquí la spec pide el aviso.
- **Respuesta HTTP**: `GET`, `application/pdf`, `Cache-Control: no-store`, `Content-Disposition:
  attachment; filename="reporte-expedientes.pdf"` (como el cargo). Es un `GET` que deja un evento,
  igual que `EXPEDIENTE_CONSULTADO` y `CARGO_REIMPRESO`.
- **El PDF y la pantalla muestran lo mismo**: ambos consumen el **mismo** `Reporte` del caso de uso
  `consultar`; el generador no consulta la base.
- **Catálogo y migración**: agregar la acción y el tipo de entidad es **un cambio de código** en
  `historial/domain/evento.ts`; no hay `CHECK` en la base (hechos arriba), así que **no se necesita
  migración** para el evento.

**Alternativas.** (1) Generar primero y registrar después: viola la spec. (2) Registrar en la misma
transacción que escribe algo: aquí no se escribe nada más, así que basta una llamada. (3) Un tipo de
entidad existente (`HISTORIAL`): es para la verificación de integridad y mezclaría usos. (4) Un servicio de
PDF externo: fuera de alcance (FR-019).

## D6. Migración y numeración

**Decisión. Aprobada el 2026-12-12, con cambio de numeración.**

- **La 007 no necesita ninguna migración para ser correcta**: no crea tablas, columnas ni permisos
  (D2), el evento no tiene `CHECK` (D5), y el índice es condicional (D3).
- **Si la puerta de medición lo exige, la migración es la `013`**, llamada
  `013_reportes-indices.sql`, con un único `CREATE INDEX` sobre `recepcion.expediente (recibido_en)`.
- **La reserva de la fase 5 de la 005 pasa a la `014`** (`014_conformidad.sql`, en lugar de
  `013_conformidad.sql`). Hoy esa fase no está implementada (T118 y T124 de `specs/005-.../tasks.md` sin
  marcar), así que **mover la reserva no rompe ninguna base ya migrada**: ninguna aplicó la 013 de la 005.
- **Regla de orden** (`checkOrder: true`, `migraciones.ts:33`): **no se usa la 014 antes que la 013**.
  Si la 013 de la 007 no se escribe (el índice no hizo falta), la 005 puede usar la 014 dejando un hueco
  inofensivo, o volver a la 013: **eso lo decide quien integre la 005**, y se anota en su `tasks.md`.
- **Efecto sobre la 005**: si se escribe la 013 de la 007, hay que actualizar en los artefactos de la 005
  (`tasks.md` T118, T124, T131 y sus menciones; `plan.md`, `data-model.md`) el número 013 → 014. Es la
  tarea T049 de esta funcionalidad; **no se hace por adelantado** y **no se toca la spec 005**.
- La migración tendría su prueba de integración propia (el índice existe; las pruebas de migraciones de
  001 a 005 siguen verdes).

**Alternativas.** (1) La 013 de la 007 y la 005 sin cambio: choca si ambas se integran. (2) `014` para la
007 y la 013 para la 005 (la propuesta original): descartada por el responsable; deja a la 007 dependiente de
la decisión de la fase 5 de la 005. (3) Una carpeta de migraciones por módulo: cambia la herramienta.

## D7. Periodo: contrato, validación y huso de Lima

**Decisión [PROPUESTA].**

- Parámetros: `periodo` (`DIA` | `MES` | `ANIO`) y `valor`, con formato según el periodo:
  `AAAA-MM-DD`, `AAAA-MM`, `AAAA`. Dos parámetros y no tres opcionales, para que no existan combinaciones
  contradictorias (por ejemplo `dia` y `anio` a la vez).
- **Validación** (400 con `DatosInvalidosError`): formato; fecha **real** (2026-02-30 se rechaza); año
  entre **2000 y 2100** **[PROPUESTA G]** (un periodo futuro dentro del rango devuelve ceros, sin error, como
  pide la spec).
- **Rango**: `desde` = inicio del periodo y `hasta` = inicio del siguiente (intervalo semiabierto). Se
  calcula con aritmética de fechas **sin zona** (año, mes, día) y la base lo convierte a instante con
  `AT TIME ZONE 'America/Lima'`. Lima no tiene horario de verano (UTC−5 fijo), así que no hay horas
  repetidas ni inexistentes. El 31 de diciembre a las 23:30 de Lima cuenta en el año que termina
  aunque en UTC ya sea enero.
- **Instante de generación**: `Reloj.ahora()`, mostrado en hora de Lima.
- **Pruebas de frontera** (unitarias): 23:59:59.999 y 00:00:00 de Lima, fin de mes y fin de año, bisiesto.

## D8. Forma de la respuesta y filtro `estado` **[PROPUESTA F]**

- La respuesta **siempre** trae `total`, `porEstado` (los cuatro) y `pendientes`; así SC-001 (la suma de los
  estados es igual al total) se puede comprobar en cualquier consulta.
- El filtro `estado` es de **presentación**: el servidor lo valida y lo repite en `filtros.estado`; la
  pantalla y el PDF **destacan** ese estado y siguen mostrando los cuatro y el total (escenario 4 de la historia 1, alineado el 2026-12-12). Ningún dato
  se pierde ni se oculta en el servidor.
- `pendientes` = `RECIBIDO` + `EN_TRAMITE`, rotulado como agrupación.
- La respuesta repite el **aviso del estado actual** como texto, para que pantalla y PDF digan lo mismo
  (FR-007) y la prueba de contrato lo exija.
- `alcance`: `GLOBAL` (Operador sin filtro, Administrador) o `AREA` (con `areaId` y `areaNombre`: el área de
  la sesión o la filtrada por el Operador).

## D9. Frontend

- Ruta `/reportes` y enlace «Reportes» en la cabecera, **para los cuatro roles** (la guarda de rol es de
  sesión; el servidor decide el alcance).
- Una página con: selector de periodo (día, mes, año) y su valor; selector de estado; selector de área **solo
  si el rol es Operador** (llenado con `GET /areas`, que ya permite a cualquier usuario autenticado); botón
  «Descargar informe PDF» **solo para el Operador** (fase 3).
- Muestra: total, los cuatro estados, «Pendientes (Recibido + En trámite)», el aviso «Los estados son los
  actuales, no los que tenía cada expediente en su fecha de ingreso» y el alcance.
- Ceros cuando no hay datos (no mensaje de error). Errores de validación en español.
- Sin gráficos, sin listados (fuera de alcance).
- **[SUPUESTO]** Los estados se muestran con los mismos nombres que la consulta del administrado
  (`NOMBRES_DE_ESTADO`: Recibido, En trámite, Respondido, Archivado); esos nombres son [PENDIENTE] de
  validación con el instituto en la 005, y aquí se copian a un solo lugar de `reportes`.

## D10. Pruebas (resumen; las tareas las escribe `/speckit-tasks`)

| Prueba | Qué comprueba | Criterios |
|---|---|---|
| **Matriz de equivalencia, unitaria** | Las 8 combinaciones de hechos dan el mismo estado en `reportes` que en `calcularEstado` de `consulta` (la prueba importa ambos; las pruebas no están sujetas a dependency-cruiser) | SC-002 |
| **Equivalencia de extremo a extremo, integración** | Se crean expedientes reales en los cuatro estados por los casos de uso existentes (registrar, derivar, responder, archivar). Para cada uno, el estado de `POST /publico/seguimiento` coincide con el grupo en el que lo cuenta `GET /reportes/expedientes` | SC-002 |
| Periodo | Rangos, fin de mes y de año, bisiesto, fechas falsas, año fuera de rango | FR-001, FR-015 |
| Huso | Ingreso a las 23:30 y a las 00:00 de Lima en día, mes y año | SC-005, FR-001 |
| Suma | La suma de los cuatro estados es igual al total, también con varias derivaciones y varias respuestas por expediente | SC-001, FR-012 |
| Alcance | Con expedientes de varias áreas: Usuario de área y Dirección cuentan 0 ajenos, aunque envíen `areaId`; el expediente sin derivación no lo cuenta un área; el Operador filtra por área; el Administrador recibe solo conteos | SC-003, SC-004, FR-009 a FR-011 |
| Forma de la respuesta | El esquema de la respuesta no admite campos de expediente (Ajv con `additionalProperties: false`) | SC-004, FR-013 |
| Vacío | Periodo sin datos y periodo futuro devuelven ceros | SC-006 |
| Solo lectura | Una escritura en la transacción del reporte falla; los privilegios del rol no cambian | D2 |
| PDF (unitaria) | Las líneas del informe incluyen quién, cuándo, filtros, aviso del estado actual, leyenda de no firmado, y ningún dato personal; pasan por `aWinAnsi` | FR-017, FR-018, FR-013 |
| PDF (integración) | El evento queda **antes** del PDF; con el registro de eventos fallando no hay PDF y la respuesta es 503; los otros roles reciben 403 | SC-007, FR-020 |
| Plan de consulta | `EXPLAIN (FORMAT JSON)` de día, mes, año y área; sin `Seq Scan` en derivaciones ni respuestas | D3 |
| k6 acotada | Ver abajo | SC-008 |
| Contrato | Ajv contra `contracts/openapi.yaml` | — |
| Frontend | Componentes (campos por rol, botón PDF solo Operador, ceros, aviso) y E2E de los cuatro roles | — |
| Regresión | `evento-acciones-005.test.ts` y homólogo; pruebas de `win-ansi` y del cargo; `depcruise` | — |

**k6 acotada** (`perf/reportes.k6.js`, **sin ejecutar** en este plan): 2 minutos, 20 usuarios virtuales:
5 operadores (reporte global y por área en día, mes y año; **un** informe PDF cada 20 s en total para no
medir la generación como carga normal), 10 usuarios de área, 3 de Dirección, 2 administradores. Antes:
`sembrar-perf` y, si se quiere volumen, `perf/precargar-derivacion.sql` y `perf/precargar-respuestas.sql`
(no cubren periodos distintos: **[SUPUESTO]** hay que ampliar la precarga con ingresos repartidos en meses,
tarea de la fase 4). Umbrales: `http_req_duration` p95 ≤ 2000 ms y máximo < 5000 ms (SC-008);
`http_req_failed` = 0; `checks` = 100 %.
