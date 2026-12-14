# Validación: Reportes mínimos de expedientes (007)

Registro de lo que **se ejecutó de verdad** y de lo que **no**. Nada se declara verificado sin haberse
ejecutado. Fechas en hora de Lima.

## Línea base

**T001 — sin Docker, rama `007-reportes-minimos`, antes de tocar código** (2026-12-12).

| Comando                           | Resultado                                                         |
| --------------------------------- | ----------------------------------------------------------------- |
| `cd backend && npm run typecheck` | Sin errores                                                       |
| `cd backend && npm run lint`      | Sin errores ni advertencias                                       |
| `cd backend && npm run depcruise` | «no dependency violations found» (339 módulos, 1353 dependencias) |
| `cd backend && npm run test:unit` | 65 suites, **846 pruebas, todas en verde**                        |
| `cd frontend && npm test`         | 17 suites, **183 pruebas, todas en verde**                        |

**Qué falla antes de tocar nada:** nada.

**T002 [MANUAL] — con Docker:** cerrada **sin repetir la corrida**, por [DECISIÓN] del usuario. La línea base con
Docker se toma de la última verificación de la 005: integración **491/491 en 60 suites**, contrato **101/101 en
14 suites**, y CI **#71 en verde sobre `main`**. Por tanto, pruebas que ya fallan por causas ajenas a la 007: ninguna.
(Esta cifra no la ejecutó Claude en esta sesión: es la que el responsable aporta de la 005.)

## Fase 1

### T021 — Verificación sin Docker (2026-12-12)

| Comando                                            | Resultado                                                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx prettier --write` sobre lo tocado             | Aplicado a `src/modules/reportes`, `tests/unit/reportes`, `tests/integration/reportes`, `tests/unit/shared/arquitectura-007.test.ts` y `.dependency-cruiser.cjs` |
| `cd backend && npm run lint`                       | Sin errores (tras corregir una aserción innecesaria en `reporte.test.ts`)                                                                                        |
| `npx prettier --check` (mismas rutas)              | «All matched files use Prettier code style!»                                                                                                                     |
| `cd backend && npm run typecheck`                  | Sin errores (incluye los 4 archivos de integración nuevos y `soporte.ts`)                                                                                        |
| `cd backend && npm run depcruise`                  | «no dependency violations found» (348 módulos, 1377 dependencias; la línea base era 339 y 1353)                                                                  |
| `cd backend && npm run test:unit` (suite completa) | 71 suites, **1045 pruebas, todas en verde** (línea base: 65 y 846; diferencia: 6 suites y 199 pruebas nuevas)                                                    |

Pruebas nuevas, todas en verde: T003 `arquitectura-007` 17 · T006 `periodo` 69 · T008 `estado-reporte` 21
(matriz de las 8 combinaciones contra `calcularEstado`) · T010 `reporte` 11 · T013 `sql-tablas-permitidas` 65 ·
T019 `consultar-reporte` 16 = 199.

**No se ejecutó** (requiere Docker; escritas y con typecheck en verde): T014 `lectura-de-conteos`, T015
`huso-lima`, T016 `permisos-solo-lectura` y T017 `equivalencia-con-seguimiento`.

**«Debe fallar primero»**: comprobado solo en T003 (13 de 17 pruebas en rojo antes de T004; pasaron las 17 después).
En T006, T008, T010, T013 y T019 la prueba y su implementación se escribieron en el mismo paso, **sin una corrida
en rojo registrada**. En T014 a T017 no se comprobó (necesitan Docker).

**T017 no puede pasar todavía**: llama a `GET /api/v1/reportes/expedientes`, que se crea en la Fase 2 (T031 y T032).
Hoy responde 404. Las otras tres (T014 a T016) no dependen de esa ruta.

### T022 — Verificación con Docker [MANUAL] (2026-12-12)

Ejecutada por el responsable: integración de **T014, T015 y T016**: **3 suites, 26 pruebas, todas en verde, 13,6 s**.
(Dato aportado por el responsable; Claude no ejecutó Docker.)

**T017 queda diferida al cierre de la Fase 2** por [DECISIÓN] del usuario: necesita `GET /reportes/expedientes`,
que se crea en T031 y T032. **Sigue siendo obligatoria** (aprobación A) y permanece abierta en `tasks.md`. Si falla
al correrla, se detiene todo: el reporte y la consulta del ciudadano se contradicen. Comando, una vez hecha la Fase 2:
`cd backend && npm run test:integration -- reportes/equivalencia-con-seguimiento`.

## Fase 2 — Alcance por rol en el servidor

### T034 — Verificación sin Docker (2026-12-12)

**Corrida en rojo (antes de implementar T028 a T033)**, con las pruebas de T023, T024, T019 ajustada (T030) y la
de rutas con piezas falsas:
`npm run test:unit -- reportes/alcance reportes/filtros reportes/consultar-reporte reportes/reportes.routes` →
**4 suites falladas de 4; 25 pruebas falladas, 17 en verde, 42 en total.** Detalle: `alcance.test.ts` y
`filtros-esquema.test.ts` no cargan (los módulos no existen: 0 pruebas ejecutadas); `consultar-reporte.test.ts`,
3 falladas (eco del alcance con el nombre del área y los dos casos de 404/área de sesión; las otras 17 eran las
anteriores); `reportes.routes.test.ts`, 22 falladas (la ruta no existía). `tsc` también marcaba los errores.

**Corrida en verde (después):**

| Comando                                                                                                                                                                  | Resultado                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx prettier --write` sobre lo tocado                                                                                                                                   | Aplicado (`src/modules/reportes`, `src/aplicacion.ts`, `src/shared/errores.ts`, `src/shared/http/errores.middleware.ts`, `tests/unit/reportes`, `tests/integration/reportes`, `tests/contract/reportes.contract.test.ts`) |
| `cd backend && npm run lint`                                                                                                                                             | Sin errores (tras quitar un import sin uso y dos aserciones innecesarias)                                                                                                                                                 |
| `npx prettier --check src/modules/reportes src/aplicacion.ts src/shared openapi tests/unit/reportes tests/integration/reportes tests/contract/reportes.contract.test.ts` | «All matched files use Prettier code style!»                                                                                                                                                                              |
| `cd backend && npm run typecheck`                                                                                                                                        | Sin errores (incluye integración y contrato)                                                                                                                                                                              |
| `cd backend && npm run depcruise`                                                                                                                                        | «no dependency violations found» (353 módulos, 1401 dependencias)                                                                                                                                                         |
| `cd backend && npm run test:unit` (suite completa)                                                                                                                       | 74 suites, **1146 pruebas, todas en verde** (Fase 1: 71 y 1045; sin regresión)                                                                                                                                            |

