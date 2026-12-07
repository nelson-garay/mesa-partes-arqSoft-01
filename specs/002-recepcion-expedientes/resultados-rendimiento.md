# Resultados de rendimiento (T111, SC-008 y SC-007)

**Estado**: **PENDIENTE DE EJECUCIÓN.** Los cuatro scripts existen y están en el job `rendimiento`
de la CI, pero **no se han ejecutado todavía**: esta fase se preparó sin levantar Docker en la
máquina de desarrollo y `k6` no está instalado en ella. Este documento fija el método y deja las
tablas por completar; **no contiene mediciones**. La tarea T111 sigue abierta hasta llenarlas.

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

## Resultados

**Fecha de la corrida**: PENDIENTE · **Equipo**: PENDIENTE

| Prueba | Carga | Peticiones | p(95) sin subida | Errores | Umbral |
|---|---|---|---|---|---|
| Inicio de sesión (001) | 30 usuarios, 5 min | PENDIENTE | PENDIENTE | PENDIENTE | ≤ 2000 ms |
| Administración (001) | 5 administradores, 5 min | PENDIENTE | PENDIENTE | PENDIENTE | ≤ 2000 ms |
| Presentación virtual | 30 usuarios, 5 min | PENDIENTE | PENDIENTE | PENDIENTE | ≤ 2000 ms |
| Registro presencial | 30 operadores, 5 min | PENDIENTE | PENDIENTE | PENDIENTE | ≤ 2000 ms |

| Medida | Valor |
|---|---|
| Cargos enviados en la corrida | PENDIENTE |
| p(95) de llegada del cargo (SC-007, ≤ 300 s) | PENDIENTE |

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
