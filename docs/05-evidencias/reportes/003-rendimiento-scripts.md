# Scripts de rendimiento de la 003 (T154 a T157 y T186)

**Fecha**: 2026-12-09 · **Estado**: escritos, **no ejecutados** (ni k6 ni Docker ni la precarga SQL).

## Qué mide y con qué umbral

SC-008: *«con 30 usuarios a la vez, el 95 % de las respuestas de bandeja, derivación, recepción y
devolución llega en 2 segundos o menos y sin errores»*. Umbral: **p(95) ≤ 2000 ms** sobre las
peticiones de esas cuatro operaciones (etiqueta `sc008:si`, y cada una por separado con
`operacion:…`) y **0 % de errores** (`http_req_failed` y `checks`). Es el mismo número y la misma
forma que los k6 de la 002. Registrar el ingreso, subir su PDF, el detalle y las descargas del
voucher no entran en el p(95) (`sc008:no`) pero sí en el 0 % de errores.

## Qué se hizo

- **T154**: `sembrar-perf` crea además 15 usuarios `perf.area.<corrida>.NN` y 5 `perf.dir.<corrida>.NN`,
  cada grupo en un área nueva (`Perf atención <corrida>`, `Perf Dirección <corrida>`) con su
  `AREA_CREADA` (actor SISTEMA). Los operadores son los 30 que ya sembraba (la prueba usa 10). Sin
  pedir los grupos nuevos no crea nada de más. Las áreas hacen falta porque Mesa de Partes no puede
  derivar a su propia área. 3 pruebas unitarias nuevas (rojas antes del código).
- **T155**: `perf/precargar-derivacion.sql` carga 6 000 expedientes y 11 000 derivaciones (cadenas,
  devoluciones y sueltas, ver su encabezado), solo por SQL como `postgres` y **sin eventos**. Respeta
  los disparadores (cada derivación nace pendiente y cambia de estado por transiciones válidas). No
  se repite si ya está cargada.
- **T156 y T186**: `perf/derivacion.k6.js`, tres escenarios simultáneos: 10 operadores (bandeja,
  confirmar devolución, registrar, preparar y derivar), 15 usuarios de área (bandeja, confirmar,
  detalle, devolver, voucher de atención → 200) y 5 de Dirección (bandeja, detalle sin voucher,
  voucher de un expediente solo de conocimiento → 403 `VOUCHER_SOLO_ATENCION`). `setup()` deja
  dos expedientes con voucher, uno por finalidad, vigentes toda la prueba.
- **T157**: en el job `rendimiento` de `ci.yml`, la precarga y el k6 van **después** de los k6 de
  la 002 para no cambiar su base.
- `perf/recepcion-comun.js` (de la 002): se agregó `crearTipoConCosto`; `crearTipoGratuito` hace lo
  mismo que antes (el costo pasó a ser un parámetro interno). No cambia ningún script de la 002.
- No hay variables de entorno nuevas: no se tocó `.env.example` ni `docker-compose.yml`.

## Decisiones y límites

- **«Sobre expedientes propios» (T156)**: los usuarios de área comparten una bandeja, así que dos
  pueden confirmar la misma derivación; el perdedor recibe un 409 esperado (contador `esperado_409`,
  fuera del 0 % de errores). Se reparte la elección por usuario para que choquen poco, y los
  expedientes del voucher nunca se tocan. Si prefiere cero carreras, habría que asignar áreas por
  usuario.
- **Los 409 y el 403 «aparte»**: k6 no permite etiquetar una respuesta después de recibirla, así
  que se declaran como estados esperados por petición y se cuentan con `esperado_409` y
  `esperado_403_voucher`; la petición del voucher de conocimiento lleva además `esperado:403`.
- **No verificado**: los scripts y el SQL no se ejecutaron. Se comprobó la sintaxis del JavaScript.
  Los nombres de campos de las respuestas (`id`, `expedienteId`, `esDevolucion`, `estado`,
  `documentos[].clase`) salen de `openapi.yaml` y de las pruebas de integración; si alguno difiere,
  el `check` lo mostrará en la primera corrida.
- La base de rendimiento tiene filas sin evento: **no** se evalúan en ella la integridad del
  historial ni SC-005.
- T166 (ejecutar y anotar p95 y errores) sigue siendo manual.

## Defecto hallado en la primera corrida real (2026-12-09)

- **Qué**: `perf/derivacion.k6.js` usaba `exec.vu.idInScenario`, que **no existe** en k6 (`exec.vu`
  solo tiene `idInInstance`, `idInTest`, `iterationInInstance` e `iterationInScenario`). Valía
  `undefined`, `(undefined - 1) % n` daba `NaN` y `lista[NaN]` devolvía `undefined`: el inicio de
  sesión fallaba con «Cannot read property 'nombreUsuario' of undefined».
- **Por qué no se vio antes**: los scripts se escribieron sin poder ejecutar k6, y `node --check` solo
  comprueba la sintaxis, no las propiedades de la API.
- **Corrección**: las tres apariciones (cuenta de cada VU y el reparto de devoluciones y de
  derivaciones pendientes) usan ahora `exec.vu.idInTest`. Consecuencia: dos VU del mismo escenario
  podrían compartir cuenta (inocuo: cada VU tiene su cookie jar y el 409 por carrera está
  contemplado).
- **Revisión del resto de `perf/`**: los demás scripts (002 y `recepcion-comun.js`) solo usan
  `exec.vu.idInTest` y `exec.vu.iterationInScenario`, que existen. No se encontró otra propiedad
  inexistente.