Pruebas unitarias nuevas o ajustadas de la fase, en verde: T023 `alcance` 21 · T024 `filtros-esquema` 54 · T019/T030
`consultar-reporte` 20 (eran 16) · `reportes.routes` 22 (la ruta real con pool falso: 400 `FILTRO_NO_PERMITIDO` sin leer la
base, el área sale de la sesión, 404, 401, 403, forma del contrato). `reportes` + `arquitectura-007`: 9 suites, 300 pruebas.

**Con Docker, ver «T035» más abajo:** T025, T026, T027 y T017 se ejecutaron después y pasaron.

**«Debe fallar primero»**: T025, T026 y T027 **no tuvieron corrida en rojo con Docker**; solo la hubo unitaria (la de arriba,
que cubre T023, T024, T030 y la ruta con piezas falsas). T017 tampoco tuvo una corrida en rojo con Docker.

### T035 — Verificación con Docker [MANUAL] (2026-12-12, stack apagado)

Medida por el responsable (Claude no ejecutó Docker):

| Qué                       | Resultado                                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Integración de `reportes` | **6 suites y 64 pruebas, todas en verde, 35,3 s**: `equivalencia-con-seguimiento` (T017), `alcance-por-rol` (T025), `administrador` (T026), `lectura-de-conteos` (T014), `permisos-solo-lectura` (T016) y `huso-lima` (T015) |
| Contrato                  | **15 suites y 121 pruebas, todas en verde, 99,5 s**: las 14 suites y 101 pruebas de la base más `reportes.contract.test.ts` (T027) con 20 pruebas nuevas                                                                     |

Con esto quedan cerradas **T017** (obligatoria, diferida de la Fase 1: el estado de `POST /publico/seguimiento` coincide con el
que cuenta el reporte), **T025**, **T026**, **T027** y **T035**. El punto de control de la Fase 1 («la matriz y la equivalencia con
el seguimiento pasan») queda cumplido. La comprobación a mano con `curl` que menciona T035 no se hizo: sus dos afirmaciones (400
al Usuario de área con `areaId` ajeno; sin campos de expediente para el Administrador) las cubren T025 y T026.

### T036 — Regresión de 001 a 005 [MANUAL] (2026-12-13)

**Cerrada con el CI como fuente.** El CI **#79** sobre el commit **86af072** de la rama `007-reportes-minimos` terminó **en
verde** (dato del responsable; Claude no lo ejecutó ni lo vio). **No hay cifras de suites ni de pruebas**: el responsable no
pegó el resumen del CI, así que no se anotan. Si hace falta el detalle, está en esa ejecución del CI.

Con esto la regresión de 001 a 005 tras tocar `aplicacion.ts` queda cubierta por el CI, y la **Fase 2 queda cerrada**.

## Fase 3 — Reporte en pantalla, rendimiento e índice

### T050 — Verificación sin Docker (2026-12-13)

**Rojo primero (antes de implementar).** Con `tests/reportes-api.test.ts` (T037) y `tests/reportes.test.tsx` (T038) escritos y
sin `src/api/reportes.ts` ni `src/paginas/reportes/Reporte.tsx`: `cd frontend && npm test` → **2 suites fallan** («Cannot find
module '../src/api/reportes'»), **17 suites y 183 pruebas pasan**. Las pruebas de las dos suites nuevas no llegaron a ejecutarse:
fallaron al cargar. (Las pruebas se ubican en `frontend/tests/`, que es donde Jest las busca; `tasks.md` las nombra como
`F/api/reportes.test.ts` y `F/paginas/reportes/Reporte.test.tsx`.)

**Verde.** Tras implementar T039 a T041: `cd frontend && npm test` → **19 suites y 199 pruebas, todas en verde** (+2 suites y
+16 pruebas: 7 del cliente y 9 de la pantalla).

| Comprobación | Resultado |
|---|---|
| `frontend`: `typecheck`, `lint` | sin errores |
| `frontend`: `npm test` | 19 suites, 199 pruebas, en verde |
| `backend`: `typecheck`, `lint`, `depcruise` | sin errores; 353 módulos, sin violaciones |
| `backend`: `test:unit` | 74 suites, 1146 pruebas, en verde (sin regresión) |
| `prettier --check` de lo tocado (incluye `e2e/reportes.spec.ts`, `perf/reportes.k6.js` y la prueba T044) | todo con el estilo |

**Sin ejecutar** (requieren Docker, Playwright o k6; las ejecuta el responsable): T042 (`e2e/reportes.spec.ts`), T044
(`reportes-plan-consulta.test.ts`), T045 (`perf/reportes.k6.js`), la precarga T043 (`perf/precargar-reportes.sql`, **no fue
ejecutada**) y T051. T037 a T045 y T050 están en `[X]` por estar escritas y verificadas hasta donde se puede sin Docker; **«debe
fallar primero» no se comprobó para T042, T044 y T045** (no hay Docker aquí).

Lo que se ve en pantalla (`/reportes`, los cuatro roles, enlace «Reportes» en la cabecera): aviso de estado actual siempre, total
y los cuatro estados siempre (el elegido se destaca con `aria-current`, decisión F), «Pendientes», ceros sin error, selector de
área solo para el Operador, año validado de 2000 a 2100, y un lugar `acciones` para el botón de la Fase 4. **No hay botón de PDF.**

### T044 — Plan de la consulta de conteos [MANUAL] (con Docker, stack apagado)

