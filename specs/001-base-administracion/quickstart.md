# Guía de validación: Base y administración del sistema

Guía para comprobar de punta a punta que la funcionalidad cumple la [spec](spec.md). Los
endpoints están en [contracts/openapi.yaml](contracts/openapi.yaml) y las tablas en
[data-model.md](data-model.md).

## Requisitos previos

- Docker Engine con Docker Compose v2.
- Node.js 26 LTS (solo para ejecutar las pruebas fuera de los contenedores).
- Un archivo `.env` creado a partir de `.env.example`, con contraseñas propias para
  `POSTGRES_PASSWORD`, `DB_APP_PASSWORD` y `DB_MIGRADOR_PASSWORD`. **Nunca** se versiona.

## 1. Levantar el sistema

```bash
cp .env.example .env            # completar los secretos
docker compose up -d --build    # postgres, redis, backend (migra al arrancar), frontend, caddy
docker compose ps               # todos en estado "healthy"
docker compose exec backend npm run crear-admin-inicial
#   pide: nombre de usuario, nombre completo, área inicial (p. ej., "Tecnologías de la Información")
#   y una contraseña inicial de 15 caracteres o más
```

**Resultado esperado**: `https://localhost` muestra la pantalla de inicio de sesión (con el
certificado local de Caddy). En el historial existen los eventos `AREA_CREADA` y
`USUARIO_CREADO` con el actor `SISTEMA`.

## 2. Escenarios manuales (uno por historia)

La columna "Spec" usa la forma **Hn-Ek**: historia *n*, escenario de aceptación *k*.

| # | Pasos | Resultado esperado | Spec |
|---|---|---|---|
| 1 | Iniciar sesión con el administrador inicial | Pide cambiar la contraseña; otras pantallas responden 403 `CAMBIO_CONTRASENA_REQUERIDO` | H1-E7, FR-032 |
| 2 | Intentar como nueva contraseña una de 14 caracteres y luego `hierropozo2026hierropozo` | Rechazos con los motivos `MUY_CORTA` y `BLOQUEADA` | H1-E8, H1-E9, FR-033 |
| 3 | Cambiarla por una frase válida de 15 caracteres o más, con espacios y tildes | Se acepta; se registra `CONTRASENA_CAMBIADA` sin la contraseña | FR-033 |
| 4 | Crear el área "Mesa de Partes" y luego "mesa de partes " | La segunda responde 409 por nombre duplicado | H4-E1, H4-E2 |
| 5 | Crear el usuario `operador1` (Operador de Mesa de Partes, Mesa de Partes) | 201; el usuario debe cambiar su contraseña | H3-E1 |
| 6 | Con `operador1`, abrir `/administracion/usuarios` | 403 y evento `ACCESO_DENEGADO` | H3-E6, FR-015 |
| 7 | Fallar 5 veces el inicio de sesión de `operador1`; intentar con la contraseña correcta | Mismo mensaje en todos los intentos; bloqueado 15 minutos; eventos `INICIO_SESION_FALLIDO` × 5 y `CUENTA_BLOQUEADA` | FR-006, FR-007 |
| 8 | Con `operador1` conectado en otro navegador, desactivarlo | Su siguiente petición responde 401; ya no puede iniciar sesión | H3-E4, FR-008 |
| 9 | Desactivar el área "Mesa de Partes" con usuarios activos | 409 con la cantidad de usuarios activos y de tipos de trámite activos que la usan, sin nombres; `GET /usuarios?areaId=` los muestra y registra `USUARIOS_CONSULTADOS` | H4-E4, FR-020, FR-035 |
| 10 | Registrar un tipo de trámite sin requisitos y gratuito; luego cambiar su costo | Versión 1 sin requisitos; la versión 2 rige desde ahora; `GET /condiciones?vigenteEn=<antes>` devuelve la versión 1 | H5-E1, H5-E3, FR-023 |
| 11 | Desactivar el tipo; consultar `/tipos-tramite/ofrecibles` | Ya no aparece | H5-E4, FR-025 |
| 12 | Abrir el mismo usuario en dos pestañas y guardar cambios en ambas | La segunda responde 412 `REGISTRO_MODIFICADO` | research D6 |
| 13 | Intentar desactivar al único administrador | 409 | FR-016 |
| 14 | `POST /api/v1/historial/verificaciones` | 202; luego `GET` responde `CORRECTA` | FR-029 |
| 15 | Alterar un evento como superusuario de PostgreSQL (con el disparador desactivado) y verificar | `ALTERADA` con la secuencia afectada; el siguiente inicio de sesión del administrador muestra la alerta | H2-E4, SC-002 |

