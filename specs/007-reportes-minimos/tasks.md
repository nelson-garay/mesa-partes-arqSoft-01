---
description: "Lista de tareas de la funcionalidad 007-reportes-minimos"
---

# Tareas: Reportes mínimos de expedientes (007)

**Entrada**: documentos de diseño de `specs/007-reportes-minimos/`
([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md),
[ADR-018 a ADR-022](adr/), todos **aceptados el 2026-12-12**).

**Plazo**: el proyecto termina el **martes 2026-12-15 a las 23:00**. Congelamiento de funcionalidad:
**martes 15 a las 12:00** **[SUPUESTO]** (se toma el de la 005; la 007 no fija el suyo).

**Alcance de este archivo**: solo planifica. **No se escribe código en este paso.**

**Pruebas**: se incluyen por pedido. **Las pruebas se escriben primero y deben fallar** antes de
implementar. Son **obligatorias** (no se recortan nunca): la matriz de las 8 combinaciones contra
`calcularEstado` (T008), la prueba contra `POST /publico/seguimiento` (T017), el alcance por rol en el
servidor (Fase 2) y la prueba de historial caído que devuelve 503, que ahora son **dos pruebas sin
Docker**: la unitaria del caso de uso (T087) y la HTTP con piezas falsas (T088); T067 (integración con
Docker) las **complementa**, no las sustituye.

**Organización**: cinco fases cortables **en este orden**:

| Fase | Contenido | Historia | Se puede recortar |
|---|---|---|---|
| 1 | Base y estado: consulta de conteos + matriz de equivalencia | base de US1 y US2 | No |
| 2 | Alcance por rol en el servidor | US2 (P1) | No |
| 3 | Reporte en pantalla, rendimiento y puerta del índice | US1 (P1) | No |
| 4 | PDF y auditoría | US3 (P2) | **Sí, sin romper 1 a 3** |
| 5 | Documentación y validación | — | Solo los diagramas SVG |

**MVP = Fases 1 a 3.** La Fase 4 es la única que toca `historial`, `shared/errores.ts`,
`recepcion` y `aplicacion.ts` con puertos nuevos; ninguna tarea de las Fases 1 a 3 depende de ella.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos y sin dependencias pendientes).
- **[USn]**: historia de la spec (US1 reporte en pantalla, US2 alcance por rol, US3 PDF). Las tareas de
  la Fase 1 y de la Fase 5 no llevan historia (base común y cierre).
- **Hn-Ek**: escenario de aceptación *k* de la historia *n* de la [spec](spec.md). **FR-nnn / SC-nnn**:
  requisito y criterio de la spec. **Dn**: decisión *n* de [research.md](research.md).
- **[MANUAL]**: la hace una persona (Docker, integración, contrato, E2E, k6, pruebas manuales).
  **Claude no la ejecuta.**
- **[PROPUESTA] / [SUPUESTO] / [PENDIENTE]**: igual que en el plan. Ver «Puntos que siguen abiertos».
- **Citas al modelo**: `data-model.md › Entidad.campo` remite a la definición canónica; la tarea no
  repite esas reglas.
- **T087 a T089** se añadieron después de numerar (aprobación del análisis G03 y G04) y se ejecutan en la
  Fase 4 **antes** de la tarea que indican: T087 antes de T062, T088 antes de T063 y T089 antes de T064. Se
  conservaron los demás números para no mover las citas de `plan.md`, `research.md` y los ADR.
- Las rutas son relativas a la raíz del repositorio. `B/` = `backend/src/modules`,
  `BT/` = `backend/tests`, `F/` = `frontend/src`.

## Qué se ejecuta dónde

| Quién | Qué | Comandos |
|---|---|---|
| **Claude** (sin Docker) | `typecheck`, `lint`, `depcruise`, pruebas **unitarias** y de **componentes**, `prettier --check` | `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit` · `cd frontend && npm run typecheck && npm run lint && npm test` · `npx prettier --check <rutas tocadas>` |
| **El responsable** [MANUAL] | Integración y contrato (Testcontainers → **Docker**), E2E (Playwright), k6, plan de consulta real, pruebas manuales, ejecución de SQL de precarga | `cd backend && npm run test:integration` · `npm run test:contract` · `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build` y `cd e2e && npx playwright test reportes.spec.ts` · `k6 run perf/reportes.k6.js` |

Regla: Claude escribe los archivos de prueba de integración, contrato, E2E y k6, pero **no los ejecuta**.
«Debe fallar primero» se comprueba en la primera corrida que tenga Docker o queda anotado como **no
comprobado** en `validacion.md` (T080 y T086). **Nada se declara verificado sin haberlo ejecutado.**

## Reglas transversales (aprobación A a H)

- **A**: `reportes` **no importa ningún módulo** (ni su `index`); el único acople es por SQL de lectura
  y es una excepción declarada a la regla 3 del C4 nivel 3 (ADR-018). Matriz (T008) y prueba contra el
  seguimiento (T017) obligatorias.
- **C**: si hace falta el índice se numera **013** (`013_reportes-indices.sql`) y la reserva de la
  conformidad de la 005 pasa a **014**. **Nunca se usa la 014 antes que la 013** (`checkOrder: true` en
  `backend/src/shared/db/migraciones.ts`). No se escribe ninguna migración sin la decisión de T047.
- **Coordinación con la 005 (regla de G07)**: **la Fase 5 de la 005 (T118 y T124 de su `tasks.md`) no se
  empieza hasta que la 007 cierre T047.** Los artefactos de la 005
  **no se renumeran todavía**: eso solo ocurre en T049 y solo si T048 se hizo.
  **Regla de numeración (decisión aprobada del 2026-12-12; resuelve el [PENDIENTE] de `checkOrder`)**: la primera migración que se escriba toma la **013** y la segunda la **014**, **sin huecos**. Si T047 decide que no hace falta el índice, la 007 **no escribe migración** y la Fase 5 de la 005 **conserva la 013**. Si hace falta, el índice de la 007 es la **013** y la Fase 5 de la 005 pasa a la **014**. Nunca hay un hueco ni una 014 sin su 013.
- **D**: el Administrador cuenta solo en global; `areaId` de un no Operador → 400 `FILTRO_NO_PERMITIDO`.
- **F**: el filtro `estado` es solo de presentación; la respuesta siempre trae los 4 estados y el total.
- **G**: año válido de 2000 a 2100.
- **H**: `INSTITUCION` llega a `reportes` **inyectada desde `aplicacion.ts`**, nunca importada.
- **No se toca**: código existente fuera de lo indicado en cada tarea, migraciones existentes ni los
  archivos de la spec 005 (`specs/005-respuesta-consulta-archivo/`).

---

## Fase 1 — Base y estado (consulta + matriz de equivalencia)

**Objetivo**: un módulo `reportes` que, sin importar de otros módulos, cuenta expedientes por periodo
(hora de Lima) y estado, y **demuestra** que su estado coincide con el de la consulta del ciudadano.

**Prueba independiente**: con expedientes sembrados en las 8 combinaciones de hechos, el conteo por
estado coincide con `calcularEstado` y con `POST /publico/seguimiento`, y la suma es igual al total.

**Correspondencia**: FR-001 a FR-006, FR-012, FR-014, FR-022; SC-001, SC-002, SC-005; ADR-018, ADR-019;
D1 a D4.

### Línea base y reglas de arquitectura