Medido por el responsable: `cd backend && npm run test:integration -- reportes-plan-consulta` → **1 suite y 6 pruebas, todas en
verde, 6,5 s**, con **20 000 expedientes** sembrados por la propia prueba. Tiempo de ejecución (ms) y si el plan usó un índice
sobre `recibido_en`:

| Alcance | Periodo | Tiempo (ms) | Índice sobre `recibido_en` |
|---|---|---|---|
| Global | un día | 0,4 | sí |
| Global | un mes | 2,0 | no |
| Global | un año | 203,4 | no |
| Un área | un día | 0,1 | sí |
| Un área | un mes | 0,1 | sí |
| Un área | un año | 0,1 | sí |

**Observación (extrapolación NO medida).** El año global tarda 203,4 ms con 20 000 filas. Si el tiempo creciera linealmente, con
180 000 expedientes (el volumen máximo de ADR-020) rondaría 1,8 s, cerca del umbral de 2 s. Un índice sobre `recibido_en` no
ayudaría en ese caso, porque el planificador recorre casi toda la tabla. El volumen real que alcanzará el instituto es
**[PENDIENTE]**. Esto es una cuenta, no una medición: la medición con volumen es la de T046.

Las filas «un área» se midieron con un área sin derivaciones (la prueba usa un uuid al azar), así que miden el recorrido por fecha
y no un área con volumen: no son evidencia del costo de un área real.

T047 se cerró después con la medición de T046 (ver «Decisión del índice»).

### Rendimiento [MANUAL] (T043, T045, T046; medido por el responsable, 2026-12-13)

**Precarga (`perf/precargar-reportes.sql`, T043).** Ejecutada: **12 000 expedientes** `PERF-2001-*` con `recibido_en` repartido desde
**2024-12-01 hasta hoy**. La base quedó con **18 000 expedientes** en total (6000 de `precargar-derivacion.sql` más 12 000). El
script tuvo **dos defectos, ya corregidos**: el resumen final (referenciaba una columna que no existe) y el reparto de las derivaciones
(todas iban a Dirección); se verificó además el efecto idempotente (repetirlo no duplica).

**k6 (`perf/reportes.k6.js`, T045 y T046).** 20 usuarios, 2 minutos, **2394 peticiones y 2374 iteraciones**. Umbrales todos en ✓:

| Medida | Resultado | Umbral |
|---|---|---|
| `checks` | **100 %** (4768 de 4768) | 100 % |
| p95 del reporte | **28,75 ms** | ≤ 2000 ms |
| Máximo del reporte | **349,81 ms** | < 5000 ms |
| `http_req_failed` | **0,00 %** (0 de 2394) | 0 |

El k6 tuvo **un defecto, ya corregido**: `URLSearchParams` no existe en k6 (la consulta se arma ahora a mano).

**Límites de esta medición (no esconder):**
- El volumen medido es de **18 000 expedientes, no de 180 000** (el máximo de ADR-020). La extrapolación del año global
  (≈ 1,8 s con 180 000, ver T044) **sigue sin medir**.
- El check «conteos coherentes» solo comprueba que `total` sea la suma de los cuatro estados y que `pendientes` sea
  Recibido + En trámite. **No comprueba `total > 0`**: una respuesta con todo en cero lo pasaría.
- **Alcance por área.** Por lectura, `perf/reportes.k6.js` **no comprueba que los usuarios de área reciban conteos distintos de
  cero**: pide el reporte con su sesión y valida solo el 200 y la coherencia. Es una **limitación de lo que prueba la medición**
  del alcance por área (el p95 de los usuarios de área podría ser de consultas que devuelven ceros). El script no se cambió. La
  precarga sí reparte derivaciones entre atención y Dirección, pero esta corrida no demuestra que el k6 las haya contado.

### Decisión del índice [DECISIÓN aprobada por el responsable] (T047, 2026-12-13)

**Opción (a): sin índice.** Los umbrales se cumplen sin índice (p95 28,75 ms frente a 2000 ms). Por tanto:
- **T048 y T049 se omiten**: no se escribe `013_reportes-indices.sql` ni su prueba, y no se renumera nada de la 005.
- **No se escribe ninguna migración.** La Fase 5 de la 005 **conserva la 013** (`013_conformidad.sql`).
- La regla G07 queda cumplida: T047 está cerrada, así que la Fase 5 de la 005 puede empezar.
- La decisión vale para **18 000 expedientes**. Con el volumen real del instituto, **[PENDIENTE]**, y con los límites de arriba, podría
  revisarse; el propio T044 indica que un índice sobre `recibido_en` no ayudaría en el año global (el planificador recorre casi
  toda la tabla).

### T051 — Defecto de la prueba E2E (2026-12-13)

En la corrida local, `e2e/reportes.spec.ts` fallaba porque esperaba el aviso del contrato de ejemplo («…actuales de cada expediente, no los que tenía en su fecha…») y el servidor devuelve «Los estados son los actuales, no los que tenía cada expediente en su fecha de ingreso.» (`reporte.ts`); además `getByText('Todo el sistema')` chocaba con la opción del selector de área del Operador. **Defecto de la prueba, no de la pantalla**: se corrigió solo `e2e/reportes.spec.ts` (sin volver a ejecutarlo). El ejemplo de `contracts/openapi.yaml` y la prueba unitaria usan otra redacción; no se tocaron.

### T051 — E2E y comprobación con los cuatro roles (2026-12-13)

**E2E completo: 60 de 60 pasan con base nueva, 2,8 min** (los 54 anteriores más las 6 de `reportes.spec.ts`), tras corregir el texto del
aviso y un localizador en la prueba. **CI en verde** sobre la corrección.

**T051 sigue abierta (`[ ]`).** Lo que el E2E cubre: el aviso de estado actual con el Operador, el Usuario de área y el Administrador;
ceros en un periodo sin datos (año 2099) solo con el Operador; y que el Usuario de área, Dirección y el Administrador no ven el selector
de área. **Lo que falta:** (1) el aviso con Dirección General no lo comprueba la prueba; (2) los ceros solo se comprobaron con el
Operador, no con los otros tres roles; (3) la prueba manual en el navegador con los cuatro roles que pide T051 no está registrada.
Se cierra cuando el responsable anote esa prueba a mano o se añadan esas dos comprobaciones.

