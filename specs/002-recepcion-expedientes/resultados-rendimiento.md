# Resultados de rendimiento (T111, SC-008 y SC-007)

**Estado**: SC-008 y SC-007 **medidos en el entorno de desarrollo** (2026-12-07) y cumplidos. Todo
queda **pendiente de repetir en el servidor del instituto**.

## Criterios

| Criterio | Qué se mide | Umbral |
|---|---|---|
| SC-008 (presentación) | 30 administrados presentando por la web durante 5 min: `http_req_duration{subida:no}` | p(95) ≤ 2000 ms, 0 % de errores |
| SC-008 (registro) | 30 operadores registrando en ventanilla durante 5 min: `http_req_duration{subida:no}` | p(95) ≤ 2000 ms, 0 % de errores |
| SC-007 | Llegada del cargo al correo: `enviado_en - creado_en` en `notificaciones.envio` | p(95) ≤ 5 min |

Las subidas de archivos llevan `subida:si` y SC-008 no las cuenta; las lecturas de Mailpit llevan
`subida:n/a` y quedan fuera del umbral (no son parte del sistema medido).

## Cómo ejecutarlas

Con el sistema levantado con los dos archivos de Compose y el entorno de k6:

```bash
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml \
  --env-file .env --env-file perf/.env.k6 up -d --build --wait
docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json

k6 run perf/inicio-sesion.k6.js
k6 run perf/administracion.k6.js
k6 run perf/presentacion-virtual.k6.js
k6 run perf/registro-presencial.k6.js
```

- `perf/credenciales.json` lo escribe `sembrar-perf` y **no se versiona**; los scripts no llevan
  credenciales.
- Los scripts de 002 registran, en su `setup()`, un tipo de trámite gratuito propio de la corrida.
- `presentacion-virtual.k6.js` lee el código de verificación de la API de Mailpit
  (`MAILPIT_API`, por defecto `http://127.0.0.1:8025/api/v1`; con k6 dentro de la red de Compose,
  `http://mailpit:8025/api/v1`).
- La CI los ejecuta en el disparo manual (`workflow_dispatch`) y publica los resúmenes como
  artefacto `evidencia-k6`.

Percentil 95 de llegada de los cargos (SC-007), después de las corridas:

```bash
docker compose exec -T postgres psql -U postgres -d mesa_partes -At -c \
  "SELECT count(*), round(percentile_cont(0.95) WITHIN GROUP
     (ORDER BY extract(epoch FROM enviado_en - creado_en))::numeric, 2) AS p95_segundos
     FROM notificaciones.envio WHERE plantilla = 'CARGO_RECEPCION' AND estado = 'ENVIADO'"
```

## Hallazgo: la cola de correo se atrasaba (corregido; **pendiente de repetir en el servidor del instituto**)

Corrida de humo de `presentacion-virtual.k6.js` con 30 usuarios virtuales, en el equipo de
desarrollo y con Mailpit (no es la medición de SC-008 ni de SC-007):

| Medida | Valor medido |
|---|---|
| Correos recibidos por Mailpit | 66 en 134 s (13:11:39 a 13:13:53): **~0,5 correos/s** |
| Pedidos que generaba la prueba | ~2 por segundo |
| Comprobación "el código llegó al correo" | fallaba (7/66) |
| Correos perdidos | ninguno |

**Causa**: el worker pedía un trabajo (`batchSize` 1) cada 2 s con concurrencia 1, así que enviaba
como máximo 0,5 correos/s aunque hubiera cola (research D7). **Corrección**:
`NOTIFICACIONES_CONCURRENCIA` (por defecto 3; **10** en `perf/.env.k6`).

**Después de la corrección**, en la corrida oficial de presentación virtual (ver "Resultados") pasó
el 100 % de las comprobaciones, incluida "el código llegó al correo". La tasa de envío del worker
**no se midió** por separado.