- [X] T001 Línea base sin Docker: en la rama `007-reportes-minimos` correr `npm run typecheck`, `npm run lint`, `npm run depcruise` y `npm run test:unit` en `backend/`, y `npm test` en `frontend/`; anotar en `specs/007-reportes-minimos/validacion.md` (se crea aquí con la sección «Línea base») qué falla **antes** de tocar nada
- [X] T002 [MANUAL] Línea base con Docker: `cd backend && npm run test:integration && npm run test:contract` con el repositorio limpio; anotar en `validacion.md › Línea base` las pruebas que ya fallan por causas ajenas, para no atribuirlas a la 007
- [X] T003 [P] Escribir primero `BT/unit/shared/arquitectura-007.test.ts` (patrón de `BT/unit/shared/arquitectura-005.test.ts`): las reglas `reportes-sin-modulos` (nada de `src/modules/reportes/` importa de otro módulo, ni siquiera su `index`) y `nadie-importa-reportes` (solo `src/aplicacion.ts` importa `reportes`); debe fallar mientras las reglas no existan
- [X] T004 Añadir las reglas `reportes-sin-modulos` y `nadie-importa-reportes` a `backend/.dependency-cruiser.cjs`; comprobar que `npm run depcruise` y T003 pasan y que `shared-no-conoce-modulos` y `sin-ciclos` siguen en verde
- [X] T005 Crear el esqueleto de `B/reportes/` según [plan.md › Estructura del proyecto](plan.md): `domain/`, `application/`, `infrastructure/`, `presentation/`, `index.ts` (solo exporta `crearModuloReportes` y sus tipos de puertos) y `reportes.module.ts` con la fábrica vacía; sin lógica todavía

### Dominio (pruebas primero)

- [X] T006 [P] Escribir primero `BT/unit/reportes/periodo.test.ts`: formatos `DIA=AAAA-MM-DD`, `MES=AAAA-MM`, `ANIO=AAAA`; año **2000 a 2100** (límites incluidos y 1999/2101 rechazados); día inexistente (`2026-02-30`), mes 13, valor vacío o con relleno; límites del rango de Lima de un día, de un mes (incluido febrero bisiesto) y de un año (31 de diciembre → 1 de enero); el rango es semiabierto `[inicio, fin)`
- [X] T007 Implementar `B/reportes/domain/periodo.ts` según `data-model.md › Periodo` (valor, tipo y rango en hora de Lima); no depende del reloj ni de ningún módulo; T006 pasa
- [X] T008 [P] **OBLIGATORIA (A)** Escribir primero `BT/unit/reportes/estado-reporte.test.ts`: la matriz de las **8 combinaciones** de `archivado`/`conRespuesta`/`conDerivacion` (`data-model.md › ConteoPorHechos`) y, para cada una, comprobar que `estadoDesdeHechos` da **exactamente** lo mismo que `calcularEstado` de `B/consulta/domain/estado-publico.ts` (la prueba, fuera de `src/`, es el único lugar que importa de `consulta`); incluir los casos «respondido y luego archivado → ARCHIVADO» y «archivado sin derivación»; debe fallar mientras no exista el módulo
- [X] T009 Implementar `B/reportes/domain/estado-reporte.ts` según `data-model.md › ConteoPorHechos` y `Reporte.porEstado` (precedencia ARCHIVADO > RESPONDIDO > EN_TRAMITE > RECIBIDO; **no importa** de `consulta`); T008 pasa
- [X] T010 [P] Escribir primero `BT/unit/reportes/reporte.test.ts`: construir el `Reporte` desde las filas por combinación; **la suma de los 4 estados es igual al total**; `pendientes` = Recibido + En trámite (solo agrupación, FR-005); sin filas → todo en cero y no error (FR-014); suma inconsistente → el constructor falla; no existe ningún campo «atendidos» (FR-006)
- [X] T011 Implementar `B/reportes/domain/reporte.ts` según `data-model.md › Reporte.total`, `Reporte.porEstado` y `Reporte.pendientes`; T010 pasa
- [X] T012 Declarar el puerto `LecturaDeConteos` en `B/reportes/domain/puertos.ts` según `data-model.md › ConteoPorHechos` (recibe `Periodo` y `Alcance`; devuelve filas por combinación de hechos); `Alcance` aún se declara aquí como valor mínimo `GLOBAL | AREA(areaId)` y se completa en la Fase 2 (T020)

### Lectura en base de datos (pruebas primero)

- [X] T013 [P] [PROPUESTA] Escribir primero `BT/unit/reportes/sql-tablas-permitidas.test.ts`: el texto SQL exportado por `postgres-lectura-de-conteos.ts` solo nombra las **cuatro tablas y ocho columnas** de `data-model.md` §1 y no contiene `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` ni `CREATE` (mitigación del riesgo de acople por SQL declarado en ADR-018)
- [X] T014 [P] Escribir primero `BT/integration/reportes/lectura-de-conteos.test.ts` (Testcontainers; patrón de `BT/integration/soporte`): siembra las 8 combinaciones de hechos con INSERT directos, cuenta cada una una sola vez aunque tenga varias derivaciones (FR-012), periodo sin datos → ceros, suma = total
- [X] T015 [P] Escribir primero `BT/integration/reportes/huso-lima.test.ts`: un expediente a las **23:30 de Lima** cuenta en ese día y no en el siguiente; uno a las **00:00 de Lima** cuenta en el día nuevo; el último instante de un mes y de un año cae en su periodo y el primero del siguiente no; hora en UTC que cae en otro día de Lima (SC-005)
- [X] T016 [P] Escribir primero `BT/integration/reportes/permisos-solo-lectura.test.ts`: dentro de la transacción del reporte un `INSERT`/`UPDATE` falla por `READ ONLY`; los privilegios del rol `app_mesa_partes` sobre las cuatro tablas son **idénticos antes y después** de la consulta (sin GRANT nuevo, ADR-019); el esquema `reportes` no existe
- [X] T017 **OBLIGATORIA (A)** Escribir primero `BT/integration/reportes/equivalencia-con-seguimiento.test.ts` **sin ningún INSERT directo**: los expedientes se crean **con los casos de uso reales** por la API, reutilizando el patrón de `BT/integration/consulta/soporte.ts` de la 005 (`iniciarEscenarioConsulta`: `ingreso()` devuelve el código y la clave de consulta reales; `derivarYRecibir()`; `responderConDocumento()`; `consultar()` con un origen nuevo por llamada, `ipNueva()`, para no tocar los límites por origen) y los ayudantes de `BT/integration/soporte/personal.ts` (`prepararArchivo`, `archivar`, `sesionDe`). Escenario: E1 recibido (ingreso sin derivar), E2 en trámite (derivado y recibido), E3 respondido, E4 respondido y luego archivado y E6 archivado sin derivación (quickstart). **Una sola consulta pública por expediente** (el contador por código no se acerca a su límite); el estado de `POST /publico/seguimiento` debe coincidir con el estado en que `GET /reportes/expedientes` (sesión de Operador) cuenta ese expediente, y la suma sigue igual al total; E4 cuenta como ARCHIVADO en ambos (SC-002). Se anota que el escenario crea sus propios expedientes y que no comparte base con T014
- [X] T018 Implementar `B/reportes/infrastructure/postgres-lectura-de-conteos.ts` según ADR-018 y ADR-020: **una sola consulta** de solo lectura (`BEGIN READ ONLY`), rango sargable sobre `recepcion.expediente.recibido_en` con límites ya convertidos a Lima, devuelve conteos por combinación de hechos (≤ 8 filas); el SQL **no calcula el estado**; el alcance `AREA` entra como semi-join con **las dos ramas** (`archivada_en IS NULL` / `IS NOT NULL`) según ADR-020; exporta el texto SQL para T013; T013 pasa

### Caso de uso de consulta

- [X] T019 [P] Escribir primero `BT/unit/reportes/consultar-reporte.test.ts` con un `LecturaDeConteos` falso y un `Reloj` falso: devuelve el `Reporte` con `generadoEn` del reloj, `periodo`, `alcance` y `filtros` ecos de la entrada, el aviso de estado actual (`avisoEstadoActual`, FR-007) y el filtro `estado` **solo de presentación** (la respuesta trae siempre los 4 estados y el total, F); el caso de uso no importa de otros módulos
- [X] T020 Implementar `B/reportes/application/consultar-reporte.use-case.ts` y completar `Alcance` según `data-model.md › Alcance` en `B/reportes/domain/alcance-tipos.ts` (solo el tipo; la función `alcanceDe` es de la Fase 2); T019 pasa

### Verificación de la Fase 1