**Actualización 2026-12-14: T051 cerrada `[X]`.** Evidencia de sus tres partes: (1) E2E `reportes.spec.ts` en verde (60 de 60 el 2026-12-13; 65 en el CI #85); (2) k6 de
reportes con p95 ≤ 2000 ms y 0 fallos (28,75 ms y 0 de 2394 en la Fase 3; 77,77 ms y 0 de 2338 en la medición válida posterior); (3) la verificación manual con los cuatro
roles registrada en «T084» (franja de estados actuales con los cuatro roles; ceros en el periodo vacío con los cuatro roles).

## Fase 4 — PDF y auditoría (US3)

### T069 — Verificación sin Docker (2026-12-13)

**Corrida en rojo (antes de implementar, sin código de producción de la Fase 4):**
- Backend, `npm run test:unit -- evento-acciones-007 errores-auditoria informe-lineas informe-pdf generar-informe informe-http`:
  **6 de 6 suites fallan** (5 no compilan porque falta el módulo o el export; en `evento-acciones-007` **4 de 5 pruebas fallan** y 1 pasa:
  «no hay migración»). `Tests: 4 failed, 1 passed, 5 total` (las otras 5 suites no llegan a ejecutar pruebas).
- Frontend, `npm test -- boton-informe informe-api`: **2 de 2 suites fallan** (`Cannot find module '../src/api/informe'`), 0 pruebas ejecutadas.

**Corrida en verde (después de implementar):**
- Backend `npm run test:unit`: **80 de 80 suites, 1185 de 1185 pruebas** (las 6 suites nuevas: 39 pruebas). `BT/unit/recepcion/win-ansi.test.ts` y
  `cargo-pdf.test.ts`: 2 suites, 13 pruebas, sin regresión con `win-ansi.ts` en `shared/pdf/` y su reexportación.
- Backend `npm run typecheck`, `npm run lint` y `npm run depcruise` (359 módulos, 1430 dependencias, **0 violaciones**): limpios.
- Frontend `npm test`: **21 de 21 suites, 207 de 207 pruebas** (las 2 nuevas: `boton-informe` y `informe-api`). `typecheck` y `lint`: limpios.
- `prettier --check` sobre todo lo tocado: limpio **salvo `backend/openapi/openapi.yaml`, que ya incumplía prettier en `HEAD`** (comprobado) y no se reformateó para no
  mezclar un cambio de formato de ~2000 líneas con la fase.
- `git diff --stat -- backend/package.json frontend/package.json backend/package-lock.json`: **vacío** (sin dependencias nuevas).

**Pruebas obligatorias sin Docker:** T087 (caso de uso con el historial caído → `AuditoriaNoDisponibleError`, generador con cero llamadas, también con
el historial que no responde), T088 (HTTP con piezas falsas: 503 `AUDITORIA_NO_DISPONIBLE`, `application/problem+json`, sin `%PDF`, generador con cero
llamadas) y T089 (botón): en verde.

**No ejecutado (requiere Docker, Playwright o k6; escritos completos):** T067 `informe-auditoria.test.ts` y T068 `reportes-informe.contract.test.ts` (estas dos, corridas después por el responsable: ver abajo),
T065 `e2e/reportes-informe.spec.ts`, T066 `perf/reportes-informe.k6.js`, y el cambio de `perf/reportes.k6.js`. **Nada de esto se declara verificado.**
**T065 y T066 siguen en `[ ]` con la nota «escrita, sin correr»** (E2E y k6). T067 y T068 se cerraron después con Docker (ver «T067 y T068 — Verificación con Docker»).
El «debe fallar primero» de T067 y T068 queda **no comprobado**.

### T067 y T068 — Verificación con Docker [MANUAL] (2026-12-13, corrida por el responsable)

- **Integración, `informe-auditoria`:** 1 suite, **10 tests aprobados en 9,4 s**. Cubre: un único evento `REPORTE_EXPEDIENTES_GENERADO` anterior a la entrega; 503 con el
  historial caído y sin PDF; recuperación al volver el historial; 403 sin evento para Usuario de área, Dirección General y Administrador; 401; FR-016 (ver el reporte no
  genera evento); y las cabeceras `no-store` y `attachment`. **T067 cerrada `[X]`.**
- **Contrato, `reportes`:** 2 suites (`reportes-informe` y `reportes`), **25 tests aprobados en 16 s**. **T068 cerrada `[X]`.**
- La prueba «debe fallar primero» de T067 y T068 sigue **no comprobada** (se corrieron ya con la implementación hecha).
- **Siguen abiertas:** T065 (E2E) y T066 (k6 del informe), «escrita, sin correr»; y **T070**, que además exige las corridas **completas** de `npm run test:integration` y
  `npm run test:contract`. **Estas corridas completas están pendientes**: hay que descartar regresión por los cambios en `win-ansi` (movido a `shared/pdf/`), `evento.ts`
  (`ACCIONES`/`TIPOS_ENTIDAD`) y `errores` (`AuditoriaNoDisponibleError` y su 503). Lo que se corrió fue solo `-- informe-auditoria` y `-- reportes`.

### T065, T066 y T070 — E2E, regresión, k6 y prueba manual [MANUAL] (2026-12-13, corridas del responsable)

**1. E2E y regresión completa (en CI, no localmente).** CI #85 (commit 5cb8734) **en verde**. El E2E de la suite completa dio **65 passed en 2,3 min** (antes de la Fase 4 eran 60; las
5 nuevas son las de `e2e/reportes-informe.spec.ts`: 2 pruebas del Operador y 1 por cada uno de los 3 roles restantes). La regresión completa de `test:integration` y
`test:contract` por el cambio de `win-ansi`, `evento.ts` y `errores` **queda cubierta por ese CI verde**; se hizo en CI y **no se corrió localmente**. **T065 cerrada `[X]`.**