**PENDIENTE de repetir en el servidor del instituto**, con el valor de concurrencia que corresponda
al límite de envío de su cuenta SMTP: con un SMTP real el resultado dependerá además de lo que tarde
cada envío (una conexión por mensaje).

## Arreglo del script: subidas multipart (corregido)

Las subidas de los scripts de Recepción respondían **413** porque la petición llevaba
`Content-Type: application/json`. Ahora usan `subidaMultipart`
([`perf/recepcion-comun.js`](../../perf/recepcion-comun.js)), que no fija `Content-Type` para que
k6 envíe `multipart/form-data` con su `boundary`. Era un defecto del script, no del sistema.

## Resultados

**Fecha**: 2026-12-07 · **k6**: 2.4.0 · **Duración configurada**: 5 min, 30 usuarios virtuales

**Son mediciones de un entorno de desarrollo**, no del servidor del instituto:

| Entorno | Valor |
|---|---|
| Equipo | Laptop del desarrollador con Docker Desktop |
| Procesador | PENDIENTE |
| Memoria RAM | PENDIENTE |
| Disco | PENDIENTE |
| Sistema operativo | PENDIENTE |
| Recursos asignados a Docker Desktop | PENDIENTE |
| Origen de la carga | Una sola IP, con los límites públicos elevados (`perf/.env.k6`) |
| Correo | Mailpit |
| `NOTIFICACIONES_CONCURRENCIA` | 10 |

| Medida | Presentación virtual (SC-008) | Registro presencial (SC-008) |
|---|---|---|
| `http_req_duration{subida:no}` p(95) (umbral ≤ 2000 ms) | **194,19 ms** | **820,27 ms** |
| `http_req_failed` | 0 % (0 de 36 587) | 0 % (0 de 13 580) |
| Comprobaciones (*checks*) | 100 % (5322/5322) | 100 % (20 354/20 354) |
| Iteraciones completas | 760 | 6774 |
| Peticiones por segundo | 118 | 45 |
| Duración de la corrida | 5m10s | 5m01s |
| Resultado | Cumple | Cumple |

### Llegada del cargo al correo (SC-007)

Medida en la base de datos, sobre `notificaciones.envio` (plantilla `CARGO_RECEPCION`, estado
`ENVIADO`), en el mismo entorno de desarrollo (laptop, Mailpit, concurrencia 10):

| Medida | Valor |
|---|---|
| Cargos enviados | 870 |
| p(95) de demora (`enviado_en - creado_en`) | **11,17 s** (criterio: ≤ 300 s). Cumple |
| Envíos totales (códigos y cargos) | 1740, todos en estado `ENVIADO`: ninguno pendiente ni fallido |

- La base se recreó (`down -v`) después del cambio de concurrencia, así que **no incluye correos del
  periodo de atraso**.
- Incluye los cargos de la corrida oficial de presentación virtual (760 trámites) y los de las
  pruebas de humo posteriores al arreglo.
- `enviado_en` marca la entrega a Mailpit, no a un buzón real. **PENDIENTE de repetir en el
  servidor del instituto** con su SMTP.

Los scripts de 001 (inicio de sesión y administración) no forman parte de esta medición.

Las mediciones de 001 (p(95) de 407,64 ms y 56,96 ms, 0 % de errores) están en
[`resultados-rendimiento.md` de 001](../001-base-administracion/resultados-rendimiento.md).

## Riesgos a mirar al medir

- **El correlativo y el bloqueo del historial** serializan los registros; si el p(95) de
  `POST /recepcion/expedientes` se acerca al umbral, revisar primero esos pasos (plan, "Riesgos y
  mitigaciones").
- **Mailpit conserva como máximo 500 mensajes** (`MP_MAX_MESSAGES`): el script lee el código en
  menos de un segundo, así que no afecta, pero la consulta de llegada de cargos usa la base y no
  Mailpit.
- **Los límites públicos por IP se elevan** en `perf/.env.k6` (k6 sale de una sola IP); el de
  códigos por correo no, y cada iteración usa un correo distinto.