- [X] T021 Verificación de la Fase 1 (Claude, sin Docker): `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit -- reportes arquitectura-007` y `npx prettier --check src/modules/reportes tests/unit/reportes tests/unit/shared/arquitectura-007.test.ts .dependency-cruiser.cjs`; criterio: T003, T006, T008, T010, T013 y T019 en verde, `depcruise` sin violaciones nuevas; anotar en `validacion.md` qué **no** se ejecutó (T014 a T017)
- [X] T022 [MANUAL] Verificación de la Fase 1 (Docker): `cd backend && npx jest --selectProjects integration -- reportes` (o `npm run test:integration -- reportes`); criterio: T014, T015, T016 y T017 en verde. **Si T017 o T008 fallan, se detiene todo**: el reporte y la consulta del ciudadano se contradicen (riesgo principal de ADR-018). Anotar resultado y fecha en `validacion.md`

**Punto de control de la Fase 1**: la matriz y la equivalencia con el seguimiento pasan. Sin esto no se sigue.

---

## Fase 2 — Alcance por rol en el servidor (US2, P1)

**Objetivo**: el servidor decide qué expedientes cuenta cada rol; la pantalla solo lo refleja.

**Prueba independiente**: con las 4 cuentas de rol y expedientes de áreas distintas, cada una obtiene
solo lo suyo por API, aunque manipule `areaId`, y el Administrador no obtiene ningún dato de expediente.

**Correspondencia**: H2-E1 a H2-E6 de la spec, FR-008 a FR-013, FR-015, SC-003, SC-004; ADR-021;
D5 y D6. **Aprobación D**: incluye al Administrador (sin filtro de área).

### Pruebas primero

- [X] T023 [P] [US2] Escribir primero `BT/unit/reportes/alcance.test.ts` para la función pura `alcanceDe(usuario, filtros)`: Operador → global, con `areaId` opcional que lo acota; Usuario de área y Dirección General → `AREA(areaId de la sesión)`; Administrador → global; `areaId` en la petición de cualquier rol distinto de Operador → error `FILTRO_NO_PERMITIDO` (400); un rol desconocido → denegado; el área de la sesión **no** se toma nunca de la petición
- [X] T024 [P] [US2] Escribir primero `BT/unit/reportes/filtros-esquema.test.ts` para el esquema de entrada (estricto): `periodo` obligatorio con `valor` coherente, `estado` opcional con los 4 valores, `areaId` uuid, campos desconocidos rechazados (400 `ENTRADA_INVALIDA`), `valor` fuera de 2000 a 2100 rechazado (FR-015, G)
- [X] T025 [P] [US2] Escribir primero `BT/integration/reportes/alcance-por-rol.test.ts`: expedientes sembrados con derivaciones origen/destino en áreas A y B, con una derivación archivada y otra no (las **dos ramas** de ADR-020), uno sin derivación y uno con varias derivaciones al mismo área; comprobar por API: Operador ve todo y puede filtrar por `areaId`; Usuario de área y Dirección ven solo los de su área y **ninguno ajeno** (SC-003); un expediente sin derivación solo lo cuentan Operador y Administrador; con varias derivaciones cuenta **una vez** (FR-012); `areaId` ajeno enviado por un Usuario de área → 400 `FILTRO_NO_PERMITIDO`; `areaId` inexistente enviado por el Operador → 404 `AREA_NO_ENCONTRADA`; área desactivada → aceptada
- [X] T026 [P] [US2] Escribir primero `BT/integration/reportes/administrador.test.ts`: el Administrador recibe solo conteos globales y su respuesta no contiene ningún campo de expediente (`additionalProperties:false`); `areaId` → 400; sigue sin poder abrir ningún expediente ni documento (SC-004)
- [X] T027 [P] [US2] Escribir primero `BT/contract/reportes.contract.test.ts` con Ajv contra `specs/007-reportes-minimos/contracts/openapi.yaml` (copiado a `backend/openapi/openapi.yaml` en T033): respuesta `Reporte` válida, sin ningún dato del administrado (FR-013), 400/401/403/404 con la forma de problema existente; patrón de `BT/contract/consulta-lista-blanca.contract.test.ts`

### Implementación

- [X] T028 [US2] Implementar `B/reportes/domain/alcance.ts` con `alcanceDe` según `data-model.md › Alcance` y ADR-021 (función pura, sin reloj ni base de datos); declarar el error `FILTRO_NO_PERMITIDO` (400) en `B/reportes/domain/` **reutilizando** la clase base de `shared/errores.ts` si el mapeo existente lo permite, o añadiéndolo a `backend/src/shared/errores.ts` y a `backend/src/shared/http/errores.middleware.ts` si no (decidir leyendo ambos archivos; es un cambio mínimo y aditivo); T023 pasa
- [X] T029 [P] [US2] Implementar el esquema de entrada con zod estricto en `B/reportes/presentation/reportes.schemas.ts` según `data-model.md › Periodo` y `data-model.md › Alcance`; T024 pasa
- [X] T030 [US2] Declarar el puerto `NombresDeAreas` (¿existe el área? → sí/no) en `B/reportes/domain/puertos.ts` y usarlo en `consultar-reporte.use-case.ts` para el 404 `AREA_NO_ENCONTRADA` del Operador (área desactivada se acepta); ajustar T019 con el caso
- [X] T031 [US2] Implementar `B/reportes/presentation/reportes.controller.ts`, `reportes.routes.ts` y `reportes.mapper.ts`: `GET /api/v1/reportes/expedientes`; roles permitidos Operador, Usuario de área, Dirección General y Administrador mediante el `requerirRol` **inyectado**; el controlador toma `usuarioActual` de `shared/http/sesion.ts` y arma el `Alcance` con `alcanceDe`; el mapper no incluye ningún campo de expediente
- [X] T032 [US2] Cablear en `backend/src/aplicacion.ts`: crear `crearModuloReportes({ pool, reloj, requerirRol, areas })` **al final** (`historial` e `institucion` existen en `DependenciasReportes` como **opcionales** desde ya y solo la Fase 4 los usa), después de `consulta`; `areas` es un adaptador sobre `administracion` (`obtener` del área) que **no** importa `administracion` desde `reportes`; montar la ruta después de `autenticacion` y `cambioContrasenaObligatorio`; exportar solo lo necesario en `B/reportes/index.ts`; `depcruise` en verde
- [X] T033 [US2] Fusionar en `backend/openapi/openapi.yaml` el camino `/reportes/expedientes` y los esquemas de `specs/007-reportes-minimos/contracts/openapi.yaml` (sin el camino del informe, que se añade en T061); validar que el YAML sigue parseando y que `npm run test:contract -- reportes` queda listo para T036

### Verificación de la Fase 2

- [X] T034 Verificación de la Fase 2 (Claude, sin Docker): `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit` y `npx prettier --check src/modules/reportes src/aplicacion.ts openapi tests/unit/reportes tests/integration/reportes tests/contract/reportes.contract.test.ts`; criterio: T023 y T024 en verde, **toda** la suite unitaria existente sin regresión, `depcruise` sin violaciones; anotar en `validacion.md` que T025 a T027 quedan sin ejecutar
- [X] T035 [MANUAL] Verificación de la Fase 2 (Docker): `cd backend && npm run test:integration -- reportes && npm run test:contract -- reportes`; criterio: T025, T026 y T027 en verde; probar a mano con `curl` o el cliente HTTP que un Usuario de área con `?areaId=<otra>` recibe 400 y que el Administrador no recibe ningún campo de expediente; anotar en `validacion.md`
- [X] T036 [MANUAL] Regresión de 001 a 005 tras tocar `aplicacion.ts`: `cd backend && npm run test:integration && npm run test:contract`; criterio: mismo resultado que la línea base de T002 (nada nuevo en rojo)

**Punto de control de la Fase 2**: la API ya es completa y segura para US1 y US2. Si falta tiempo, aquí se puede congelar.

---

## Fase 3 — Reporte en pantalla, rendimiento e índice (US1, P1)

**Objetivo**: la persona elige un periodo y ve los conteos por estado, con el aviso de «estado actual»;
el rendimiento está medido y la decisión del índice está tomada con evidencia.

**Prueba independiente**: con sesión de cada rol, abrir `/reportes`, elegir día, mes o año y ver total,
4 estados y pendientes que suman; sin datos, ceros.

**Correspondencia**: H1-E1 a H1-E6, FR-001, FR-003, FR-005, FR-007, FR-014, FR-016; SC-001, SC-006,
SC-008; D7 a D9; ADR-020.

### Frontend (pruebas primero)

