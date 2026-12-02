# Resultados de rendimiento (T129, SC-007)

**Fecha**: 2026-12-02 · **Criterio**: SC-007, el 95 % de las respuestas en 2 s o menos con 0 %
de errores (AC06 pide 3 s o menos con 30 usuarios simultáneos: el umbral de la spec es más
estricto).

## Entorno

| Elemento | Valor |
|---|---|
| Sistema | Docker Compose completo: Caddy (HTTPS), backend, frontend, PostgreSQL 18 y Redis 8, con `perf/.env.k6` (`RATE_LIMIT_SESION=100000`, `PERF_SIEMBRA=1`) |
| Hash de contraseñas | Argon2id con los valores de producción: `ARGON2_MEMORIA_KIB=19456`, `ARGON2_ITERACIONES=2` |
| Equipo | Docker Desktop (Windows 11) con 12 CPU y 7,6 GiB de memoria; k6 en un contenedor dentro de la red de Caddy (entra por HTTPS como un navegador) |
| k6 | `grafana/k6:latest`, scripts [perf/inicio-sesion.k6.js](../../perf/inicio-sesion.k6.js) y [perf/administracion.k6.js](../../perf/administracion.k6.js) |
| Datos | `sembrar-perf` (T127): 30 operadores y 5 administradores de prueba en el área inicial; la base ya tenía los datos de la suite end-to-end |

Cada usuario virtual espera 1 s entre iteraciones (el tiempo de "lectura" de una persona), así
que la carga equivale a 30 y 5 personas trabajando sin pausas largas.

## Resultados

| Prueba | Carga | Peticiones | p(95) | p(90) | Mediana | Máximo | Errores | SC-007 |
|---|---|---|---|---|---|---|---|---|
| Inicio de sesión ([T128](../../perf/inicio-sesion.k6.js)): iniciar, consultar y cerrar sesión | 30 usuarios, 5 min | 19 794 (66/s) | **407,64 ms** | 288,24 ms | 58,54 ms | 1,74 s | **0 %** | ✅ `p(95)<2000` |
| Administración ([T138](../../perf/administracion.k6.js)): crear y editar usuarios (con `If-Match`) y áreas | 5 administradores, 5 min | 5 525 (18/s) | **56,96 ms** | 50,11 ms | 13,94 ms | 356,09 ms | **0 %** | ✅ `p(95)<=2000` |

En ambas pruebas, el 100 % de las comprobaciones (estado esperado de cada respuesta) pasó:
19 794 de 19 794 y 5 525 de 5 525.

### Recursos (pico, muestreo cada 13 s con `docker stats`)

| Prueba | Backend: memoria | Backend: CPU | PostgreSQL: memoria | PostgreSQL: CPU |
|---|---|---|---|---|
| Inicio de sesión | 246,7 MiB | 329 % (≈ 3,3 núcleos) | 115,8 MiB | 40 % |
| Administración | 234,4 MiB | 112 % | 83,1 MiB | 13 % |

El costo principal es Argon2id: cada inicio de sesión calcula un hash de 19 MiB y 2 iteraciones
(research D1). Con 30 personas a la vez, el p(95) queda en 0,4 s, cinco veces por debajo del
umbral, así que **no hace falta revisar los parámetros de Argon2 ni el bloqueo del historial**
(plan, "Riesgos y mitigaciones").

### Integridad después de la carga

Las dos pruebas registraron miles de eventos en paralelo, todos bajo el bloqueo consultivo de la
secuencia (research D3). Al terminar:

- El ancla tenía 18 844 líneas para 18 844 eventos.
- Una verificación a pedido respondió **CORRECTA** con 18 845 eventos verificados, en 746 ms.

## Observaciones

- **Una corrida de administración falló, por un defecto del script.** La primera corrida de
  `administracion.k6.js` dio 99 % de errores (401). k6 vacía las cookies de cada usuario virtual
  al empezar cada iteración, así que la sesión iniciada una sola vez se perdía. Se corrigió con
  `noCookiesReset: true` y se repitió: los resultados de la tabla son los de la corrida
  corregida.
- **Las cifras son del equipo de desarrollo.** El servidor del instituto puede tener menos
  núcleos. Con 4 núcleos, el inicio de sesión sería el primero en notarlo, por el costo de
  Argon2id. Conviene repetir la prueba allí antes de la puesta en marcha (ver el quickstart,
  "Rendimiento con k6").
