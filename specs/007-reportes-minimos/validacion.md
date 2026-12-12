# Validación: Reportes mínimos de expedientes (007)

Registro de lo que **se ejecutó de verdad** y de lo que **no**. Nada se declara verificado sin haberse
ejecutado. Fechas en hora de Lima.

## Línea base

**T001 — sin Docker, rama `007-reportes-minimos`, antes de tocar código** (2026-12-12).

| Comando | Resultado |
|---|---|
| `cd backend && npm run typecheck` | Sin errores |
| `cd backend && npm run lint` | Sin errores ni advertencias |
| `cd backend && npm run depcruise` | «no dependency violations found» (339 módulos, 1353 dependencias) |
| `cd backend && npm run test:unit` | 65 suites, **846 pruebas, todas en verde** |
| `cd frontend && npm test` | 17 suites, **183 pruebas, todas en verde** |

**Qué falla antes de tocar nada:** nada.

**T002 [MANUAL] — con Docker:** sin ejecutar (la hace el responsable). Pendiente anotar aquí las pruebas
que ya fallan por causas ajenas a la 007.

## Fase 1

### T021 — Verificación sin Docker (2026-12-12)

| Comando | Resultado |
|---|---|
| `npx prettier --write` sobre lo tocado | Aplicado a `src/modules/reportes`, `tests/unit/reportes`, `tests/integration/reportes`, `tests/unit/shared/arquitectura-007.test.ts` y `.dependency-cruiser.cjs` |
| `cd backend && npm run lint` | Sin errores (tras corregir una aserción innecesaria en `reporte.test.ts`) |
| `npx prettier --check` (mismas rutas) | «All matched files use Prettier code style!» |
| `cd backend && npm run typecheck` | Sin errores (incluye los 4 archivos de integración nuevos y `soporte.ts`) |
| `cd backend && npm run depcruise` | «no dependency violations found» (348 módulos, 1377 dependencias; la línea base era 339 y 1353) |
| `cd backend && npm run test:unit` (suite completa) | 71 suites, **1045 pruebas, todas en verde** (línea base: 65 y 846; diferencia: 6 suites y 199 pruebas nuevas) |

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

### T022 — Verificación con Docker [MANUAL]

Sin ejecutar. Pendiente anotar resultado y fecha.