- [X] T037 [P] [US1] Escribir primero `F/api/reportes.test.ts`: la función de cliente arma `GET /api/v1/reportes/expedientes` con `periodo`, `valor`, `estado` y `areaId` solo cuando corresponden, y traduce 400/403/404 al error de la aplicación; patrón de los demás clientes de `F/api/`
- [X] T038 [P] [US1] Escribir primero `F/paginas/reportes/Reporte.test.tsx` (componente): muestra total, 4 estados y «Pendientes»; **muestra siempre el aviso de estado actual** (FR-007); periodo sin datos → ceros y no error (FR-014); el selector de **área aparece solo para el Operador**; **no hay botón de PDF en esta fase** (es de T089); al elegir un estado **se siguen mostrando los cuatro estados y el total, con el elegido destacado** (decisión F); error del servidor → mensaje y no pantalla en blanco; accesible por teclado
- [X] T039 [US1] Implementar `F/api/reportes.ts` según `contracts/openapi.yaml › Reporte`; T037 pasa
- [X] T040 [US1] Implementar `F/paginas/reportes/Reporte.tsx`: selector de periodo (día, mes, año) con entrada validada (año 2000 a 2100), filtro de estado, selector de área solo para el Operador (lista de `GET /areas`, abierta a cualquier sesión), tabla con los cuatro estados y el total (el estado elegido se destaca, no oculta a los demás), «Pendientes», aviso de estado actual y `generadoEn`; expone una propiedad opcional `acciones` (vacía por defecto) donde la Fase 4 puede colgar su botón **sin editar este archivo**; T038 pasa completo
- [X] T041 [US1] Registrar la ruta `/reportes`: constante `RUTA_REPORTES` en `F/sesion/Guardas.tsx` y la ruta en `F/rutas.tsx`, con la guarda de sesión y de cambio de contraseña existentes; enlace «Reportes» en `F/componentes/Cabecera.tsx` visible para los cuatro roles
- [X] T042 [P] [US1] Escribir `e2e/reportes.spec.ts` (Playwright, patrón de `e2e/archivo.spec.ts`): los **cuatro roles** abren `/reportes`; el Operador filtra por área; el Usuario de área no ve el selector de área y solo ve lo suyo; el Administrador ve conteos globales; periodo sin datos → ceros; aparece el aviso de estado actual; **la parte del PDF va en `e2e/reportes-informe.spec.ts` (T065)**, no aquí

### Rendimiento e índice (D6, ADR-020)

- [X] T043 [P] [US1] Escribir `perf/precargar-reportes.sql` [PROPUESTA]: precarga **idempotente** (no hace nada si ya está) que inserta expedientes con código `PERF-2001-NNNNNN` y `recibido_en` **repartido en 24 meses** (y varios días por mes) con las 8 combinaciones de hechos y derivaciones en las áreas de `sembrar-perf`; **debe insertar con la fecha ya repartida** porque el disparador `expediente_protegido` rechaza todo `UPDATE` de `recibido_en`; **no modifica** `perf/precargar-derivacion.sql` ni `perf/precargar-respuestas.sql` (las precargas actuales concentran los ingresos y por eso no sirven para probar mes y año); mismo encabezado de uso y advertencia «solo para la base de rendimiento»
- [X] T044 [P] [US1] Escribir `BT/integration/reportes/reportes-plan-consulta.test.ts` (D6, ADR-020): `EXPLAIN` de la consulta de conteos con un volumen sembrado y el periodo de un día, un mes y un año; **registra** (no asume) si el plan usa búsqueda por índice sobre `recibido_en`; sirve de evidencia para T047. **Hoy el EXPLAIN es solo razonamiento sin verificar**
- [X] T045 [P] [US1] Escribir `perf/reportes.k6.js` (patrón de `perf/respuestas.k6.js` y `perf/comun.js`): 2 minutos, 20 usuarios virtuales (5 Operador, 10 Usuario de área, 3 Dirección, 2 Administrador), cada uno con día, mes y año sorteados dentro de los 24 meses precargados; sin PDF (el PDF cada ~20 s va en `perf/reportes-informe.k6.js`, T066, solo si hay Fase 4); umbrales **p95 ≤ 2000 ms, máximo < 5000 ms, 0 fallos**; lee las credenciales de `perf/credenciales.json`
- [X] T046 [MANUAL] [US1] Preparar la base de rendimiento y medir: levantar el sistema con `perf/.env.k6`, `cd backend && npm run sembrar-perf`, luego `docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 < perf/precargar-derivacion.sql`, `< perf/precargar-respuestas.sql` y `< perf/precargar-reportes.sql`; correr T044 (`npm run test:integration -- reportes-plan-consulta`) y `k6 run perf/reportes.k6.js`; guardar la salida en `specs/007-reportes-minimos/validacion.md › Rendimiento`
- [X] T047 [MANUAL] [US1] **Puerta del índice (aprobación C)**: con la salida de T046, decidir en `validacion.md › Decisión del índice`: **(a)** los umbrales se cumplen sin índice → **no se escribe ninguna migración** y se salta T048 y T049; **(b)** no se cumplen → se hacen T048 y T049. [PENDIENTE] la decisión depende de la medición real. **Regla de coordinación (G07)**: la Fase 5 de la 005 (T118 y T124 de su `tasks.md`) **no se empieza hasta que esta tarea quede cerrada**; su migración es la 013 si aquí se decide «sin índice» (a) y la 014 si se decide (b) (regla de numeración sin huecos, en «Reglas transversales», regla C). Esta tarea **no renumera nada de la 005**
- [ ] T048 **[OMITIDA: T047 = (a), sin índice; no se hizo, no hay migración]** [US1] **Solo si T047 = (b)**: escribir `backend/migrations/013_reportes-indices.sql` con el índice sobre `recepcion.expediente(recibido_en)` según `data-model.md` §7 y ADR-020 (sin tocar migraciones existentes) y su prueba `BT/integration/migraciones-reportes.test.ts` (patrón de `BT/integration/migraciones-archivo.test.ts`); **la 014 no se crea aquí**
- [ ] T049 **[OMITIDA: T047 = (a), sin índice; no se hizo, no hay migración]** [US1] **Solo si T048 se hizo (renumeración de la 005)**: en los **artefactos** de la 005 que reserven la `013_conformidad.sql` (p. ej. `specs/005-respuesta-consulta-archivo/tasks.md` T118 y T124 y las referencias en su `plan.md`/`data-model.md`) cambiar la reserva a `014_conformidad.sql`, según la decisión del 2026-12-12 y research D6; **es la única excepción a «no tocar la 005» y solo si T048 se hizo**; no se toca `spec.md` de la 005 ni ninguna migración; verificar con `grep -rn "013_conformidad" specs/ backend/` que no quedan referencias

### Verificación de la Fase 3

- [X] T050 Verificación de la Fase 3 (Claude, sin Docker): `cd frontend && npm run typecheck && npm run lint && npm test` y `cd ../backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit`; `npx prettier --check frontend/src/api/reportes.ts frontend/src/paginas/reportes frontend/src/rutas.tsx frontend/src/sesion/Guardas.tsx frontend/src/componentes/Cabecera.tsx e2e/reportes.spec.ts perf/reportes.k6.js`; criterio: T037 y T038 en verde (completos), sin regresión en el resto de `frontend`
- [X] T051 [MANUAL] Verificación de la Fase 3 (E2E y rendimiento): `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build`, `cd e2e && npx playwright test reportes.spec.ts` y `k6 run perf/reportes.k6.js` (T046); criterio: E2E en verde, k6 con p95 ≤ 2000 ms y 0 fallos; **probar a mano** con los cuatro roles en el navegador que el aviso de «estado actual» se ve y que un periodo sin datos muestra ceros

**Punto de control de la Fase 3 (MVP)**: US1 y US2 completas, medidas y con la decisión del índice tomada. **Todo lo que sigue es recortable.**

---

## Fase 4 — PDF y auditoría (US3, P2) — la última y recortable

**Objetivo**: el Operador descarga un informe PDF del reporte; cada entrega queda auditada **antes** de
generar el PDF; si no se puede auditar, no se entrega.

