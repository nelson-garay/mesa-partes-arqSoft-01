# TDD en la funcionalidad 003: cierre y pulido (T159 a T164, T187 a T189)

**Fecha**: 2026-12-09 · **Alcance**: el bloque de cierre de
[`specs/003-derivacion-expedientes/tasks.md`](../../../specs/003-derivacion-expedientes/tasks.md).
Es un bloque de **documentación y verificación**: no se escribió ni se modificó código de
producción ni de pruebas, por lo que no hay ciclo de prueba roja y verde en esta fase.

## Qué se verificó (y lo ejecutó Claude, localmente, sin Docker)

| Comprobación | Resultado |
|---|---|
| Backend: `lint`, `prettier --check`, `typecheck` | Sin errores |
| Backend: `depcruise` | Sin violaciones (264 módulos, 1096 dependencias) |
| Backend: unitarias | 614/614 (47 archivos) |
| Frontend: `lint`, `prettier --check`, `typecheck` | Sin errores |
| Frontend: componentes | 153/153 (13 archivos) |
| E2E: `prettier --check` y `typecheck` | Sin errores |
| `npm audit` | Frontend 0 · E2E 0 · Backend **24 moderadas** (22 de desarrollo y 2 de producción, por `node-pg-migrate`), 0 altas. *Corrección:* antes decía "2 moderadas" |
| OpenAPI: las 12 rutas `/derivacion/*` entre las dos copias | Idénticas |

## Qué se registró con datos del desarrollador

- **k6, SC-008** (laptop, Docker Desktop, 30 usuarios, 5 min, 6 000 expedientes y 11 000
  derivaciones precargados): p(95) de las cuatro operaciones juntas 138 ms (umbral 2 000 ms), 0
  errores de 31 206 peticiones, 32 555 comprobaciones acertadas y 0 fallidas, 7 536 iteraciones.
  Los números se copiaron **tal como se recibieron**, en
  [`resultados-rendimiento.md`](../../../specs/003-derivacion-expedientes/resultados-rendimiento.md),
  y están marcados como **preliminares**.

## Qué quedó sin ejecutar y por qué

| Pendiente | Motivo | Quién |
|---|---|---|
| Integración, contrato y E2E de la 003 | Necesitan Docker; Claude no ejecuta Docker en este proyecto. **No se recibió ningún resultado** de la 003 | Desarrollador (T165) o revisión de la CI |
| Recorrido de los 25 escenarios del quickstart | Manual, con el sistema levantado | Desarrollador (T165) |
| SC-001 (10 derivaciones cronometradas) y SC-002 (prueba con personal básico) | Medición con personas | Desarrollador (T167) |
| k6 de la 003 y de la 002 en el servidor del instituto; datos del equipo de la medición | No hay acceso al servidor; los datos del equipo los pone el desarrollador | Desarrollador (T166) |
| Regenerar los tres diagramas `.drawio.svg` | Se hace fuera de Claude Code | Desarrollador (T168) |
| `gitleaks` y CI de la 003 | No ejecutados en esta pasada | Desarrollador |
| Historia 5 (derivación múltiple, T147 a T153) | Recortable; espera decisión | Responsable |
| README para TI (T158) | No estaba en el bloque pedido | Pendiente |

## Desviaciones y cosas a tener presentes

1. **Cobertura leída, no ejecutada.** Todas las tablas de [`validacion.md`](../../../specs/003-derivacion-expedientes/validacion.md)
   que citan pruebas de integración, contrato o E2E salen de **leer** esas pruebas y contrastarlas
   con la spec. Mientras no corran, ninguna de esas filas es una verificación.
2. **No se escribió código ni pruebas nuevas**, aunque el análisis propone algunas (FR-008, CSRF
   en una ruta de derivación, eventos sin datos personales) en
   [`003-analyze-pasada-3.md`](003-analyze-pasada-3.md). No se añadieron sin tu aprobación.
3. **Documentación contrastada con el código.** T159 y T160 corrigieron el diseño interno, el C4
   nivel 3 y 4 y los componentes arquitectónicos con lo que existe hoy (ficheros, puertos,
   `Acceso` con `voucher`, `DependenciasDerivacion`, la entidad inmutable). Los diagramas gráficos
   quedan atrás hasta T168.
4. **Escenario 21 con un resultado parcial.** Hoy cualquier operación con más de un destino se
   rechaza con `DERIVACION_MULTIPLE_NO_PERMITIDA`; el resto del escenario depende de la historia 5.
5. **`npm audit` del backend: 24 moderadas** (no solo 2, como decía este informe), de las cuales 2
   son de producción (`node-pg-migrate`). No son de la 003 y no se corrigieron: el arreglo automático
   degrada `testcontainers` con ruptura.
6. **Defecto del script k6** (`exec.vu.idInScenario` no existe) hallado en la primera corrida y
   corregido antes del cierre; consta en [`003-rendimiento-scripts.md`](003-rendimiento-scripts.md).

## Resultado

El bloque de documentación y verificación local está completo. La funcionalidad **no se da por
validada**: faltan las corridas con Docker, las mediciones con personas, la repetición del k6 en el
servidor del instituto y las decisiones del [análisis](003-analyze-pasada-3.md) y de los
[pendientes del instituto](003-pendientes-instituto.md).

## Corrida final automática (2026-12-09) y un desajuste que halló la base real

El desarrollador ejecutó en su laptop, con Docker y la rama completa, la integración, el contrato y
el E2E; todo quedó en verde. Cifras tal como se entregaron: **contrato 9 suites y 73 pruebas**;
integración y E2E, cifras **no entregadas** (`[N]`), y estado de la CI **no entregado**; se anotan
como `[PENDIENTE]` en [`validacion.md`](../../../specs/003-derivacion-expedientes/validacion.md).

**Caso: la prueba con base real encontró un desajuste que las unitarias no veían.** El primer intento
de integración falló en `seguridad.test.ts` ("eventos sin datos personales"): el evento
`INGRESO_REVISADO` tiene la clave `origen` y la lista de claves permitidas de la prueba no la
incluía. La versión unitaria de la misma prueba pasaba porque sus dobles no emiten `INGRESO_REVISADO`
(lo registra Recepción, no Derivación), así que solo la base real ejercitaba esa acción.

- **Diagnóstico:** el error estaba en la **lista de la prueba**, no en el código. `origen` vale
  siempre `'DERIVACION'` (fijo en `siFalta`, `marcar-revisado.use-case.ts`), es nuevo de la 003 y
  no contiene datos del administrado; `revisadoEn` es una fecha ISO.
- **Lo que la lista también omitía:** `revisadoEn` (y la forma de fecha ISO como valor permitido) y,
  en `ACCESO_DENEGADO`, `documentoId` y `operacionId`, que solo aparecen según la ruta que deniega.
- **Corrección:** solo de la prueba (integración y unitaria), con un comentario con la razón. La
  corrida siguiente quedó en verde.
- **Lección:** una lista cerrada de claves se escribe leyendo **todos** los puntos que registran el
  evento, también los de otros módulos, no solo los de Derivación.