**2. Base de rendimiento recreada.** El `down -v` del E2E borró el volumen. Se rehízo: `crear-admin-inicial`; `sembrar-perf` (30 operadores, 5 administradores, 15 usuarios de
área, 5 de Dirección); y las tres precargas: 6000 expedientes y 11000 derivaciones; 400 respuestas y 200 archivados; 12000 expedientes PERF-2001 entre 2024-12-01 y 2026-11-28
(hora de Lima).

**3. k6 del reporte, solo, con el check «total distinto de cero»** (20 VUs, 2 min): p95 del reporte **77,77 ms**, máximo **470,04 ms**, `http_req_failed` **0 de 2338**, checks
**6159 de 6159**, 2318 iteraciones. **Esta medición reemplaza como válida a la de 28,75 ms de la Fase 3** (ver «Rendimiento» y «Decisión del índice»), que se hizo **sin** exigir
`total > 0` y por tanto no medía el alcance por área sobre datos reales. La anterior se conserva arriba como registro histórico; la decisión «sin índice» no cambia (77,77 ms ≪ 2000 ms).

**4. T066: las dos k6 en paralelo (dos terminales a la vez).**
- Informe: p95 **59,49 ms**, máximo **68,41 ms**, **0 de 7** peticiones fallidas (login + 6 PDF), checks **19 de 19** (200, es un PDF, attachment y no-store). Con solo 6 PDF el p95
  equivale casi al máximo: no es un percentil representativo, solo una cota.
- Reporte concurrente: p95 **68,29 ms**, máximo **173,48 ms**, **0 de 2351** fallos, checks **6194 de 6194**.
**T066 cerrada `[X]`.**

**5. Auditoría.** Hay **7** eventos `REPORTE_EXPEDIENTES_GENERADO` tras las pruebas: 6 de k6 y 1 del PDF manual (coincide con un evento por informe generado).

**6. T070, prueba manual del PDF** (Operador `perf.op`): el PDF abierto a mano muestra quién lo generó, fecha y hora de Lima (13/12/2026 09:01:40), periodo Año 2026, alcance del
área, estado destacado En trámite, Total 8772 = 0 + 6293 + 893 + 1586, Pendientes 6293, el aviso de estados actuales y la leyenda «no es un documento firmado digitalmente». En pantalla,
Mes Junio 2026 cuadra (252 = 0 + 63 + 63 + 126). **T070 cerrada `[X]`.**

**7. Pendientes que NO se cierran:**
- **Mejora de `BotonInforme`:** pasar los filtros por `acciones`. Hoy los lee del formulario al hacer clic, así que el PDF puede diferir de lo que se ve si se cambia un selector sin
  consultar (ver [DECISIÓN] 2).
- **T051:** la comprobación manual con los cuatro roles se hizo el 2026-12-14 y T051 se cerró (ver «T084»).
- **Equipo de las mediciones:** CPU y RAM registrados solo para la corrida de T083 (2026-12-13, noche); los k6 anteriores no los registraron.

### [DECISIÓN] Aprobadas por el usuario (2026-12-13)

1. **El informe es solo del Operador; un no Operador recibe 403 `ACCESO_DENEGADO`, no 400.** `requerirRol` va antes de validar los filtros (así el
   rechazo queda auditado). Por eso el punto (4) de T088 se probó como 403 sin evento ni PDF para un no Operador con `areaId`, y como 400 sin evento para
   filtros inválidos del Operador. El 400 `FILTRO_NO_PERMITIDO` es solo de `GET /reportes/expedientes` (nota añadida en ADR-021; el contrato ya decía 403).
2. **`BotonInforme` lee los filtros del formulario** (ids `r-periodo`, `r-valor`, `r-estado`, `r-area`) al pulsar, porque `Reporte.tsx` no se edita en esta
   fase. Si alguien cambia un selector sin pulsar «Consultar», el PDF sale con lo seleccionado y no con lo mostrado. **[PENDIENTE]** la mejora: que `Reporte`
   pase los filtros mostrados a `acciones`.
3. **Espera de 5 s al historial y 503.** El caso de uso espera 5 s (configurable) a `registrar`; si rechaza o no responde, lanza `AuditoriaNoDisponibleError` →
   503 `AUDITORIA_NO_DISPONIBLE` y no hay PDF. Si el historial solo estaba lento, el evento puede entrar después y quedar sin PDF (auditoría de más, no de menos).

Otras desviaciones, sin decisión explícita todavía: las pruebas de componentes están en `frontend/tests/` (convención del repositorio) y no junto al componente; T067 y T068
simulan el historial caído quitando `INSERT` sobre `historial.evento` al rol de la aplicación; el k6 de área y Dirección sortea meses según la paridad de la precarga.

### Enmienda al k6 del reporte (2026-12-13)

La limitación anotada arriba («`perf/reportes.k6.js` no comprueba `total > 0` para los usuarios de área») queda **resuelta en el script, sin ejecutarlo**:
los usuarios de área y de Dirección ahora exigen `total > 0` y sortean su periodo entre los meses en que **su** área tiene datos (la precarga reparte las
derivaciones por la paridad del mes: atención = distancia impar, Dirección = distancia par). La carga (usuarios virtuales, duración, ritmo y mezcla de
día/mes/año) no cambia. Hay que correr k6 **el mismo mes de la precarga**. La corrida anterior (28,75 ms de p95) se hizo **sin** este check y no vale como
medición del alcance por área; hay que repetirla (T051/T070).

### T083 — k6 final sobre la rama integrada [MANUAL] (2026-12-13, noche, hora de Lima; medido por el responsable)

Rama `004-observacion-subsanacion`, que incluye `main` con la 007. Claude no volvió a correrlo; se transcribe. Detalle completo de preparación,
conteos y limitaciones en `specs/004-observacion-subsanacion/validacion.md` 2.6.