## 3. Pruebas automáticas

```bash
cd backend
npm run typecheck && npm run lint && npm run depcruise   # tipos, estilo y reglas de dependencia
npm run test:unit                                        # reglas del dominio (sin BD)
npm run test:integration                                 # PostgreSQL y Redis reales (Testcontainers)
npm run test:contract                                    # respuestas contra contracts/openapi.yaml

cd ../frontend
npm run typecheck && npm run lint && npm run test

cd ../e2e                                                # con el sistema levantado sobre una base NUEVA
npm ci && npx playwright install chromium
npx playwright test                                      # end-to-end: sesión, usuarios, áreas, catálogo y alerta de integridad
npx playwright show-report                               # informe con la captura y el video de cada prueba
```

Cada prueba end-to-end deja su captura de pantalla y su video en `e2e/test-results/`, y el
informe HTML (`e2e/playwright-report/`) los muestra junto a cada paso. En la CI se publican
como artefactos (`evidencia-e2e-capturas-y-videos` y `evidencia-e2e-informe-html`, 30 días)
aunque todo pase: son la evidencia de las pruebas.

### Rendimiento con k6 (SC-007)

```bash
# 1. Levantar el sistema con el entorno de la prueba: k6 sale de una sola IP, así que se eleva el
#    límite de inicios de sesión por IP, y se habilita la siembra (perf/.env.k6).
docker compose --env-file .env --env-file perf/.env.k6 up -d --build --wait
docker compose exec backend npm run crear-admin-inicial      # si la base es nueva (el área inicial)

# 2. Sembrar 30 operadores y 5 administradores de prueba (credenciales aleatorias; no se versionan).
docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json

# 3a. Con k6 instalado (https://grafana.com/docs/k6/latest/set-up/install-k6/):
k6 run perf/inicio-sesion.k6.js                              # 30 usuarios, 5 min: iniciar, consultar y cerrar sesión
k6 run perf/administracion.k6.js                             # 5 administradores, 5 min: crear y editar usuarios y áreas

# 3b. Sin instalar k6, con su imagen de Docker dentro de la red de Caddy (Linux, macOS o Git Bash):
docker run --rm --network container:mesa-partes-caddy-1 -v "$PWD/perf:/perf" -w /perf   grafana/k6 run inicio-sesion.k6.js
docker run --rm --network container:mesa-partes-caddy-1 -v "$PWD/perf:/perf" -w /perf   grafana/k6 run administracion.k6.js

# 4. Volver a la configuración normal (límite por IP de .env y siembra deshabilitada).
docker compose up -d --wait
```

Variables de k6: `BASE_URL` (por defecto `https://localhost`), `ORIGEN` (la cabecera
`Origin`; debe ser igual a `ORIGEN_PERMITIDO`) y `DURACION` (por defecto `5m`), por ejemplo
`k6 run -e BASE_URL=https://mesadepartes.iesp.edu.pe perf/inicio-sesion.k6.js`. Al terminar, k6
muestra `http_req_duration` (con p(95)) y `http_req_failed`, y marca con ✓ o ✗ cada umbral de
SC-007; si alguno no se cumple, termina con un código de salida distinto de 0.
`--summary-export resumen.json` guarda el resumen. Los resultados de referencia están en
[resultados-rendimiento.md](resultados-rendimiento.md).

**No** use `perf/.env.k6` en producción: deja el límite por IP casi sin efecto y habilita la
siembra de usuarios de prueba.

**Resultados esperados**

