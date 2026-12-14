# Validación: Observación y subsanación de expedientes (004-lite)

**Rama**: `004-observacion-subsanacion` · **Documento de cierre de la fase F** · **Fecha de redacción**: 2026-12-13

**Estado**: **verificación casi completa; T085 quedó parcial tras la sesión manual del 2026-12-14 (2.7): cronometraje hecho por el desarrollador, sin la prueba con 5 usuarios de SC-003**. El rendimiento (k6) se midió la noche del 2026-12-13 (2.6). Las fases A a D (núcleo) están construidas y la
**CI #105** (commit `3dddf85`, rama `004-observacion-subsanacion`) está **en verde** con el E2E, la integración, el contrato
y las unitarias del backend. Las fases recortables **E1 a E4 no se implementaron**. Los k6 de la 004 (SC-012) se ejecutaron
la noche del 2026-12-13 (2.6, con limitaciones). Sigue abierta la parte restante de T085 (la prueba con usuarios de SC-003 y los errores de C5 a mano) y la revisión del
responsable (T144). Este documento dice qué se
ejecutó, quién lo ejecutó, qué se vio y qué **no** se ejecutó. Nada se da por verificado sin una corrida registrada.

**Etiquetas de evidencia**

| Etiqueta | Significado |
|---|---|
| **[CC]** | La ejecutó Claude Code, sin Docker (unitarias, componentes, `typecheck`, `lint`, `depcruise`, `prettier`). |
| **[CI]** | La ejecutó la integración continua de GitHub (CI #105, commit `3dddf85`, 2026-12-13, en verde). Aquí se transcribe el resultado que informó el responsable. |
| **[MANUAL]** | La ejecutó el responsable, con Docker o a mano. Aquí se transcribe lo que informó; Claude no la volvió a correr. |
| **[ESCRITA]** | La prueba está escrita y **no se ha ejecutado**: sin resultado. |
| **[NO IMPLEMENTADO]** | La funcionalidad no existe en esta entrega (recorte). |
| **[PENDIENTE]** | Lo debe decidir el docente o el instituto. |

---

## 1. Resumen

| Capa | Resultado | Etiqueta |
|---|---|---|
| Unitarias del backend | **96 suites y 1360 pruebas pasadas** en la CI #105; antes, la misma cifra con `typecheck`, `lint` y `depcruise` sin errores (2026-12-13) | [CI] y [CC] |
| Componentes del frontend | **27 suites y 256 pruebas en verde**; `typecheck` y `lint` sin errores (2026-12-13). **Corrida LOCAL, no de CI**: no se tiene la línea de la CI para esta capa | [CC] |
| Integración (corrida completa) | **81 suites y 695 pruebas pasadas** en la CI #105 (incluye las de las fases A y B; reemplaza al «694 de 695» anterior) | [CI] |
| Contrato (corrida completa) | **20 suites y 146 pruebas pasadas** en la CI #105 (reemplaza al «145 de 146» anterior) | [CI] |
| E2E | **66 pruebas pasadas en 2,4 min** en la CI #105, entre ellas `observacion-subsanacion.spec.ts` y las 3 de `alerta-integridad.spec.ts` (ver 3.4) | [CI] |
| Límite de Caddy con el stack real | `34 000 000` bytes → `413` de Caddy; `32 000 000` bytes → pasa a la aplicación | [MANUAL] |
| `npm run verificar-documentos` con el stack | **No se ejecutó**; lo cubre la suite `verificar-documentos-subsanacion.test.ts`, que pasó en la CI #105 | [CI] (la suite) |
| k6 de la 004 (SC-012, subsanación) | **Ejecutados el 2026-12-13, noche** (2.6): consulta p95 346,77 ms sin degradación; subsanación p95 454 a 543 ms en 3 corridas de 20 de 20. **Limitación**: SC-012 mide solo la tabla `observacion` (200 filas), sin subsanaciones ni documentos | [MANUAL] |
| Cronometraje de SC-001 y SC-003 (T085) | **Medido el 2026-12-14 por el desarrollador, no por un usuario externo** (2.7). SC-001 (< 1 min): 35 s, 42 s y 39 s. SC-003 (< 5 min): 4 min 40 s y 4 min 20 s, con poco margen (40 s y 20 s). La prueba con 5 personas de SC-003 **no se realizó** (0 de 5) | [MANUAL] parcial |

Históricos (para ver la evolución): unitarias, fase B, 94 suites y 1355 pruebas (T068, [CC]); fase C, 25 suites y 244 pruebas de
componentes (T083, [CC]); integración fase A, 63 pruebas en 5 suites y contrato fase A, 7 pruebas ([MANUAL], T036); corrida
completa fase B, integración 694 de 695 y contrato 145 de 146 ([MANUAL], una prueba de cada una corregida sin volver a
correr: la CI #105 la cierra). Los números de unitarias y de componentes son los de la corrida de cierre de hoy (T142).

---

## 2. Lo verificado

### 2.1 [CC] Comprobaciones estáticas y unitarias (T142, 2026-12-13)

- `backend/`: `npm run typecheck`, `npm run lint`, `npm run depcruise` (sin violaciones, con las cinco reglas nuevas de
  Observaciones) y `npm run test:unit`: **96 suites, 1360 pruebas, todas en verde**.
- `frontend/`: `npm run typecheck`, `npm run lint` y `npm test -- --maxWorkers=2`: **27 suites, 256 pruebas, todas en verde**.
- `prettier --check`: ver 2.4.

### 2.2 [CC] R1 — archivos de 007 intactos (2026-12-13)

`git diff main -- backend/src/modules/reportes backend/src/modules/consulta/domain/estado-publico.ts
backend/tests/unit/reportes/filtros-esquema.test.ts backend/tests/integration/reportes/equivalencia-con-seguimiento.test.ts`
→ **vacío**. R2 (`filtros-esquema`) y R5 (`reportes-no-menciona-observaciones`) están dentro de las 1360 unitarias en verde.

### 2.3 [MANUAL] Integración y contrato, según lo informado por el responsable (anteriores a la CI #105)

- **Fase A (T036)**: integración, 63 pruebas en 5 suites; contrato, 7 pruebas; todas en verde. Las suites son las de T002,
  T011, T032, T033 y T034 (integración) y la de T031 (contrato).
- **Fase B**: corrida completa de integración, **694 de 695**; de contrato, **145 de 146**. Una prueba falló en cada una y se
  corrigió después, **sin volver a correr** (no hay registro de cuál era cada una). **La CI #105 (2.5) las cierra**: 695 de 695
  y 146 de 146.
- **Límite de Caddy** (T037 y T070, stack real): Caddy arranca con la configuración nueva (*healthy*); un envío de
  **34 000 000 bytes** a `/api/v1/publico/seguimiento/subsanacion` recibe `413` sin cuerpo de Caddy y uno de
  **32 000 000 bytes** pasa a la aplicación (`403 CSRF_RECHAZADO` por falta de cabecera, que prueba que llegó).

### 2.4 [CC] Formato y sintaxis de los documentos (2026-12-13)

`specs/` y `docs/` están en `.prettierignore`, así que `prettier --check` no los revisa. Sí revisa `README.md` y
`backend/openapi/openapi.yaml`, y **ambos ya incumplían el formato antes de esta fase** (comprobado con la versión de `HEAD`);
no se reformatearon para no mezclar cambios. Una edición propia del `openapi.yaml` dejó un `:` dentro de un texto sin comillas
que rompía el YAML (lo detectó `prettier` como error de sintaxis); se corrigió y el archivo vuelve a analizarse sin error.
Las pruebas de contrato que lo leen **no se corrieron entonces**; sí pasaron después en la CI #105 (2.5).

### 2.5 [CI] CI #105 (commit `3dddf85`, rama `004-observacion-subsanacion`, en verde, 2026-12-13)

| Capa | Resultado en la CI #105 |
|---|---|
| E2E | **66 pruebas pasadas en 2,4 min**, incluidas `observacion-subsanacion.spec.ts` y las 3 de `alerta-integridad.spec.ts` |
| Integración | **81 suites y 695 pruebas pasadas** (el repositorio tiene 81 archivos `.test.ts` de integración, así que corrió todo) |
| Contrato | **20 suites y 146 pruebas pasadas** (20 archivos de contrato) |
| Unitarias del backend | **96 suites y 1360 pruebas pasadas** |

Lo que esa corrida **no** incluye: las unitarias del frontend (27 suites, 256 pruebas) se registran como corrida **LOCAL** (2.1),
porque no se tiene la línea de la CI; ni los k6, que no se ejecutaron. El resultado se transcribe tal como lo informó el
responsable; Claude no abrió la CI. Con él quedan respaldados, por prueba concreta:

- **E2E sobre el sistema real** (`observacion-subsanacion.spec.ts`): Secretaría confirma la recepción y observa; el correo
  llega a Mailpit sin el motivo ni la clave; el administrado consulta sin sesión, ve el aviso destacado, no deja la clave en
  la URL ni en el almacenamiento, y subsana con un AGREGA y un REEMPLAZA; Mesa de Partes no ve «Observar»; el área ve el
  detalle subsanado y descarga la versión anterior y `dni.pdf` con su contenido intacto; sin errores de consola. Cubre C1 a
  C7, D2 y D3 y el recorrido de A7.
- **Integración**: `migraciones-observaciones`, `condicion-observado`, `observar`, `observar-derivacion-otra-area`,
  `aviso-observacion`, `concurrencia-observar`, `subsanar`, `subsanar-credenciales`, `concurrencia-reemplazo`,
  `descarga-version` y `verificar-documentos-subsanacion`.
- **Contrato**: `observaciones`, `subsanacion` y `consulta-observacion`.

### 2.6 [MANUAL] Mediciones de rendimiento (2026-12-13, noche, hora de Lima; informadas por el responsable)

Rama `004-observacion-subsanacion`, que incluye `main` con la 007. Claude no volvió a correrlas; se transcriben.

**Equipo.** Intel Core i5-1235U (12.ª generación), 10 núcleos y 12 hilos; 16 835 268 608 bytes de RAM física (unos 15,7 GiB).
Docker ve 12 CPU y 8 154 984 448 bytes (unos 7,6 GiB). **k6 corre en la misma máquina que el stack** (laptop): las cifras
incluyen la competencia por CPU entre el generador de carga y el sistema.

**Preparación.** Stack de rendimiento con `perf/.env.k6`, **sin** `docker-compose.pruebas.yml`; base recreada con `down -v` del
stack de pruebas; administrador y `sembrar-perf`. Precargas: 3a derivación (6000 expedientes y 11 000 derivaciones); 3b
(400 respuestas y 200 archivados); 3d (200 observaciones, todas vigentes, 0 subsanaciones, 0 documentos); 3c (12 000
expedientes `PERF-2001` entre 2024-12-01 y 2026-11-28).

**Conteos SQL tras las precargas.**

| Dato | Cantidad |
|---|---|
| Expedientes `PERF-2000` / `PERF-2001` | 6000 / 12 000 |
| Derivaciones `PERF-2000` / `PERF-2001` | 11 000 / 6000 |
| Respuestas `PERF-2000` / `PERF-2001` | 400 / 6000 |
| Archivados `PERF-2000` / `PERF-2001` | 200 / 6000 |
| Observaciones | 200 |
| Subsanaciones | 0 |
| Documentos de subsanación | 0 |
| Usuarios `perf` | 55 |

**Decisión de orden (desviación respecto de lo documentado).** Las precargas se corrieron en el orden 3a, 3b, 3d, 3c, no en el
documentado. Motivo: 3d antes de 3b dejaba 150 observaciones vigentes sobre expedientes archivados (3b no excluye observados y
3d solo excluye archivados si 3b corrió antes). El conjunto elegible resultó de **400 expedientes, no 900**, de modo que el grupo
de la cadena quedó vacío y **no hay subsanadas**.

**Limitaciones de esta medición (no esconder).**
- **SC-012 mide volumen solo sobre la tabla `observacion` (200 filas)**; `subsanacion` y `documento_subsanacion` están vacías.
- Los 30 expedientes de `consulta.k6.js` **no tienen observaciones**: la medición **no cubre el armado de la respuesta de un
  expediente observado** (la que añade la observación vigente y la lista de documentos).
- **Deuda:** 3d (`precargar-observaciones.sql`) no es coherente con 3b (`precargar-respuestas.sql`): según el orden en que se
  corran, deja observaciones vigentes sobre expedientes archivados o un conjunto elegible reducido. No se corrigió.
- En el stack de rendimiento `SMTP_SERVIDOR` está vacío: **el aviso de observación no se envía por correo** en esta medición.
- El umbral de subsanación (p95 ≤ 2000 ms) es **[SUPUESTO]** heredado de la 005.

**k6 de consulta (`perf/consulta.k6.js`, SC-012; 5 min, 30 VU).** p95 **346,77 ms** (aciertos 348,37; fallos 343,96); máximo
**502,58 ms**; `http_req_failed` **0 de 7232**; checks **12 248 de 12 248**; 7169 iteraciones; `esperado_401` 2153. Base de la
005: p95 381,99 ms. **Sin degradación** (el p95 es 35 ms menor). El script no se editó.

**k6 de derivación (`perf/derivacion.k6.js`, 5 min, 30 VU; resumen en `perf/resumen-derivacion-004.json`).** `sc008` p95
**319,09 ms** (base de la 005: 390,04 ms); bandeja p95 414,49 ms; derivación 125,26 ms; devolución 196,19 ms; recepción
199,46 ms; máximo global **1,53 s**; `http_req_failed` **0 de 25 731**; checks **26 897 de 26 897**; 6620 iteraciones;
`esperado_409` 115 y `esperado_403_voucher` 1166 (respuestas esperadas del propio escenario). Sin degradación.

**k6 de reportes (`perf/reportes.k6.js`, 2 min, 20 VU).** p95 **53,31 ms** (previo: 77,77 ms); máximo **319,14 ms**;
`http_req_failed` **0 de 2370**; checks **6244 de 6244**; 2350 iteraciones.

**k6 del informe (`perf/reportes-informe.k6.js`, 2 min, 1 VU).** p95 **60,67 ms** (previo: 59,49 ms); máximo **72,37 ms**; 0 de 7
fallos; checks 19 de 19; 6 iteraciones. **Solape confirmado por el responsable: la segunda corrida se lanzó con menos de 1 minuto de diferencia; las dos duran 2 minutos** (por tanto se solaparon durante la mayor parte de su duración); la hora exacta de inicio no se registró y el solape no se verifica en la salida de k6.

**k6 de subsanación (`perf/subsanacion.k6.js`, T092; 20 VU, una iteración cada uno; umbral p95 ≤ 2000 ms [SUPUESTO]).**
- Las **dos primeras corridas FALLARON**: 3 de 20 y 8 de 20 con `400 ORDEN_DE_CAMPOS_INVALIDO`.
- **Causa:** el script pasaba un objeto con `http.file` y k6 no garantiza el orden de los campos del multipart, así que a veces
  el archivo salía antes que `codigo` y `clave`. El backend aplicó **correctamente** la regla del ADR-025; **no es un defecto
  del producto**.
- **Corrección:** el script arma el multipart a mano en el orden `codigo`, `clave`, `declaraciones`, archivos
  (`perf/subsanacion.k6.js`, T092). **Ese cambio sigue sin confirmar en un commit** (en el estado de git de hoy el archivo figura
  como modificado).
- Tras la corrección, **tres corridas consecutivas**: 20 de 20, 144 de 144 checks, 0 % de fallos; p95 de subsanación
  **525,58 ms**, **454,39 ms** y **543,09 ms**.

**Lectura de conjunto.** Con las limitaciones de arriba: ningún p95 se acerca al umbral de 2000 ms, no hay fallos inesperados
y no se observa degradación de la 004 sobre la 005 ni de la 007 sobre lo anterior. No se demuestra nada sobre el costo de
consultar un expediente que tenga subsanaciones y documentos.

### 2.7 [MANUAL] Sesión manual del 2026-12-14 (stack de pruebas, base nueva)

Sesión del responsable sobre `docker-compose.pruebas.yml` (con Mailpit), base nueva, desde `main` en `4c0b728` (antes del PR #9).
Usuarios por rol: `nelson` (Administrador), `operador1` (Operador de Mesa de Partes), `area.a` (Secretaría Académica), `area.b`
(Administración) y `direccion1` (Dirección General). Se transcribe lo informado por el responsable.

**Recorrido verificado en `EXP-2026-000001`.**
- Registro por el portal con el cargo enviado por correo; revisión y derivación por el Operador a Secretaría Académica;
  confirmación de recepción por `area.a`.
- Observación con motivo: contador «33 de 2000» en el diálogo; estado «Vigente (sin subsanar)», «Observada por Secretaría
  Académica» y «Aviso al administrado: enviado».
- Correo recibido en Mailpit con asunto «Su trámite EXP-2026-000001 tiene una observación – IES Público Manuel Antonio Hierro
  Pozo», **sin el motivo ni la clave**.
- Consulta pública con «Su trámite tiene una observación» y el formulario de subsanación.
- Subsanación con AGREGA y con REEMPLAZA, aceptada («Su subsanación fue recibida»).
- Detalle del área con la observación «Subsanada», «Agrega» y «Reemplaza a …», con «Descargar» y «Descargar versión anterior».
- Una segunda subsanación con `version2.pdf`: «Descargar» abrió el PDF «VERSIÓN 2» y «Descargar versión anterior» abrió el PDF previo.
- Observaciones repetidas sobre el mismo expediente (incluidas las de los intentos de cronometraje).
- **D4:** `area.b` abriendo la derivación recibe «Su área no participa en esta derivación.».
- **C2:** tras la derivación, Mesa de Partes ve solo «Reimprimir cargo», sin botón «Observar».

**Cronometraje (T085).** Todo lo hizo el desarrollador, que conoce el sistema; **ninguno por un usuario externo**.

| Criterio | Umbral | Intentos medidos con cronómetro | Margen |
|---|---|---|---|
| SC-001 | menos de 1 minuto | 35 s, 42 s y 39 s | amplio |
| SC-003 | menos de 5 minutos | 4 min 40 s y 4 min 20 s | poco: 20 s y 40 s |

**Prueba con usuarios (SC-003): NO realizada.** La spec pide 5 participantes y que al menos 4 completen sin ayuda; se hicieron
**0 de 5**, por falta de personas disponibles. Queda como **prueba parcial y limitación declarada**, **[PENDIENTE]** de validar
con el docente. No se da por cumplida.

**Desviación menor (quickstart frente a pantalla).** La huella del documento **no se muestra** en el detalle de la subsanación.
FR-029 no la exige, la API sí la entrega y la descarga la verifica, pero el quickstart D2 la lista entre los datos del
documento. Se registra como diferencia entre el quickstart y la pantalla.

**Observación abierta.** Con una observación vigente siguen habilitados «Derivar», «Responder», «Archivar» y «Devolver» (visto el
2026-12-14 en la pantalla de `area.a`). Es coherente con el [PENDIENTE] 3 de la sección 6 (si debe impedirse responder o archivar
con una observación vigente; valor inicial: no se impide) y con lo ya dicho en 5.2.

**Mesa de Partes** sigue viendo solo el documento original: ya registrado en 5.1 (E1 y E2 no implementados; D5 y D6 de 3.5).

**Defecto hallado en la misma sesión:** el «· ·» en la lista de respuestas de la derivación, corregido en el PR #9; ver
`specs/005-respuesta-consulta-archivo/validacion.md`.

---

## 3. Escenarios del quickstart

Leyenda de la columna «Evidencia»: **U** unitaria o de componente verificada [CC]; **I** integración y **C** contrato,
incluidas desde la CI #105 en una corrida en verde (2.5); antes, solo en corridas [MANUAL] sin resultado por prueba (2.3);
**E** E2E; **—** sin evidencia. Las columnas «Estado» ya recogen la CI #105 (2.5).

### 3.1 Fase A

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| A1 | La 013 se aplica y se revierte | I `migraciones-observaciones` (T002) en la corrida de la fase A | Pasó en la CI #105 [CI] (T002 y T012 cerradas); antes, verde en la fase A [MANUAL] |
| A2 | Observar con atención vigente | U `registrar-observacion.use-case`; I `observar` (T032) | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A3 | Motivo inválido | U `observacion`; I `observar` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A4 | Mesa de Partes y áreas sin atención | U `politica-observacion`; I `observar` y `observar-derivacion-otra-area` | Pasó en la CI #105 [CI], incluida `observar-derivacion-otra-area` |
| A5 | Archivado | U; I `observar` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A6 | Segunda con una vigente / simultáneas | I `observar`, `concurrencia-observar` (T034) | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A7 | Aviso con correo, sin motivo ni clave | U `plantilla-aviso-observacion`; I `aviso-observacion` (T033) | Pasó en la CI #105 [CI]; la demostración con Mailpit la hace el E2E (T037 cerrada) |
| A8 | Sin correo | U; I `aviso-observacion` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A9 | Fallo del envío | I `aviso-observacion` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A10 | Reenvío del aviso | — | **[NO IMPLEMENTADO]** (E4, opcional) |
| A11 | Todo o nada | U; I `aviso-observacion` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A12 | Derivaciones intactas | I `observar` (SC-008) | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |
| A13 | Repetición con la misma clave | U; I `observar` | Pasó en la CI #105 [CI]; antes, verde en la fase A [MANUAL] |

### 3.2 Fase B

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| B1, B2 | Consulta con y sin observación | U `seguimiento-con-observacion`; I `consulta-observacion` (T044); C `consulta-observacion` (T054) | U verde; I y C pasaron en la CI #105 [CI] |
| B3 | Subsanación válida | U `subsanar-expediente`; I `subsanar` (T045) | U verde; I pasó en la CI #105 [CI] |
| B4 | Orden de campos | U `subida-multiple` y `subsanar.use-case`; I `subsanar-credenciales` (T046); C `subsanacion` (T053) | U verde; I y C pasaron en la CI #105 [CI] |
| B5, B6 | Credenciales indistinguibles y bloqueo | U; I `subsanar-credenciales`; C | U verde; I y C pasaron en la CI #105 [CI] |
| B7 | Archivo inválido, 31 MB, 11 archivos | U; I `subsanar`; C; límite de Caddy | U verde; Caddy verificado [MANUAL] (2.3); I y C pasaron en la CI #105 [CI]. Ver desviación 4.2 |
| B8 | Reemplazo inválido | U `documento-version`; I `subsanar` | U verde; I pasó en la CI #105 [CI]. Ver desviación 4.3 |
| B9, B10 | Sin observación, archivado, entrada inválida | U; I `subsanar` | U verde; I pasó en la CI #105 [CI] |
| B11 | Reemplazos simultáneos | I `concurrencia-reemplazo` (T047) | Pasó en la CI #105 [CI] |
| B12, B13 | Repetición y todo o nada | U; I `subsanar` | U verde; I pasó en la CI #105 [CI] |
| B14 | Integridad (`verificar-documentos`) | I `verificar-documentos-subsanacion` (T048); script `npm run verificar-documentos` | I pasó en la CI #105 [CI] (`verificar-documentos-subsanacion`); **el script `npm run verificar-documentos` no se ejecutó con el stack** (4.4) y lo cubre esa suite |
| B15 | Una sola reserva de contadores | I `subsanar-credenciales` | Pasó en la CI #105 [CI] |

### 3.3 Fase C

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| C1 | Diálogo «Observar» | U `dialogo-observar` (11 pruebas) [CC] | Componentes verdes; el diálogo se usa en el E2E que pasó en la CI #105 [CI]; el cronometraje de SC-001 se midió a mano el 2026-12-14: 35 s, 42 s y 39 s (2.7; hecho por el desarrollador, no por un usuario externo) |
| C2 | Mesa de Partes no ve «Observar» | `bandeja.test.tsx` sin editar y en verde [CC] | Verde en componentes; el E2E con el Operador **pasó en la CI #105** [CI] (ver desviación 11 sobre la bandeja por defecto) |
| C3 | Aviso destacado y formulario | U `seguimiento-observacion` (6 pruebas) [CC] | Verde en componentes; E2E en verde en la CI #105 [CI] (aviso destacado, clave fuera de la URL y del almacenamiento) |
| C4 | Declaración y envío | U `formulario-subsanacion` (14) y `cliente-formulario` (5) [CC] | Verde en componentes; E2E en verde en la CI #105 [CI] (un AGREGA y un REEMPLAZA en un envío) |
| C5 | Errores | U `formulario-subsanacion` [CC] | Verde en componentes. Ver desviación 4.7 |
| C6 | La clave no se guarda | U `seguimiento-observacion` [CC] | Verde en componentes; E2E en verde en la CI #105 [CI] |
| C7 | E2E completo | E `e2e/observacion-subsanacion.spec.ts` (T082, T093) | **PASADO en la CI #105** [CI] (3.4) |

### 3.4 E2E (T084, T085, T095)

**PASADO en la CI #105** (commit `3dddf85`, 2026-12-13): el E2E completo dio **66 pruebas pasadas en 2,4 min**, entre ellas
`observacion-subsanacion.spec.ts` (T082, ampliado en T093) y las 3 de `alerta-integridad.spec.ts`. Recorre, sobre el sistema
real, C1 a C7, D2 y D3: observar, aviso en Mailpit sin motivo ni clave, consulta pública, subsanación con un AGREGA y un
REEMPLAZA, Mesa de Partes sin «Observar», detalle subsanado y descarga de la versión anterior, sin errores de consola.

Historia previa: el comentario de la prueba de regresión de `eab5c2a` (`frontend/tests/dialogo-observar.test.tsx`) dice que fue
«regresión del E2E de la 004»: el E2E se corrió al menos una vez y mostró que «Observar» no aparecía tras confirmar la
recepción, defecto que ese commit corrige. Los commits siguientes (`8e90474`, `c72e213`, `59bae6b`, `3dddf85`) ajustaron la
propia prueba hasta dejarla estable (ver desviación 10 y 11).

Queda abierta **T085** (cronometraje de SC-001 y SC-003 y recorrido manual): el E2E no la sustituye. La parte de k6 de **T095**
se midió el 2026-12-13 por la noche (2.6).

### 3.5 Fase D (núcleo mínimo)

| # | Escenario | Evidencia | Estado |
|---|---|---|---|
| D1 | Marca «observado» en las bandejas | — | **[NO IMPLEMENTADO]** (E3) |
| D2 | Detalle con la subsanación | U `detalle-subsanacion` (9 pruebas) [CC]; I `descarga-version` (T049) | Componentes verdes; I pasó en la CI #105 [CI]; E2E (D2) en verde |
| D3 | Descarga de la versión anterior | U `descargar-documento-subsanacion.use-case` [CC]; I `descarga-version` | U verde; I pasó en la CI #105 [CI]; E2E (D3) también en verde; T096 cerrada |
| D4 | Sin acceso | U; I `descarga-version` | U verde; I pasó en la CI #105 [CI] (`descarga-version`: 403 sin derivación vigente y 403 para Mesa de Partes; 503 `AUDITORIA_NO_DISPONIBLE` con el historial caído); T096 cerrada |
| D5 | Historial de observaciones en pantalla | — | **[NO IMPLEMENTADO]** (E2); la API sí lo devuelve |
| D6 | Mesa de Partes de solo lectura («Observado») | — | **[NO IMPLEMENTADO]** (E1); `MarcaObservado` existe pero no se muestra en ninguna pantalla |
| D7 | SC-012 con `perf/consulta.k6.js` | [MANUAL] 2026-12-13, noche (2.6): `consulta.k6.js` (5 min, 30 VU) p95 **346,77 ms** (base de la 005: 381,99 ms), máximo 502,58 ms, 0 de 7232 fallos, 12 248 de 12 248 checks; `subsanacion.k6.js` (20 VU) p95 525,58 / 454,39 / 543,09 ms en 3 corridas de 20 de 20 | **Medido, sin degradación**, con limitación: solo 200 observaciones, 0 subsanaciones y 0 documentos; los 30 expedientes de consulta no tienen observaciones, así que no mide el armado de la respuesta de un expediente observado |

### 3.6 Reportes (R1 a R5)

| # | Comprobación | Estado |
|---|---|---|
| R1 | Archivos de 007 intactos | **Verificada hoy** [CC], diff vacío (2.2) |
| R2 | Filtro `OBSERVADO` (`filtros-esquema`) | Dentro de las unitarias en verde [CC] |
| R3, R4 | Equivalencia con observados y `?estado=OBSERVADO` → 400 (T050, T052) | Integración y contrato pasaron en la CI #105 [CI]; T069 cerrada |
| R5 | `reportes-no-menciona-observaciones` (T051) | Verde [CC] |

---

## 4. Desviaciones

Cosas en que lo construido difiere de lo escrito en el plan, el modelo o los contratos, o que se hizo distinto a lo
prometido en las tareas.

1. **Columna `declaracion`.** En `observaciones.documento_subsanacion` la columna se llama `declaracion`; en la API y en el
   dominio el campo se llama `accion`. El nombre de la columna evita chocar con la guarda de la 007 sobre
   `historial.evento.accion` (ya anotado en `data-model.md`).
2. **413 por más de 10 archivos.** Pasar de `SUBSANACION_MAX_ARCHIVOS` (10) se rechaza con **413** (`ENVIO_MUY_GRANDE`), en
   el middleware de subida; el quickstart (B7) admitía «422 o 413». El caso de uso lo rechaza además con 400 como segunda
   barrera.
3. **Reemplazo repetido: 400.** Reemplazar dos veces la **misma versión dentro de un mismo envío**, o repetir un archivo en el
   envío (`ARCHIVO_REPETIDO`), responde **400**, no `409 REEMPLAZO_NO_VIGENTE`. El 409 queda para reemplazar una versión
   inexistente, de otro expediente o ya reemplazada.
4. **`verificar-documentos` solo con el stack.** `npm run verificar-documentos` necesita la base y el volumen reales; no se
   puede correr sin Docker. Su cobertura sin stack es la prueba de integración T048 (`verificar-documentos-subsanacion.test.ts`), que **pasó en la CI #105**; el script mismo sigue sin ejecutarse con el stack.
5. **Margen de adjuntos de 514 240 bytes con 11MB.** Con `ADJUNTO_MAXIMO_CUERPO=11MB` (decimal, 11 000 000 bytes) el margen
   sobre los 10 MiB (10 485 760 bytes) de la aplicación es de **514 240 bytes**. Es **deuda sin corregir** (anotada en T070).
   Para la subsanación se usa `MiB` (32 MiB = 33 554 432 bytes); ver la nota del `Caddyfile`.
6. **La preparación de observar traga errores sin avisar.** En `DetalleDerivacion.tsx`, si `GET …/preparacion` falla, el
   botón «Observar» simplemente no aparece y no se muestra ningún aviso. Se decidió así para no ocultar el resto de la
   pantalla, pero el usuario no sabe por qué falta el botón.
7. **Errores de contenido por envío y no por archivo.** Un archivo de contenido inválido hace que se rechace **todo el envío**
   con un solo `422 ARCHIVO_RECHAZADO`; la prueba T072 y el quickstart (C5) hablaban de «errores por archivo». El formulario
   conserva los archivos elegidos, pero el mensaje es uno por envío.
8. **Ausencia de prueba en rojo previa en algunas pruebas.** T086 declara que sus 9 pruebas se escribieron junto a la
   implementación y que la primera corrida en rojo **no se observó**. Para las demás pruebas unitarias y de componentes no hay
   registro de la corrida en rojo, y T036 pedía anotarla para integración y contrato y **no se anotó**. La regla «deben
   fallar primero» queda **no comprobada** en general.
9. **Otras diferencias que se anotan** (no estaban en la lista del responsable):
   - `SUBSANACION_MAX_ARCHIVOS` está validada en `config.ts` pero **`docker-compose.yml` no la pasa** al backend: se usa el
     valor inicial (10) salvo que se agregue.
   - **Dependencia del E2E con `limites-proxy.spec.ts`.** `observacion-subsanacion.spec.ts` vacía `consulta.contador_intento`
     (con `psql`) antes de consultar como administrado, porque `limites-proxy.spec.ts` (que corre justo antes, por orden
     alfabético) agota el límite por origen durante 60 minutos y comparte el origen. Cualquier otro E2E que consulte la
     consulta pública **después** de `limites-proxy` tendría el mismo choque. La propuesta A (restablecer los contadores al
     terminar `limites-proxy`) **no se aplicó** para no editar pruebas de la 005. Se mantiene así tras la CI #105: la prueba
     E2E restablece ella misma los contadores de consulta por el bloqueo de origen de `limites-proxy` (ver 10).
   - El aviso usa `RESPUESTA_AVISO_URL` (la misma dirección que el de respuestas); no hay variable propia.
   - Las marcas de `tasks.md` de la fase A (`T002`, `T011`, `T012`, `T020` a `T022`, `T024`, `T026` a `T028`, `T031` a `T034`)
     estaban en `[ ]` con la nota «escrita, sin correr». Con la CI #105 se cerraron citando la prueba concreta que ejerce cada
     una; `T027` y `T028` (módulo y composición) no tienen prueba propia y se cerraron por ser ejercitadas por `observar.test.ts`
     y el E2E. El responsable las revisa en T144.
10. **El E2E restablece los contadores de consulta.** `observacion-subsanacion.spec.ts` ejecuta
    `DELETE FROM consulta.contador_intento` antes de consultar como administrado, por el bloqueo de origen que deja
    `limites-proxy.spec.ts` (60 minutos, mismo origen). No debilita lo que comprueba `limites-proxy`, pero la prueba depende del
    orden alfabético de los archivos (ya anotado arriba).
11. **La bandeja de Mesa de Partes por defecto solo lista trámites pendientes de revisión.** El trámite del E2E ya fue derivado
    (y por tanto revisado), así que **no figura** en la bandeja por defecto. Por eso la prueba no depende de que el trámite
    aparezca en ella: espera a que cargue la tabla «Ingresos» (existe con o sin filas) y comprueba la ausencia de «Observar» allí
    y en el detalle `/recepcion/expedientes/{id}`.
12. **El k6 de subsanación enviaba el multipart en orden no garantizado.** Las dos primeras corridas fallaron (3 de 20 y 8 de 20
    con `400 ORDEN_DE_CAMPOS_INVALIDO`) porque k6 no garantiza el orden de los campos cuando se pasa un objeto con `http.file`.
    El backend cumplió la regla del ADR-025; el defecto estaba en el script, que ahora arma el multipart a mano (ver 2.6).
13. **Las precargas de rendimiento se corrieron en orden distinto al documentado** (3a, 3b, 3d, 3c) y **3d no es coherente con
    3b**: deuda anotada en 2.6. Efecto: sin subsanadas y SC-012 acotado a la tabla `observacion`.

---

## 5. Lo recortado, lo pendiente de ejecución y lo que no entra

### 5.1 Fases recortables: NO implementadas en esta entrega

| Fase | Qué es | Razón | Efecto |
|---|---|---|---|
| **E1** | Marca de solo lectura «Observado» en Mesa de Partes | Recorte previsto por el plazo (corte lunes 2026-12-14, 14:00); no es núcleo | El Operador no ve la condición; nada más se afecta (D6) |
| **E2** | Historial de observaciones anteriores **en pantalla** | Ídem | La API sigue devolviéndolo en `GET …/observaciones` (D5) |
| **E3** | Marca «observado» en las bandejas del área y en Enviados | Ídem | Las bandejas no distinguen un expediente observado (D1) |
| **E4** | Reenvío manual del aviso | Ídem; opcional desde el plan | El aviso se reintenta solo y el área ve su estado; un aviso `FALLIDO` no se puede reenviar a mano (A10) |

Quedan sin construir las tareas T097 a T126. `crearCondicionObservado` y `MarcaObservado` existen, pero **ningún módulo ni
pantalla los usa** (ADR-028).

**FR-029 de la 003 queda «Parcial»**: pasar a «Cumplido» exigía E3 (marca en las bandejas) y E3 no se hizo. La 004 sí cumple la
mitad que le toca (una observación no modifica derivaciones: A12), pero la presentación del expediente observado en las
bandejas sigue sin definirse.

### 5.2 Fuera de alcance (decidido, no recortado)

Pasos nuevos del recorrido público («observación registrada», «subsanación recibida») — [DECISIÓN] FR-015; responder o
archivar con una observación vigente no se impide; sin aviso al área cuando se subsana; sin descarga de documentos por el
administrado; sin plazos de subsanación; subsanación por el Operador; firma digital; reportes nuevos.

### 5.3 Pendiente de ejecución

Cerrado con la CI #105 (ya no pendiente): **T069**, **T037**, **T070**, **T082**, **T084**, **T093**, **T096** y las tareas de la fase A
de 2.5 (en `tasks.md`, con la prueba citada). Sigue pendiente:

| Qué | Por qué sigue abierto |
|---|---|
| **T095** — k6 de la 004 | **Cerrada** el 2026-12-13 (noche): E2E en la CI #105 y k6 medidos (2.6). Fila D7 de 3.5: consulta p95 346,77 ms, subsanación p95 454 a 543 ms. Limitación de SC-012: solo 200 observaciones, 0 subsanaciones y 0 documentos |
| **T085** — punto de verificación C | **Parcial** (2.7). Hecho el 2026-12-14: recorrido manual de C1 a C4 y de C2, D2 a D4, y cronometraje de SC-001 (35, 42 y 39 s) y SC-003 (4 min 40 s y 4 min 20 s), todo por el desarrollador. Sin registro manual: los errores de C5 (401, 429, 422, 409) y la comprobación manual de C6 (la clave no se guarda), que cubre el E2E de la CI #105. Sigue sin `[X]`, y la prueba con 5 usuarios de SC-003 no se hizo (0 de 5) |
| **T091** | `precargar-observaciones.sql` se usó como 3d (200 observaciones), pero **sigue abierta**: la deuda de coherencia con 3b (2.6) queda a decisión del responsable |
| **T092** | **Cerrada**: `subsanacion.k6.js` corregido (multipart a mano) y corrido tres veces en verde; `consulta.k6.js` sin editar. La corrección está sin confirmar en un commit |
| **T055 a T057, T059, T060, T062 a T066** (fase B) | Dependían de T069, que quedó cerrada; **no se cerraron**: no se comprobó prueba por prueba cuál las ejerce. Las revisa el responsable en T144 |
| **T143** — suite completa y CI en verde | **Cerrada**: CI #105 en verde (E2E 66, integración 81 suites y 695, contrato 20 suites y 146, unitarias del backend 96 suites y 1360) más los k6 de 2.6. Reservas: las unitarias del frontend son corrida local; la CI #105 es del commit `3dddf85` y no incluye la corrección de `perf/subsanacion.k6.js` |
| **T141** — este documento | Actualizado con la CI #105, los k6 (2.6) y la sesión manual del 2026-12-14 (2.7); **sigue incompleto por T085** (parcial) |
| **T144** — revisar este documento y marcar `[X]` | [MANUAL]: lo hace el responsable |
| Prueba de SC-003 con 5 usuarios (al menos 4 sin ayuda) | **No realizada: 0 de 5**, por falta de personas disponibles. Prueba parcial y limitación declarada; **[PENDIENTE]** de validar con el docente (2.7) |
| Primera corrida en rojo y plan `EXPLAIN` de la bandeja | No hechos (el cronometraje de SC-001 y SC-003 sí se hizo a mano; ver 2.7). El `EXPLAIN` no aplica: la bandeja no cambió (E3 no se hizo) |

---

## 6. [PENDIENTE] para el docente

Los siete de la spec, tal como están en `spec.md` (sección «Pendientes para el docente»), con su valor inicial:

1. **Aviso sin motivo**: ¿basta que el correo avise y remita a la consulta, sin motivo ni clave? Valor inicial: sin motivo y sin clave.
2. **Administrado sin correo**: ¿cómo se entera? Valor inicial: solo al consultar su expediente.
3. **Respuesta o archivo con observación vigente**: ¿debe impedirse? Valor inicial: no se impide.
4. **Plazos**: ¿hay plazo para subsanar y qué pasa al vencer? Valor inicial: ninguno.
5. **Observación vigente y archivo**: ¿se puede subsanar un expediente archivado? Valor inicial: no.
6. **Competencia (D-03)**: ¿qué áreas observan según el tipo de trámite? Valor inicial: cualquier área con atención vigente.
7. **Visibilidad de documentos**: ¿el administrado ve los nombres de sus documentos para declarar el reemplazo? Valor inicial: sí, solo la lista.

Además:

- **Texto del aviso por correo.** La plantilla `AVISO_OBSERVACION` (asunto «Su trámite {código} tiene una observación – {institución}»;
  cuerpo: «Su expediente {código} tiene una observación» y dónde consultarla con el código y la clave) es una redacción **del
  proyecto**, no del instituto. Está relacionada con el pendiente 1, pero es una decisión aparte: el texto exacto y el
  remitente deben validarse con el instituto.
- **Competencia por tipo de trámite (D-03).** Es el pendiente 6 de la spec y se repite aquí porque afecta `PoliticaObservacion`, que
  hoy copia `PoliticaRespuesta`; no es un octavo punto.
- Siguen abiertas, de otras funcionalidades: la cuenta SMTP real del instituto (ADR-013).

---

## 7. Cierre de T142

Ejecutado por Claude Code el 2026-12-13: en `backend/`, `typecheck`, `lint`, `depcruise` y `test:unit` (96 suites, 1360 pruebas) en
verde; en `frontend/`, `typecheck`, `lint` y `npm test` (27 suites, 256 pruebas) en verde. `prettier --check`: ver 2.4
(`README.md` y `openapi.yaml` con incumplimiento previo; `specs/` y `docs/` ignorados).