**Prueba independiente**: el Operador pide el informe, recibe un PDF con quién, cuándo, filtros, conteos,
aviso de estado actual y la leyenda de no firmado; existe un evento `REPORTE_EXPEDIENTES_GENERADO`; con
el historial caído la respuesta es 503 y no hay PDF; los demás roles reciben 403.

**Correspondencia**: H3-E1 a H3-E5, FR-017 a FR-021, SC-007; ADR-022; D10.

**Cómo recortar esta fase sin romper nada**: no se hace ninguna de T052 a T070 ni de T087 a T089, y se
omite T077 (SVG de la secuencia del PDF). Las Fases 1 a 3 no importan nada de lo que aquí se crea y
**todos los archivos de esta fase son nuevos**, salvo los «enganches» de la tabla siguiente. Cada enganche
es un bloque único y aditivo que se revierte sin tocar nada más; con la Fase 4 sin empezar no hay nada que
revertir (sin botón, sin ruta de informe, sin evento en uso). `DependenciasReportes.historial` e
`institucion` son opcionales desde la Fase 2 (T032), y la prueba de la pantalla (T038) no exige el botón.

| Archivo de las Fases 1 a 3 | Tarea | Cambio (único y aditivo) | Cómo se revierte |
|---|---|---|---|
| `backend/src/aplicacion.ts` | T063 | pasa `historial` (adaptador de `registrarEvento`) e `institucion` a `crearModuloReportes` | borrar ese bloque |
| `B/reportes/reportes.module.ts` | T063 | monta `crearRutasInforme` solo si recibe `historial` e `institucion` | borrar el bloque condicional |
| `backend/openapi/openapi.yaml` | T061 | añade el camino `/reportes/expedientes/informe` | borrar el camino |
| `F/rutas.tsx` | T064 | pasa `acciones={<BotonInforme />}` a `Reporte` | quitar la propiedad |

Quedan **aditivos y sin uso** si se recorta (no se revierten): `ACCIONES`/`TIPOS_ENTIDAD` en `evento.ts` (T053),
el error 503 (T055), `shared/pdf/win-ansi.ts` con su reexportación (T056) y la exportación de `INSTITUCION`
(T057). **No se editan** en esta fase: `reportes.controller.ts`, `reportes.routes.ts`, `Reporte.tsx`,
`Reporte.test.tsx`, `e2e/reportes.spec.ts`, `perf/reportes.k6.js` ni `reportes.contract.test.ts`: el informe
tiene sus archivos propios (`reportes.informe.controller.ts`, `reportes.informe.routes.ts`,
`informe/BotonInforme.tsx`, `e2e/reportes-informe.spec.ts`, `perf/reportes-informe.k6.js` y
`reportes-informe.contract.test.ts`).

### Auditoría y catálogo (pruebas primero)

- [X] T052 [P] [US3] Escribir primero `BT/unit/historial/evento-acciones-007.test.ts` (patrón de `BT/unit/historial/evento-acciones-005.test.ts`): `REPORTE_EXPEDIENTES_GENERADO` está en `ACCIONES`, `REPORTE` está en `TIPOS_ENTIDAD`, `validarNuevoEvento` acepta un evento `REPORTE` **sin id de entidad** y sigue rechazando los tipos no listados; no hay migración (no hay `CHECK` sobre `accion`/`entidad_tipo`); debe fallar mientras no se añadan
- [X] T053 [US3] Añadir `REPORTE_EXPEDIENTES_GENERADO` a `ACCIONES` y `REPORTE` a `TIPOS_ENTIDAD` en `backend/src/modules/historial/domain/evento.ts` (cambio aditivo; no se renombra nada); T052 pasa y `BT/unit/historial/catalogos-recepcion.test.ts` sigue en verde
- [X] T054 [P] [US3] Escribir primero `BT/unit/shared/errores-auditoria.test.ts`: el error `AUDITORIA_NO_DISPONIBLE` se mapea a **HTTP 503** con la forma de problema existente y sin filtrar el detalle interno
- [X] T055 [US3] Añadir el error `AUDITORIA_NO_DISPONIBLE` en `backend/src/shared/errores.ts` y su mapeo a 503 en `backend/src/shared/http/errores.middleware.ts` (hoy no hay clase 503: es cambio aditivo); T054 pasa y `BT/unit/shared` sigue en verde

### PDF (pruebas primero)

- [X] T056 [P] [US3] Mover `win-ansi.ts` a `backend/src/shared/pdf/win-ansi.ts` y dejar **re-exportación** en `B/recepcion/infrastructure/win-ansi.ts` para no romper `cargo-pdf.ts` ni `BT/unit/recepcion/win-ansi.test.ts` (que sigue importándolo por la ruta antigua); `shared/` no importa módulos; comprobar `depcruise` y `BT/unit/recepcion`
- [X] T057 [P] [US3] Exportar `INSTITUCION` desde `B/recepcion/index.ts` (hoy es `export const` solo en `recepcion.module.ts:61`) **para que `aplicacion.ts` la inyecte**; `reportes` no la importa (H); `depcruise` sin violaciones
- [X] T058 [P] [US3] Escribir primero `BT/unit/reportes/informe-lineas.test.ts` para la función pura de líneas del informe, según `data-model.md › DatosDelInforme`: incluye institución, **quién lo generó**, **fecha y hora de Lima**, periodo, alcance, filtros, total, los 4 estados y pendientes, el aviso de estado actual y la **leyenda de que no es un documento firmado digitalmente** (FR-017, FR-018); **no contiene** datos de ningún expediente ni del administrado (FR-013)
- [X] T059 [US3] Implementar `B/reportes/domain/informe-lineas.ts` y el puerto `GeneradorInformeReporte` en `B/reportes/domain/puertos.ts`; T058 pasa
- [X] T060 [P] [US3] Escribir primero `BT/unit/reportes/informe-pdf.test.ts`: el PDF generado es válido (cabecera `%PDF`), contiene los textos de las líneas (incluida la leyenda y los acentos vía `win-ansi`) y usa solo `@cantoo/pdf-lib` **sin dependencias nuevas** (FR-019; `package.json` sin cambios)

### Implementación