- Todas las suites en verde; dependency-cruiser sin violaciones.
- Las pruebas de integración cubren: un evento por operación y reversión si falla el evento
  (FR-027); rechazo de `UPDATE` y `DELETE` sobre `historial.evento` (FR-028); detección de huella
  inválida, de secuencia faltante, de eventos borrados al final y de eventos insertados con la
  cadena recalculada, comparando con el ancla (SC-002); exclusión temporal de las asignaciones
  y las condiciones, y rol, área y condiciones vigentes en una fecha pasada (SC-008); bloqueo
  optimista; cierre de sesiones al desactivar.
- **k6, inicio de sesión**: 30 usuarios virtuales durante 5 minutos inician y cierran sesión con
  30 cuentas de prueba distintas (para no activar el bloqueo); umbral
  `http_req_duration{p(95)} < 2000` ms (SC-007) y 0 % de errores. `perf/.env.k6` sube
  `RATE_LIMIT_SESION`, porque todos los usuarios virtuales salen de la misma IP.
- **k6, administración**: 5 administradores de prueba durante 5 minutos crean y editan usuarios
  y áreas (con `If-Match`); umbral `http_req_duration{p(95)} <= 2000` ms (SC-007) y 0 % de
  errores.

## 4. Revisión de seguridad rápida

- `docker compose exec postgres psql -U postgres -d mesa_partes -c "select hash_contrasena from administracion.usuario"`:
  solo aparecen hashes `$argon2id$...` (SC-004).
- Buscar en `historial.evento.detalle` y en los registros de la aplicación cualquier contraseña de
  prueba: no debe aparecer (SC-004).
- La cookie `__Host-sesion` aparece con `HttpOnly; Secure; SameSite=Strict` en las herramientas
  de desarrollo del navegador.
- El resultado de la revisión completa está en
  [checklists/seguridad.md](checklists/seguridad.md).

## 5. Consultar la API desde una pestaña del navegador (401 aunque haya sesión)

Abrir una ruta `GET` de la API (por ejemplo `https://localhost/api/v1/tipos-tramite/ofrecibles`)
puede responder **401 "Debe iniciar sesión"** aunque la aplicación, en otra pestaña, funcione con
la sesión iniciada. **Es intencional**: la cookie de sesión `__Host-sesion` es
`SameSite=Strict` (research D2), y el navegador solo la envía cuando la navegación nace en el
propio sitio. Así se comportó Chromium con una sesión iniciada (comprobado en la Fase 8):

| Cómo se abre `GET /api/v1/sesion` | Respuesta |
|---|---|
| `fetch` desde la aplicación (`credentials: 'include'`) | 200 |
| Escribir o pegar la dirección en la barra de una pestaña del **mismo navegador** | 200 |
| Seguir un enlace dentro de la propia aplicación | 200 |
| Seguir un enlace desde **otro sitio u otra aplicación** (el editor, un chat, el correo) | **401** |
| Otro navegador, otro perfil o una ventana privada (sin la cookie) | **401** |

Por qué:

- **Por qué es intencional.** `SameSite=Strict` es la primera barrera contra CSRF. Un sitio ajeno
  no puede hacer que el navegador use la sesión del personal, ni siquiera con un enlace. La
  segunda barrera es la cabecera `X-Requested-With` con `Origin`, que exige toda petición que
  modifica datos.
- **Por qué falla el enlace externo.** Al pulsar un enlace en otra aplicación, el navegador lo
  abre como una navegación que viene de fuera del sitio y no envía la cookie. La API responde 401,
  sin cerrar la sesión: la aplicación sigue funcionando.

Para ver una respuesta JSON de la API con la sesión iniciada, use cualquiera de estas formas:

- Copie la dirección y péguela en la barra del mismo navegador.
- Abra las herramientas de desarrollo (F12) > Red, y mire la respuesta de la petición que hace la
  aplicación.
- Use `curl` con la cookie copiada de las herramientas de desarrollo:
  `curl -k -H "Cookie: __Host-sesion=<valor>" https://localhost/api/v1/sesion`.