**Equipo (cierra el pendiente «CPU y RAM» para esta medición).** Intel Core i5-1235U (12.ª generación), 10 núcleos y 12 hilos; 16 835 268 608 bytes de
RAM física (unos 15,7 GiB). Docker ve 12 CPU y 8 154 984 448 bytes (unos 7,6 GiB). **k6 corre en la misma máquina que el stack** (laptop).

**Preparación.** Stack de rendimiento con `perf/.env.k6`, sin `docker-compose.pruebas.yml`; base recreada con `down -v`; administrador y `sembrar-perf`
(55 usuarios `perf`). Precargas: 6000 expedientes y 11 000 derivaciones `PERF-2000`; 400 respuestas y 200 archivados; 200 observaciones vigentes
(0 subsanaciones, 0 documentos); 12 000 expedientes `PERF-2001` entre 2024-12-01 y 2026-11-28. Orden usado: 3a, 3b, 3d, 3c (distinto del documentado; ver la 004).

| Script | Carga | p95 | Máximo | Fallos | Checks | Referencia previa |
|---|---|---|---|---|---|---|
| `perf/reportes.k6.js` | 2 min, 20 VU, 2350 iteraciones | **53,31 ms** | 319,14 ms | 0 de 2370 | 6244 de 6244 | 77,77 ms (T065) |
| `perf/reportes-informe.k6.js` | 2 min, 1 VU, 6 iteraciones | **60,67 ms** | 72,37 ms | 0 de 7 | 19 de 19 | 59,49 ms (T066) |
| `perf/derivacion.k6.js` | 5 min, 30 VU, 6620 iteraciones | `sc008` **319,09 ms** (bandeja 414,49; derivación 125,26; devolución 196,19; recepción 199,46) | 1,53 s (global) | 0 de 25 731 | 26 897 de 26 897 | `sc008` 390,04 ms (005) |
| `perf/consulta.k6.js` | 5 min, 30 VU, 7169 iteraciones | **346,77 ms** (aciertos 348,37; fallos 343,96) | 502,58 ms | 0 de 7232 | 12 248 de 12 248 | 381,99 ms (005) |

Respuestas esperadas del propio escenario, no fallos: `esperado_409` 115 y `esperado_403_voucher` 1166 (derivación); `esperado_401` 2153 (consulta). Resumen de la
derivación guardado en `perf/resumen-derivacion-004.json`; **de las otras tres corridas no se guardó un archivo de salida** (T083 pide «guardar la salida»: solo
queda lo transcrito aquí).

**Criterio de T083** (p95 ≤ 2000 ms, máximo < 5000 ms, 0 fallos): cumplido en las cuatro corridas (el máximo mayor es 1,53 s). **No hay degradación**: la 007 integrada
no empeora la derivación ni la consulta respecto de la 005 (319,09 contra 390,04 ms y 346,77 contra 381,99 ms).

**Límites (no esconder).**
- Volumen de 18 000 expedientes `PERF-2000` y `PERF-2001`; la extrapolación a 180 000 sigue sin medir.
- **Solape confirmado por el responsable: la segunda corrida se lanzó con menos de 1 minuto de diferencia; las dos duran 2 minutos**; como cada una dura 2 minutos, se solaparon durante la mayor parte de su duración. Aclaración: la hora exacta de inicio no se registró y el solape no se verifica en la salida de k6; la confirmación es la palabra del responsable.
- La consulta no mide un expediente observado ni con subsanaciones (ver la 004).

## Fase 5 — Documentación y validación

### T080 — Criterios de éxito SC-001 a SC-008 (2026-12-13)

Cada fila cita **solo** lo ya registrado más arriba en este archivo; esta sesión no ejecutó Docker, k6 ni E2E. «Ejecutada» = hubo una corrida con salida registrada (de Claude sin Docker, o del
responsable / CI con Docker, donde se indica). «Quién» es quien corrió, no quien escribió la prueba.

| Criterio | Prueba que lo cubre | Estado | Fecha | Quién |
|---|---|---|---|---|
| **SC-001** suma de los cuatro estados = total | Unitaria `reporte` (T010, 11 pruebas) y `consultar-reporte`; integración `lectura-de-conteos` (T014: cada expediente una vez, suma = total); k6 `reportes.k6.js` (check «conteos coherentes»: total = suma de los cuatro, pendientes = Recibido + En trámite) | **Ejecutada** | 2026-12-12 y 2026-12-13 | Claude (unitarias, sin Docker); responsable (T014 con Docker; k6) |
| **SC-002** estado del reporte = estado de la consulta del administrado | Unitaria `estado-reporte` (T008, matriz de las 8 combinaciones contra `calcularEstado`); integración `equivalencia-con-seguimiento` (T017, sin INSERT directo, contra `POST /publico/seguimiento`) | **Ejecutada** | 2026-12-12 | Claude (matriz); responsable (T017 con Docker, en T035) |
| **SC-003** Usuario de área y Dirección cuentan 0 expedientes ajenos | Unitaria `alcance` (T023) y `reportes.routes`; integración `alcance-por-rol` (T025); contrato `reportes` (T027) | **Ejecutada** | 2026-12-12 | Claude (unitarias); responsable (T025 y T027 con Docker) |
| **SC-004** el Administrador obtiene 0 datos de expediente | Integración `administrador` (T026) y contrato `reportes` (T027): **respuestas del sistema**. **En pantalla**: E2E `reportes.spec.ts` (aviso y ausencia del selector de área) | Respuestas: **ejecutada**. Pantalla: **comprobada a mano** el 2026-12-14 (ver «T084»: el Administrador ve «Todo el sistema» solo con conteos, sin selector de área ni botón de PDF) | 2026-12-12 (integración); 2026-12-13 (E2E, CI) | Responsable (integración); CI (E2E) |
| **SC-005** 23:30 de Lima cuenta en ese día; 00:00 en el siguiente; fin de mes y de año | Integración `huso-lima` (T015): 23:30, 00:00, UTC que cae en otro día de Lima, último instante del mes, febrero bisiesto, 31 de diciembre y sesión en UTC | **Ejecutada** | 2026-12-12 | Responsable (con Docker, en T022) |
| **SC-006** periodo sin datos muestra ceros y ningún error | Unitaria `consultar-reporte`; integración `lectura-de-conteos` (periodo sin datos = cero filas); E2E `reportes.spec.ts` (año 2099, **solo con el Operador**) | **Ejecutada**: ceros en periodo sin datos comprobados con el Operador (E2E, año 2099) y a mano el 2026-12-14 con los cuatro roles (Operador, Usuario de área, Dirección General, Administrador), sin error (ver «T084») | 2026-12-12, 2026-12-13 y 2026-12-14 | Claude; responsable; CI |
| **SC-007** el PDF se entrega solo con el evento registrado; con el fallo simulado, ningún PDF | Unitarias T087 (caso de uso con el historial caído y el que no responde) y T088 (HTTP: 503 `AUDITORIA_NO_DISPONIBLE`, sin `%PDF`); integración `informe-auditoria` (T067: 10 pruebas, un evento antes de la entrega, 503 con el historial caído sin PDF, recuperación, 403 sin evento) | **Ejecutada** | 2026-12-13 | Claude (T087 y T088, sin Docker); responsable (T067 con Docker) |
| **SC-008** reporte en pantalla en menos de 5 s con el volumen de prueba | k6 `reportes.k6.js`, 20 usuarios, 2 min, 18 000 expedientes: p95 **77,77 ms**, máximo **470,04 ms**, 0 de 2338 fallos (medición válida; reemplaza la de 28,75 ms); E2E (65 pruebas en CI) | **Ejecutada** (API; el volumen medido es de 18 000, no de 180 000) | 2026-12-13 | Responsable (k6); CI (E2E) |

