# Resultados de rendimiento de la 003 (T154 a T157, T186; SC-008)

**Estado**: SC-008 **medido en el entorno de desarrollo y cumplido, de forma preliminar**
(registrado el 2026-12-09). **PENDIENTE** repetirlo en el servidor del instituto (T166). Los
datos del equipo y la repetición con la 001 y la 002 los completa el desarrollador.

## Criterio

| Criterio | Qué se mide | Umbral |
|---|---|---|
| SC-008 | 30 usuarios a la vez durante 5 min con bandeja, derivación, recepción y devolución: `http_req_duration` por operación y de las cuatro juntas | p(95) ≤ 2000 ms y sin errores |

## Entorno de la medición (lo que consta)

- Laptop del desarrollador, con Docker Desktop y Mailpit; **límites de frecuencia elevados** (los
  de pruebas) para que el límite de inicios de sesión no distorsione la carga.
- 30 usuarios a la vez, 5 minutos.
- Precarga con `perf/precargar-derivacion.sql`: **6 000 expedientes y 11 000 derivaciones, sin
  eventos de historial**.
- Script: `perf/derivacion.k6.js` (con la corrección de `exec.vu.idInTest`; ver
  [el informe de los scripts](../../docs/05-evidencias/reportes/003-rendimiento-scripts.md)).

## Resultados (tal como los entregó el desarrollador)

| Operación | p(95) | Umbral |
|---|---|---|
| Bandeja | 175 ms | 2000 ms |
| Derivación | 69 ms | 2000 ms |
| Recepción | 81 ms | 2000 ms |
| Devolución | 109 ms | 2000 ms |
| Las cuatro juntas | 138 ms | 2000 ms |

| Medida | Valor |
|---|---|
| Errores | 0 de 31 206 peticiones |
| Comprobaciones (`checks`) | 32 555 acertadas, 0 fallidas |
| Iteraciones | 7 536 (unas 25 por segundo) |
| Respuestas 403 **esperadas** (voucher de un área de conocimiento, QS-25) | 1 349; no cuentan como error (etiqueta `esperado:403`) |
| Respuestas 409 **esperadas** (carrera entre usuarios sobre la misma derivación) | 1 008; no cuentan como error |

**Lectura.** El p(95) de las cuatro operaciones juntas (138 ms) queda unas 14 veces por debajo
del umbral. Los 403 y 409 son parte del escenario: el 403 del voucher confirma que el área de
conocimiento no lo descarga, y el 409 es la segunda de dos personas que actúan a la vez.

**Alcance y límites de esta medición** (sin interpretarlas de más):

- Es **preliminar**: un solo equipo de desarrollo, con límites elevados y sin servidor del
  instituto. No sirve como garantía para el entorno de producción.
- La precarga **no tiene eventos de historial**, así que no mide el costo de escribir sobre un
  historial ya grande.

## Defecto del script hallado en la primera corrida

`exec.vu.idInScenario` no existe en la API de k6 (solo están `idInInstance`, `idInTest`,
`iterationInInstance` e `iterationInScenario`). Se halló en la primera corrida, ya está corregido
y quedó registrado en el informe de los scripts. Los resultados de arriba son de la corrida con
el script corregido.

## Pendiente

- [ ] **[PENDIENTE]** Datos del equipo de la medición: procesador, memoria, disco y versión de
      Docker Desktop (los pone el desarrollador).
- [ ] **[PENDIENTE]** Repetir `perf/derivacion.k6.js` en el servidor del instituto.
- [ ] **[PENDIENTE]** Repetir los k6 de la 001 y la 002 con el flujo nuevo (T166), y anotarlos en
      sus propios `resultados-rendimiento.md`.
- [ ] **[PENDIENTE]** Valorar una corrida con el historial ya poblado (miles de eventos).

## Cómo repetirlo

Las órdenes exactas, con su preparación y duración, están en [quickstart.md](quickstart.md), §5
(Rendimiento). `perf/credenciales.json` lo escribe `sembrar-perf` y **no se versiona**.
