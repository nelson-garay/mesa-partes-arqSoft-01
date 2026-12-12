# Resultados de rendimiento de la 005 (T106; SC-011)

**Estado**: **medido** (T106), con 30 usuarios concurrentes durante 5 minutos en cada escenario, por la
persona responsable. Las cifras son las que entregó k6; no se les atribuye ninguna causa que no se haya medido.

## Criterio

| Criterio | Qué se mide | Umbral |
|----------|-------------|--------|
| SC-011 | 30 usuarios del personal y 30 consultas del administrado a la vez, 5 min: `http_req_duration` de consulta, respuesta y archivo | p(95) ≤ 2000 ms y sin errores |
| D13 | El costo de Argon2id de la consulta no degrada la consulta | p(95) de los aciertos y de los fallos, por separado, ≤ 2000 ms |

## Alcance de `perf/consulta.k6.js`

`perf/.env.k6` pone `CONSULTA_ORIGEN_INTENTOS=100000` **solo para carga** (k6 sale de una sola IP). Por eso el k6
de la consulta **no mide la ruta de bloqueo por origen (429)**; tampoco la de bloqueo por código, porque los fallos
usan códigos inexistentes distintos. Mide el costo de la consulta con aciertos y con fallos (401), incluida la
verificación Argon2id. El bloqueo se verifica en las pruebas de integración (SC-005 y SC-006).

## Cómo se corre

```text
# Sistema levantado con perf/.env.k6; `sembrar-perf` hecho; opcional: la precarga de volumen
docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 < perf/precargar-derivacion.sql
docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 < perf/precargar-respuestas.sql
k6 run perf/consulta.k6.js
k6 run perf/respuestas.k6.js
```

## Entorno de la medición

| Dato | Valor |
|------|-------|
| Equipo | _por registrar_ |
| Precarga | _por registrar_ (la persona responsable la informará aparte; ver T105) |
| Duración y carga | 30 usuarios concurrentes, 5 minutos por escenario |

## Resultados de `perf/consulta.k6.js`

7456 iteraciones y 7519 peticiones.

| Medida | Resultado | Umbral |
|--------|-----------|--------|
| Umbrales de k6 | los 4 en ✓ | todos en ✓ |
| p95 de la consulta (aciertos y fallos) | **381,99 ms** | ≤ 2000 ms |
| p95 de los aciertos | 388,13 ms | ≤ 2000 ms |
| p95 de los fallos (código inexistente) | 374,41 ms | ≤ 2000 ms |
| `http_req_failed` | 0,00 % (0 de 7519) | 0 % |
| `checks` | 100 % (12743 de 12743) | 100 % |
| `esperado_401` | 2232 | informativo |

Alcance: este escenario **no mide el bloqueo por origen (429) ni por código** (ver «Alcance de
`perf/consulta.k6.js`»). Los aciertos y los fallos cuestan casi lo mismo (388,13 y 374,41 ms): la verificación
Argon2id se hace en ambos casos (D4), y el costo de D13 queda muy por debajo del umbral.

## Resultados de `perf/respuestas.k6.js`

7474 iteraciones y 20050 peticiones.

| Medida | Resultado | Umbral |
|--------|-----------|--------|
| Umbrales de k6 | los 5 en ✓ | todos en ✓ |
| p95 de `sc011:si` | **46,87 ms** | ≤ 2000 ms |
| p95 de responder | 243,04 ms | ≤ 2000 ms |
| p95 de archivar | 120,14 ms | ≤ 2000 ms |
| p95 de la vista de archivados | 44,89 ms | ≤ 2000 ms |
| `http_req_failed` | 0,00 % (0 de 20050) | 0 % |
| `checks` | 100 % (20050 de 20050) | 100 % |
| `esperado_409` | 18 | informativo |

Observación, sin causa atribuida: en la operación «archivados» el mínimo de la duración es `min=0s`. No se midió
a qué se debe y no se investigó.

Nota de lectura: el p95 de `sc011:si` (46,87 ms) queda por debajo del de responder (243,04 ms) y del de archivar
(120,14 ms). La etiqueta agrupa responder, archivar y la vista de archivados, así que su percentil depende de cuántas
peticiones de cada operación entran; esa distribución no se midió ni se reporta aquí.

## Comparación con la 003 (T100)

La re-ejecución de `perf/derivacion.k6.js` está en [validacion.md](validacion.md), «Resultado de T100».