Límites de esta tabla: el equipo (CPU y RAM) de las mediciones k6 **no está registrado**; la extrapolación a 180 000 expedientes **no se midió**; la prueba «debe fallar primero» está **no comprobada** en varias tareas (ver cada fase).

### T081 — Verificación de la Fase 5 y del conjunto, sin Docker (2026-12-13, Claude)

| Comando | Resultado |
|---|---|
| `cd backend && npm run typecheck` | Sin errores |
| `cd backend && npm run lint` | Sin errores |
| `cd backend && npm run depcruise` | «no dependency violations found» (359 módulos, 1430 dependencias) |
| `cd backend && npm run test:unit -- --maxWorkers=2` | 80 suites, **1185 pruebas, todas en verde** |
| `cd frontend && npm run typecheck` · `npm run lint` | Sin errores |
| `cd frontend && npm test -- --maxWorkers=2` | 21 suites, **207 pruebas, todas en verde** |
| `npx prettier --check specs/007-reportes-minimos docs backend/src frontend/src e2e perf` | **Una advertencia**: `perf/administracion.k6.js` (archivo que esta funcionalidad no tocó: `git status` no lo muestra). Todo lo demás pasa. `specs/` y `docs/` están en `.prettierignore`, así que **el formato de los documentos de esta fase no se comprueba** |
| `git status` | Solo documentos de `docs/` y `specs/007-reportes-minimos/`; ningún archivo de la spec 005 ni código modificado |

**Defecto de la comprobación, no del código:** `cd frontend && npm test` sin limitar los procesos falló dos veces seguidas con **12 suites y 48 pruebas** y luego **7 suites y 15 pruebas** distintas cada vez; `registro-presencial`
pasó sola (15 de 15) y la suite completa con `--maxWorkers=2` pasó 21 de 21. Es sensibilidad a la carga del equipo (pruebas con tiempo de espera), no una regresión de esta fase. Se anota para quien corra el comando tal cual en una máquina lenta.

**T081 queda abierta** porque su criterio es «todo en verde» y el `prettier --check` no lo está por un archivo ajeno a la 007.

### T082 — Regresión completa con Docker (2026-12-14, cierre documental con evidencia del CI)

T082 exige que el resultado sea «igual o mejor que la línea base de T002» y anotarlo aquí. La línea base de T002 (ver «Línea base») es integración
**491/491 en 60 suites**, contrato **101/101 en 14 suites** y CI #71 en verde sobre `main`; para el E2E no registra cifra.

| Conjunto | Línea base (T002) | Resultado | Fuente |
|---|---|---|---|
| Integración (`npm run test:integration`) | 491/491, 60 suites | **695 pruebas en 81 suites**, en verde | CI #105, #111 y #113 (esta última sobre `main`, d57319d) |
| Contrato (`npm run test:contract`) | 101/101, 14 suites | **146 pruebas en 20 suites**, en verde | CI #105, #111 y #113 |
| E2E (`npx playwright test` sobre el stack Docker) | sin cifra | **66 pruebas** pasadas en el CI #105 (según la validación de la 004); de #111 y #113 solo consta el CI en verde, sin cifra | CI #105; #111 y #113 |

Lo que **no** es: una corrida local con `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build`. Las cifras son de las corridas del
CI (que levanta el stack con Docker y corre las tres suites). Las pruebas nuevas de la 004, la 005 y la 007 hacen que el total supere la línea base;
ninguna prueba de la línea base figura como fallida. Los números de #111 y #113 los aportó el responsable; esta sesión no ejecutó nada.

### T084 — Verificación manual por roles [MANUAL] (2026-12-14, parcial)

Sesión manual sobre el stack de pruebas (`docker-compose.pruebas.yml`, con Mailpit), base nueva, desde `main` en `4c0b728`. Usuarios: `nelson`
(Administrador), `operador1` (Operador), `area.a` (Secretaría Académica) y `direccion1` (Dirección General). Periodo **Mes de diciembre de 2026**, con 5
expedientes: 000001 en trámite, 000002 recibido, 000003 respondido, 000004 archivado y 000005 en trámite en otra área. Se transcribe lo informado
por el responsable.