- [X] T061 [US3] Implementar `B/reportes/infrastructure/informe-pdf.ts` con `@cantoo/pdf-lib` (patrón de `B/recepcion/infrastructure/cargo-pdf.ts`); T060 pasa; y añadir a `backend/openapi/openapi.yaml` **solo** el camino `/reportes/expedientes/informe` desde `contracts/openapi.yaml` (200 PDF con `Cache-Control: no-store` y `Content-Disposition: attachment; filename="reporte-expedientes.pdf"`, 401, 403, 503); es un enganche reversible (ver la tabla del recorte) y no cambia los esquemas de T033
- [X] T087 [P] [US3] **OBLIGATORIA (E)** Escribir primero `BT/unit/reportes/generar-informe.use-case.test.ts` (corre sin Docker; **se ejecuta antes de T062**) con `LecturaDeConteos`, `RegistroHistorial` y `GeneradorInformeReporte` **falsos** que registran sus llamadas, y un `Reloj` falso: (1) el orden de llamadas es conteos → `registrar` → `generar`; (2) el evento lleva la acción `REPORTE_EXPEDIENTES_GENERADO`, entidad `REPORTE` sin id, el actor de la sesión y el detalle de `data-model.md` §6 (periodo, valor, estado, área, `formato: 'PDF'`, `generadoEn`); (3) **historial caído**: el `registrar` falso rechaza con un `Error('historial caído')` → el caso de uso lanza `AuditoriaNoDisponibleError` (T055) y el generador **no fue llamado ninguna vez**; (4) un usuario que no es Operador → denegado sin conteos, sin evento y sin generador; debe fallar mientras no exista el caso de uso
- [X] T062 [US3] Declarar el puerto `RegistroHistorial` en `B/reportes/domain/puertos.ts` (estructuralmente compatible con `historial.registrarEvento`) e implementar `B/reportes/application/generar-informe.use-case.ts`: **orden fijo** conteos → registrar `REPORTE_EXPEDIENTES_GENERADO` → generar PDF (patrón de `B/recepcion/application/generar-cargo.use-case.ts:46-61`); si el registro rechaza → `AuditoriaNoDisponibleError` (T055) y **no se genera ni se entrega** el PDF; solo el Operador (el caso de uso lo exige además de la ruta); T087 pasa
- [X] T088 [P] [US3] **OBLIGATORIA (E)** Escribir primero `BT/unit/reportes/informe-http.test.ts`, **prueba HTTP con piezas falsas, sin Docker** (**se ejecuta antes de T063**): `supertest` sobre un `express` mínimo que monta `crearRutasInforme` (de `reportes.informe.routes.ts`) con el caso de uso real armado con `LecturaDeConteos` falso, `RegistroHistorial` falso y `GeneradorInformeReporte` espía, el `errores.middleware` real y un `requerirRol` falso con el mismo contrato (403 si el rol no está en la lista). **Cómo se simula el historial caído**: el `registrar` falso es `async () => { throw new Error('historial caído') }` (variante: una promesa que nunca se resuelve con un temporizador corto, para el caso de tiempo agotado). Comprueba: (1) con el historial caído → **503** con `codigo` `AUDITORIA_NO_DISPONIBLE`, `Content-Type` `application/problem+json`, cuerpo sin `%PDF` y el generador espía con **cero llamadas**; (2) con el historial sano → 200 `application/pdf`, `Cache-Control: no-store` y `Content-Disposition: attachment; filename="reporte-expedientes.pdf"`; (3) Usuario de área, Dirección y Administrador → 403 sin llamadas al historial ni al generador; (4) `areaId` enviado por un no Operador → 400 y **sin** evento (los filtros se validan antes de registrar); debe fallar mientras no exista la ruta
- [X] T063 [US3] Implementar la ruta `GET /api/v1/reportes/expedientes/informe` en **archivos propios** `B/reportes/presentation/reportes.informe.controller.ts` y `reportes.informe.routes.ts` (exporta `crearRutasInforme(deps)`; patrón `enviarPdf` de `recepcion.controller.ts`), **solo Operador** (los demás → 403 `ACCESO_DENEGADO` vía `requerirRol`); **no edita** `reportes.controller.ts` ni `reportes.routes.ts`. Dos enganches reversibles (tabla del recorte): `B/reportes/reportes.module.ts` monta `crearRutasInforme` solo si recibe `historial` e `institucion`, y `backend/src/aplicacion.ts` pasa el `historial` (adaptador sobre `registrarEvento`) y la `institucion` (la constante exportada en T057); T088 pasa; `depcruise` en verde
- [X] T089 [P] [US3] Escribir primero `F/paginas/reportes/informe/BotonInforme.test.tsx` (componente; **se ejecuta antes de T064**): el botón «Descargar informe PDF» **solo aparece para el Operador**; al pulsarlo llama a la descarga con los filtros del reporte en pantalla; con un 503 muestra un mensaje claro y **no descarga nada**; es accesible por teclado
- [X] T064 [US3] Implementar `F/paginas/reportes/informe/BotonInforme.tsx` y `F/api/informe.ts` (descarga del PDF); enganche reversible de **una línea** en `F/rutas.tsx`: pasa `acciones={<BotonInforme />}` a `Reporte` (la propiedad existe desde T040); **no edita** `Reporte.tsx` ni `F/api/reportes.ts`; T089 pasa

### Pruebas de integración, contrato y E2E del PDF

- [X] T065 [P] [US3] Escribir `e2e/reportes-informe.spec.ts` (archivo propio; **no se edita** `e2e/reportes.spec.ts`): el Operador descarga el PDF; los demás roles no ven el botón y la ruta directa devuelve 403 **[verificada por el responsable, 2026-12-13: ver validacion.md › Fase 4]**
- [X] T066 [P] [US3] Escribir `perf/reportes-informe.k6.js` (archivo propio; **no se edita** `perf/reportes.k6.js`): un PDF cada ~20 s por el Operador mientras corre el escenario de `perf/reportes.k6.js`, con los mismos umbrales **[verificada por el responsable, 2026-12-13: ver validacion.md › Fase 4]**
- [X] T067 [P] [US3] **Complemento con Docker** de T087 y T088 (**no los sustituye**; lo corre el responsable con Docker) Escribir `BT/integration/reportes/informe-auditoria.test.ts` con la base real: (1) el Operador recibe un PDF y existe **exactamente un** evento `REPORTE_EXPEDIENTES_GENERADO` con tipo `REPORTE`, sin id, con el usuario y los filtros, y su secuencia es anterior a la entrega; (2) **con el historial caído de verdad** (una transacción de prueba que bloquea la tabla de eventos, o el `RegistroHistorial` del módulo reemplazado por uno que falla) la respuesta es **503 `AUDITORIA_NO_DISPONIBLE`** y **no se entrega PDF**; (3) usuario de área, Dirección y Administrador → 403 y **ningún** evento; (4) ver el reporte en pantalla **no** genera evento (FR-016); (5) cabeceras `no-store` y `attachment` **[verificada por el responsable con Docker, 2026-12-13]**
- [X] T068 [P] [US3] Escribir `BT/contract/reportes-informe.contract.test.ts` (archivo propio; **no se edita** `reportes.contract.test.ts`): el camino del informe (200 `application/pdf`, 401, 403, 503) **[verificada por el responsable con Docker, 2026-12-13]**

### Verificación de la Fase 4

- [X] T069 Verificación de la Fase 4 (Claude, sin Docker): `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit`, `cd ../frontend && npm run typecheck && npm run lint && npm test` y `npx prettier --check` sobre los archivos tocados; criterio: T052, T054, T058, T060, **T087, T088** y T089 en verde, `BT/unit/recepcion/win-ansi.test.ts` y `cargo-pdf` sin regresión, **sin dependencias nuevas** (`git diff --stat -- backend/package.json frontend/package.json` vacío); anotar en `validacion.md` que T067 y T068 quedan sin ejecutar
- [X] T070 [MANUAL] Verificación de la Fase 4 (Docker, E2E y k6): `cd backend && npm run test:integration -- informe-auditoria && npm run test:contract -- reportes`, luego `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build`, `cd e2e && npx playwright test reportes-informe.spec.ts` y `k6 run perf/reportes-informe.k6.js` junto con `perf/reportes.k6.js`; criterio: T067 y T068 en verde (complementan al 503 ya demostrado por T087 y T088), E2E en verde; **abrir a mano el PDF** y comprobar quién, cuándo, filtros, aviso y leyenda; correr `npm run test:integration` y `npm run test:contract` completos para descartar regresión por el cambio de `win-ansi`, `evento.ts` y `errores` **[verificada por el responsable, 2026-12-13: ver validacion.md › Fase 4]**

**Punto de control de la Fase 4**: PDF auditado y con el 503 comprobado por T087 y T088 (T067 lo confirma con Docker). Si no se llega, se corta aquí y la funcionalidad sigue completa para US1 y US2.

---

## Fase 5 — Documentación y validación

**Objetivo**: lo mínimo para defender la funcionalidad, y evidencia honesta de lo ejecutado y lo no
ejecutado. Solo se hacen los diagramas **necesarios para la defensa**. **T071 (C4 nivel 3) es obligatoria y no se recorta aunque se corte la Fase 4**: sin ella no se integra el PR.

### Documentación necesaria para la defensa

