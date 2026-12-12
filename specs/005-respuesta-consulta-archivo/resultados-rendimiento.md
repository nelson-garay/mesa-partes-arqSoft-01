# Resultados de rendimiento de la 005 (T106; SC-011)

**Estado**: **por registrar.** Los escenarios (`perf/consulta.k6.js` y `perf/respuestas.k6.js`) están escritos y
**no se han ejecutado**. Este archivo no contiene ninguna cifra medida; la persona responsable las completa
con lo que entregue k6.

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
| Precarga | _por registrar_ |
| Fecha | _por registrar_ |

## Resultados de `perf/consulta.k6.js`

| Medida | Resultado | Umbral |
|--------|-----------|--------|
| Umbrales de k6 | _por registrar_ | todos en ✓ |
| p95 de la consulta (aciertos y fallos) | _por registrar_ | ≤ 2000 ms |
| p95 de los aciertos | _por registrar_ | ≤ 2000 ms |
| p95 de los fallos (código inexistente) | _por registrar_ | ≤ 2000 ms |
| `http_req_failed` | _por registrar_ | 0 % |
| `checks` | _por registrar_ | 100 % |
| `esperado_401` | _por registrar_ | informativo |

## Resultados de `perf/respuestas.k6.js`

| Medida | Resultado | Umbral |
|--------|-----------|--------|
| Umbrales de k6 | _por registrar_ | todos en ✓ |
| p95 de `sc011:si` | _por registrar_ | ≤ 2000 ms |
| p95 de responder | _por registrar_ | ≤ 2000 ms |
| p95 de archivar | _por registrar_ | ≤ 2000 ms |
| p95 de la vista de archivados | _por registrar_ | ≤ 2000 ms |
| `http_req_failed` | _por registrar_ | 0 % |
| `checks` | _por registrar_ | 100 % |
| `esperado_409` | _por registrar_ | informativo |

## Comparación con la 003 (T100)

La re-ejecución de `perf/derivacion.k6.js` está en [validacion.md](validacion.md), «Resultado de T100».