| Rol | Alcance mostrado | Total y conteos | Selector de área | Botón de PDF |
|---|---|---|---|---|
| Operador (`operador1`) | Todo el sistema | **5**: Recibido 1, En trámite 2, Respondido 1, Archivado 1; Pendientes 3 | Sí | Sí |
| Usuario de área (`area.a`) | «Expedientes de Secretaría Académica» | **3**: En trámite 1, Respondido 1, Archivado 1, Recibido 0; Pendientes 1 | No | No |
| Dirección General (`direccion1`) | «Expedientes de Dirección General» | **0**, porque ningún expediente fue derivado a esa área | No | No |
| Administrador (`nelson`) | «Todo el sistema» | **5**, con los mismos conteos que el Operador; solo conteos | No | No |

- **Periodo vacío (visto a mano el 2026-12-14):** Día 13/12/2026, sin expedientes, con el total y todos los estados en cero y la franja «Los estados son los
  actuales, no los que tenía cada expediente en su fecha de ingreso.», con los cuatro roles:
  - Operador: todo en cero.
  - Usuario de área (`area.a`, 13:37): «Expedientes de Secretaría Académica · Día 2026-12-13».
  - Administrador (`nelson`, 13:38): «Todo el sistema · Día 2026-12-13».
  - Dirección General: todo en cero.
- **PDF del Operador:** el descargado trae título institucional, usuario generador con su rol, fecha y hora de Lima, filtros, conteos y el aviso «Este
  informe no es un documento firmado digitalmente».
- **Coincidencias:** el Usuario de área y Dirección coinciden con FR-009, FR-017 y ADR-021; el Administrador, con FR-010. El texto de la HU21
  («Dirección u operador») sigue **[PENDIENTE]** con el docente.
- **No verificado a mano:** el error 503 `AUDITORIA_NO_DISPONIBLE`, los escenarios de huso horario (el ingreso a las 23:30) y el `areaId` ajeno del
  Usuario de área (400). Los dos primeros están cubiertos por pruebas de integración (`informe-auditoria` y `huso-lima`).
- **T084 sigue abierta**: pide también el ingreso a las 23:30, el `areaId` ajeno (400) y el 503 con el historial detenido, y eso no se hizo a mano.
- **Referencia cruzada:** el defecto de «· ·» en la lista de Respuestas, hallado en esta misma sesión manual y corregido en el PR #9, consta en
  `specs/005-respuesta-consulta-archivo/validacion.md`.

### T086 (borrador) — Lo NO ejecutado y los [PENDIENTE] vigentes

T086 sigue **abierta**: este borrador debe revisarse cuando se cierren T082 a T085 y entregarse al responsable.

**No ejecutado o no comprobado:**
- ~~**T082** regresión completa con Docker~~ **Cerrada** el 2026-12-14 con la evidencia del CI (ver «T082»); **no se corrió en local** y el E2E solo tiene cifra registrada en el CI #105.
- ~~**T083** k6 final~~ **Cerrada** el 2026-12-13 por la noche: `reportes`, `reportes-informe`, `derivacion` y `consulta` corridos sobre la rama integrada, sin degradación (ver «T083 — k6 final»). Queda anotado que solo la derivación tiene archivo de salida y que `reportes` e `informe` se solaparon (confirmado por el responsable; hora de inicio no registrada).
- **T084** prueba manual de defensa: **parcial** (2026-12-14, ver «T084»). Hechos a mano: los cuatro roles, periodo con datos y vacío, el PDF del Operador y el Administrador sin datos de expediente. **No** hechos a mano: el 503 con el historial detenido, el huso horario (23:30) y el `areaId` ajeno (400); los cubren pruebas de integración.
- ~~**T051** comprobación manual con los cuatro roles~~ **Cerrada** el 2026-12-14: aviso de estados actuales y ceros en el periodo vacío con los cuatro roles, vistos a mano (ver «T084»).
- **T085** verificación final antes del congelamiento (CI, secretos, `git diff --stat`, corte de la Fase 4).
- «Debe fallar primero» no comprobado en T006, T008, T010, T013, T019, T014 a T017, T025 a T027, T067 y T068.
- Extrapolación de la consulta del año global a 180 000 expedientes (≈ 1,8 s por cuenta, **no medida**).
- ~~CPU y RAM del equipo de las mediciones~~ Registrados para la medición de la noche del 2026-12-13 (ver «T083 — k6 final»); las mediciones anteriores de la 007 no dicen en qué equipo se corrieron.
- **T048 y T049** omitidas por la decisión T047 = (a): sin índice.
- **T077** (diagramas SVG opcionales) omitida: la documentación de componentes usa tablas.

**[PENDIENTE] vigentes:**
- **«Atendidos» (RF35):** su significado, con el docente. El reporte tiene cuatro estados y «Pendientes»; no hay categoría «atendidos».
- **Permisos del Administrador frente a la HU21:** con el docente. Hoy consulta todo el sistema (solo conteos) y no descarga el informe.
- **Mejora de `BotonInforme`:** que `Reporte` le pase los filtros mostrados por `acciones` (hoy los lee del formulario). **Deuda:** `BotonInforme`
  filtra en el momento del clic, no con los filtros que muestra el reporte; si el formulario cambió desde la última consulta, el informe puede
  salir con filtros distintos de los visibles.
- **Volumen real del instituto:** la decisión «sin índice» se midió con 18 000 expedientes.


### Mitigación 5 de ADR-018 demostrada por la 004 (2026-12-13)

La mitigación 5 de ADR-018 (quien cambie los hechos de estado debe actualizar la lectura, la precedencia y las matrices) la ejerció la **004** con «Observado» (ADR-031): «Observado» es una condición y no un hecho de estado, por lo que `reportes/`, `estado-publico.ts` y las pruebas de 007 **no se tocaron**. Las pruebas de la 004 son `reportes-no-menciona-observaciones.test.ts` (T051, unitaria, **verificada en verde**), `equivalencia-con-observacion.test.ts` (T050, integración) y `reportes-observado.contract.test.ts` (T052, contrato). T050 y T052 entran en las corridas completas de integración (694 de 695) y de contrato (145 de 146) de la fase B de la 004; en cada una falló una prueba que se corrigió después y **no se volvió a correr**, y no hay registro de cuál era: por eso T069 sigue abierta y T050 y T052 no se dan por demostradas. Detalle en `specs/004-observacion-subsanacion/validacion.md`.