- [X] T071 [P] Actualizar `docs/04-modelo-c4/Nivel3-Diagrama-de-Componentes.md`: fila del componente **Reportes** (hoja; solo lectura; no importa de otros módulos) en la tabla de módulos y **la excepción a la regla 3** (lectura por SQL de cuatro tablas de otros módulos, su riesgo de acople no detectable por dependency-cruiser y las 5 mitigaciones de ADR-018); referencia a ADR-018 a ADR-022. **OBLIGATORIA: puerta antes del PR, no recortable** (constitución, principio VIII; plan «Seguimiento de complejidad»). Necesaria para la defensa (aprobación A) **[Hecha 2026-12-13: fila, relaciones, excepción a la regla 3 con su riesgo y las 5 mitigaciones, y referencia a ADR-018 a ADR-022; contrastada con el código de `reportes`. El formato no se comprobó con prettier (`docs/` está en `.prettierignore`).]**
- [X] T072 [P] Actualizar `docs/02-arquitectura-software/componentes-arquitectonicos.md` con la fila de **Reportes** (rutas, roles, puertos y las dependencias inyectadas: `Reloj`, `requerirRol`, `NombresDeAreas`, `RegistroHistorial`, `institucion`) **[Hecha 2026-12-13.]**
- [X] T073 [P] Actualizar `docs/03-diseño-de-software/diseño-interno-de-modulos.md` con el módulo `reportes`: capas, `alcanceDe`, `estado-reporte`, el flujo de consulta y el flujo del informe (conteos → evento → PDF); omitir el flujo del informe si la Fase 4 se cortó **[Hecha 2026-12-13: sección 8; incluye el flujo del informe porque la Fase 4 no se cortó.]**
- [X] T074 [P] Añadir a `docs/04-modelo-c4/Nivel4-Diagrama-de-Codigo.md` las clases nuevas (`Periodo`, `Alcance`, `Reporte`, `ConsultarReporte`, y `GenerarInforme` si hay Fase 4), coherentes con T073 **[Hecha 2026-12-13: sección 3.2 de `docs/04-modelo-c4/Nivel4-DiagramadeCodigo.md` (el archivo real se llama así, sin guion).]**
- [X] T075 [P] Añadir al `docs/01-analisis-de-sistema/` (o donde estén registrados RF34, RF35 y HU21) la trazabilidad de RF34, RF35 y HU21 a la 007, y dejar escritos los dos **[PENDIENTE] con el docente**: el significado de «atendidos» y los permisos del Administrador frente a la HU21 («Dirección u operador») **[Hecha 2026-12-13: trazabilidad en `03-requisitos-funcionales.md`; los dos [PENDIENTE] quedan escritos.]**
- [X] T076 [P] Revisar que `docs/01-analisis-de-sistema/07-decisiones-arquitectonicas.md` (ya con las filas ADR-018 a ADR-022 y su sección de estado, registrado el 2026-12-12) coincide con el estado final: si la decisión del índice (T047) fue «no hace falta», cambiar la nota correspondiente de ADR-020 a «medido: sin índice»; si la Fase 4 se cortó, marcar ADR-022 como «no implementada» **[Hecha 2026-12-13: ADR-020 «medido: sin índice»; ADR-022 queda como implementada.]**
- [ ] T077 [P] *(opcional; solo si hay tiempo y la defensa lo pide)* Regenerar `img/componentes-arquitectonicos.drawio.svg` con el componente Reportes y un diagrama de secuencia del informe (`img/secuencia-generar-informe-reporte.drawio.svg`); **omitir sin afectar nada** si falta tiempo **[OMITIDA por instrucción del responsable (opcional); no se hizo.]**

### Alineación de referencias del plan

- [X] T078 Alinear las referencias a tareas en `specs/007-reportes-minimos/plan.md`, `research.md` (D6) y `adr/ADR-020-rendimiento-de-conteos-por-periodo.md` con esta numeración: el componente C4 es **T071**, los demás documentos **T072 a T075** y la renumeración de la 005 es **T049**; `grep -n "T089\|T090\|T091\|T092" specs/007-reportes-minimos` no debe devolver nada **[Comprobado 2026-12-13: `plan.md`, `research.md` y `ADR-020` ya citan T071, T072 a T075 y T049 con esta numeración; no hubo que editar nada. El `grep` de T090 a T092 no devuelve nada; T089 aparece en `tasks.md` y `validacion.md` porque es una tarea real de la Fase 4.]**

### Validación y regresión

- [X] T079 Completar `specs/007-reportes-minimos/quickstart.md` solo si los comandos reales difieren de los escritos (rutas, nombres de pruebas, puertas); no reescribirlo **[Hecha 2026-12-13: solo el apartado 7 (precarga, k6 del informe, prueba del plan y puerta del índice ya decidida).]**
- [X] T080 Escribir `specs/007-reportes-minimos/validacion.md` con una tabla por criterio SC-001 a SC-008: prueba que lo cubre, **estado (ejecutada / no ejecutada / no comprobada)**, fecha y quién la corrió; sin declarar nada verificado sin salida de comando **[Hecha 2026-12-13: tabla SC-001 a SC-008 solo con lo ya registrado; SC-004 (pantalla) y SC-006 quedan marcados como parciales.]**
- [X] T081 Verificación de la Fase 5 y del conjunto (Claude, sin Docker): `cd backend && npm run typecheck && npm run lint && npm run depcruise && npm run test:unit`, `cd ../frontend && npm run typecheck && npm run lint && npm test`, `npx prettier --check specs/007-reportes-minimos docs backend/src frontend/src e2e perf`; criterio: todo en verde y `git status` sin archivos de la spec 005 modificados salvo lo permitido por T049 **[Hecha 2026-12-14, local, sin Docker/k6. Corrí yo en esta sesión: `npm run typecheck`, `lint`, `depcruise` y `test:unit` del backend (96 suites, 1360 pruebas, en verde); `typecheck`, `lint` y `test` del frontend (27 suites, 256 pruebas, en verde); y `npx prettier --check specs/007-reportes-minimos docs backend/src frontend/src e2e perf`, que pasa ("All matched files use Prettier code style!"). Para eso apliqué `prettier --write` a `perf/administracion.k6.js` (solo un salto de línea) y a `perf/subsanacion.k6.js` (solo reformateo de la llamada `http.post`, mismos tokens, aprobado por el responsable). No viene de evidencia de CI nada de lo exigido aquí. **Excepción anotada al criterio «sin archivos de la spec 005 modificados» (2026-12-14):** `git status` muestra `specs/005-respuesta-consulta-archivo/validacion.md` modificado. No es trabajo de la 007: es la nota deliberada del 14 de diciembre de 2026 sobre el rediseño de `tiempo-respuesta.test.ts` (T045 de la 005). T049 está omitida y no la ampara, así que se registra como excepción explícita y no como cumplimiento del criterio. Ese archivo se commitea aparte, con un mensaje de documentación de la 005, y no entra en el commit de la 007.]**
- [X] T082 [MANUAL] **Regresión completa** (Docker): `cd backend && npm run test:integration && npm run test:contract`, luego `docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build` y `cd e2e && npx playwright test`; criterio: igual o mejor que la línea base de T002; anotar el resultado en `validacion.md` **[Hecha 2026-12-14 con evidencia del CI #105, #111 y #113 (integración 81 suites y 695 pruebas; contrato 20 suites y 146; E2E 66 en #105), contra la línea base de T002 (491 y 101). No se corrió en local. Detalle en `validacion.md`.]**
- [X] T083 [MANUAL] **k6 final** sobre la base precargada: `k6 run perf/reportes.k6.js` (y, para descartar que la 007 degrade lo anterior, `k6 run perf/derivacion.k6.js` y `perf/consulta.k6.js`); criterio: p95 ≤ 2000 ms, máximo < 5000 ms, 0 fallos; guardar la salida **[Hecha 2026-12-13, noche, [MANUAL]: sobre la rama `004-observacion-subsanacion` (incluye `main` con la 007) en un laptop i5-1235U con k6 y stack en la misma máquina. `reportes` p95 53,31 ms, máximo 319,14 ms, 0 de 2370 fallos; `reportes-informe` p95 60,67 ms, 0 de 7; `derivacion` `sc008` p95 319,09 ms (005: 390,04), máximo global 1,53 s, 0 de 25 731; `consulta` p95 346,77 ms (005: 381,99), máximo 502,58 ms, 0 de 7232. Sin degradación. Detalle en `validacion.md` («T083 — k6 final»). Solo la derivación guardó archivo de salida; `reportes` e informe se solaparon (confirmado por el responsable: la segunda corrida se lanzó con menos de 1 minuto de diferencia; las dos duran 2 minutos; la hora exacta de inicio no se registró y el solape no se verifica en la salida de k6).]**
- [ ] T084 [MANUAL] **Prueba manual de defensa** con los cuatro roles (QS del [quickstart](quickstart.md)): periodo con datos y vacío, un ingreso a las 23:30, el Usuario de área con `areaId` ajeno (400), el Administrador sin datos de expediente, el PDF del Operador (si la Fase 4 está) y el 503 con el historial detenido; anotar fecha y resultado **[Sigue abierta, parcial (2026-12-14, `validacion.md` «T084»): hechos a mano los cuatro roles, periodo con datos y vacío, el PDF del Operador y el Administrador sin datos de expediente. Falta a mano el ingreso a las 23:30, el `areaId` ajeno (400) y el 503 con el historial detenido (los cubren pruebas de integración).]**
- [ ] T085 [MANUAL] Verificación final antes del congelamiento (martes 15 a las 12:00 [SUPUESTO]) y del plazo (martes 15 a las 23:00): CI en verde, sin secretos en el diff, `git diff --stat` revisado, **T071 cerrada (puerta obligatoria antes del PR: sin ella no se integra)**, y decidir **corte de la Fase 4** si T070 no está en verde a esa hora
- [ ] T086 Cerrar `validacion.md` con la lista de lo **no ejecutado** y de los [PENDIENTE] vigentes («atendidos», permisos del Administrador frente a la HU21, decisión del índice si aplicó); entregar al responsable **[ABIERTA: borrador escrito en `validacion.md` (T083 ya registrada); falta revisarlo tras T082, T084 y T085 y entregarlo al responsable.]**

---

## Trazabilidad campo a campo (`data-model.md`)

Esta tabla es la **cita explícita** de cada campo con restricciones del modelo a las tareas que lo
implementan; vale como cita de campo para esas tareas, que solo nombran la entidad. Las restricciones **no se
repiten** aquí: la definición canónica es la del modelo.

| Campo (`data-model.md › Entidad.campo`) | Ubicación | Tareas que lo implementan | Cita |
|---|---|---|---|
| `Periodo.tipo` | `data-model.md:L89` | T006, T007, T029 | esta tabla |
| `Periodo.valor` (año 2000 a 2100, aprobación G) | `data-model.md:L90` | T006, T007, T024, T029 | esta tabla; T006 repite el rango |
| `Periodo.desde`, `Periodo.hasta` | `data-model.md:L91` | T006, T007 | esta tabla |
| `Alcance.tipo` | `data-model.md:L97` | T020, T023, T028 | esta tabla |
| `Alcance.areaId` | `data-model.md:L98` | T012, T020, T023, T028 | esta tabla |
| `ConteoPorHechos.cantidad` (≥ 1) | `data-model.md:L102-103` | T009, T014, T018 | esta tabla |
| `Reporte.alcance` (con `areaNombre`) | `data-model.md:L110` | T030, T031 | esta tabla |
| `Reporte.estadoDestacado` | `data-model.md:L111` | T019, T038, T040 | esta tabla |
| `Reporte.total` | `data-model.md:L112` | T011 | T011 (directa) |
| `Reporte.porEstado` | `data-model.md:L113` | T009, T011 | T011 (directa) |
| `Reporte.pendientes` | `data-model.md:L114` | T011 | T011 (directa) |
| `Reporte.generadoEn` | `data-model.md:L115` | T019 | esta tabla |
| Evento: `accion`, `entidad.tipo`, `detalle` | `data-model.md:L128-134` (§6) | T052, T053, T062, T087, T067 | esta tabla |
| `DatosDelInforme` | `data-model.md:L120-124` | T058, T059 | esta tabla |

## Puntos que siguen abiertos

- **[PENDIENTE]** Significado de «atendidos» (FR-006): no se presenta ni se crea estado; se valida con el docente (T075).
- **[PENDIENTE]** Permisos del Administrador frente a la HU21 («Dirección u operador») (T075, T084).
- **[PENDIENTE]** Decisión del índice `013_reportes-indices.sql`: depende de la medición (T046, T047).
- **[SUPUESTO]** Congelamiento el martes 15 a las 12:00 (tomado de la 005).
- **[SUPUESTO]** No hay otra vía de escritura de `recibido_en` fuera de `src/`, `migrations/` y `tests/` (sin verificar; spec › Aclaraciones).
- **[PROPUESTA]** Prueba de lista cerrada de tablas (T013); precarga nueva `perf/precargar-reportes.sql` (T043).
- **Sin ejecutar**: ninguna prueba de integración, contrato, E2E ni k6 se ha corrido; el `EXPLAIN` de ADR-020 es razonamiento.

## Dependencias y orden de ejecución

- **Fase 1 → Fase 2 → Fase 3**: orden estricto. Dentro de cada fase, las pruebas preceden al código; las
  tareas **[P]** de una misma fase son archivos distintos.
- **Fase 3 → Fase 4**: la Fase 4 usa la ruta, el controlador y el cableado de las Fases 2 y 3, pero
  **nada de las Fases 1 a 3 depende de ella**.
- **T047 (puerta) → T048 → T049**: solo en ese orden y solo si la medición lo exige; **nunca** `014` sin `013`. **La Fase 5 de la 005 no se empieza hasta cerrar T047** (regla de coordinación, G07).
- **T087 → T062**, **T088 → T063** y **T089 → T064**: cada prueba va antes de su implementación.
- **T071 (C4 nivel 3)**: puerta obligatoria antes del PR; no depende de la Fase 4.
- **Fase 5** depende de lo que se haya hecho: T071 a T076 se ajustan a lo implementado.

```text
T001─T002 ─▶ T003─T004─T005 ─▶ [T006─T012] ─▶ [T013─T018] ─▶ T019─T020 ─▶ T021─T022   (Fase 1)
                                                                  │
                                           [T023─T027] ─▶ T028─T033 ─▶ T034─T036        (Fase 2)
                                                                  │
                  [T037─T042] ─▶ T039─T041     [T043─T045] ─▶ T046 ─▶ T047 ─▶ (T048─T049) ─▶ T050─T051   (Fase 3)
                                                                  │
                  [T052─T060] ─▶ T053,T055─T057,T059 ─▶ T061 ─▶ T087─T062 ─▶ T088─T063 ─▶ T089─T064 ─▶ [T065─T068] ─▶ T069─T070   (Fase 4, recortable)
                                                                  │
                                          [T071─T077] ─▶ T078─T086                                   (Fase 5)
```

### Oportunidades de paralelismo

- Fase 1: T003, T006, T008, T010, T013, T014, T015, T016, T017 y T019 (archivos de prueba distintos).
- Fase 2: T023 a T027 (pruebas) y luego T029 en paralelo con T028.
- Fase 3: T037, T038, T042, T043, T044 y T045 en paralelo; el frontend (T037 a T042) es independiente de la medición (T043 a T047).
- Fase 4: T052, T054, T056, T057, T058, T060, T087, T088 y T089 (cada una antes de su implementación); T065 a T068 en paralelo.
- Fase 5: T071 a T077 en paralelo.

## Estrategia de implementación

1. **MVP**: Fases 1 a 3 (US2 y US1, ambas P1). Entregable el lunes 14 si es posible.
2. **Incremento**: Fase 4 (US3, P2) el lunes 14 o la mañana del martes 15, **cortable** a las 12:00 del martes.
3. **Cierre**: Fase 5 el martes 15 por la tarde; la documentación mínima (T071) no depende de la Fase 4.
4. **Qué se corta primero si falta tiempo**: T077 (SVG) → toda la Fase 4 (T052 a T070, T087 a T089 y su parte de T073/T074/T076) → el resto **no se corta**: matriz (T008), seguimiento (T017), alcance (T025 y T026), el C4 (T071) y el 503 (T087 y T088, solo si la Fase 4 se hace).

## Resumen de tareas por fase

| Fase | Tareas | Rango | [MANUAL] | Claude |
|---|---|---|---|---|
| 1 Base y estado | 22 | T001 a T022 | 2 | 20 |
| 2 Alcance por rol (US2) | 14 | T023 a T036 | 2 | 12 |
| 3 Reporte en pantalla (US1) | 15 | T037 a T051 | 3 | 12 |
| 4 PDF y auditoría (US3) | 22 | T052 a T070 y T087 a T089 | 1 | 21 |
| 5 Documentación y validación | 16 | T071 a T086 | 4 | 12 |
| **Total** | **89** | T001 a T089 | **12** | **77** |

Condicionales dentro del total: T048 y T049 (solo si T047 = (b)); T077 (opcional).
