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

| # | Pasos | Resultado esperado | Spec |
|---|---|---|---|
| 1 | Iniciar sesión con el administrador inicial | Pide cambiar la contraseña; otras pantallas responden 403 `CAMBIO_CONTRASENA_REQUERIDO` | HU1-7, FR-032 |
| 2 | Intentar como nueva contraseña una de 14 caracteres y luego `hierropozo2026hierropozo` | Rechazos con los motivos `MUY_CORTA` y `BLOQUEADA` | HU1-8, HU1-9, FR-033 |
| 3 | Cambiarla por una frase válida de 15 caracteres o más, con espacios y tildes | Se acepta; se registra `CONTRASENA_CAMBIADA` sin la contraseña | FR-033 |
| 4 | Crear el área "Mesa de Partes" y luego "mesa de partes " | La segunda responde 409 por nombre duplicado | HU4-1, HU4-2 |
| 5 | Crear el usuario `operador1` (Operador de Mesa de Partes, Mesa de Partes) | 201; el usuario debe cambiar su contraseña | HU3-1 |
| 6 | Con `operador1`, abrir `/administracion/usuarios` | 403 y evento `ACCESO_DENEGADO` | HU3-6, FR-015 |
| 7 | Fallar 5 veces el inicio de sesión de `operador1`; intentar con la contraseña correcta | Mismo mensaje en todos los intentos; bloqueado 15 minutos; eventos `INICIO_SESION_FALLIDO` × 5 y `CUENTA_BLOQUEADA` | FR-006, FR-007 |
| 8 | Con `operador1` conectado en otro navegador, desactivarlo | Su siguiente petición responde 401; ya no puede iniciar sesión | HU3-4, FR-008 |
| 9 | Desactivar el área "Mesa de Partes" con usuarios activos | 409 con la lista de los usuarios que la usan | HU4-4, FR-020 |
| 10 | Registrar un tipo de trámite sin requisitos y gratuito; luego cambiar su costo | Versión 1 sin requisitos; la versión 2 rige desde ahora; `GET /condiciones?vigenteEn=<antes>` devuelve la versión 1 | HU5-1, HU5-3, FR-023 |
| 11 | Desactivar el tipo; consultar `/tipos-tramite/ofrecibles` | Ya no aparece | HU5-4, FR-025 |
| 12 | Abrir el mismo usuario en dos pestañas y guardar cambios en ambas | La segunda responde 412 `REGISTRO_MODIFICADO` | research D6 |
| 13 | Intentar desactivar al único administrador | 409 | FR-016 |
| 14 | `POST /api/v1/historial/verificaciones` | 202; luego `GET` responde `CORRECTA` | FR-029 |
| 15 | Alterar un evento como superusuario de PostgreSQL (con el disparador desactivado) y verificar | `ALTERADA` con la secuencia afectada; el siguiente inicio de sesión del administrador muestra la alerta | HU2-4, SC-002 |

## 3. Pruebas automáticas

```bash
cd backend
npm run typecheck && npm run lint && npm run depcruise   # tipos, estilo y reglas de dependencia
npm run test:unit                                        # reglas del dominio (sin BD)
npm run test:integration                                 # PostgreSQL y Redis reales (Testcontainers)
npm run test:contract                                    # respuestas contra contracts/openapi.yaml

cd ../frontend
npm run typecheck && npm run lint && npm run test

cd ..
docker compose up -d && npx playwright test              # end-to-end: inicio de sesión y gestión de usuarios
k6 run perf/inicio-sesion.k6.js                          # SC-007
```

**Resultados esperados**

- Todas las suites en verde; dependency-cruiser sin violaciones.
- Las pruebas de integración cubren: un evento por operación y reversión si falla el evento
  (FR-027); rechazo de `UPDATE` y `DELETE` sobre `historial.evento` (FR-028); detección de huella
  inválida, de secuencia faltante y de eventos borrados al final (SC-002); exclusión temporal de
  las asignaciones y las condiciones (SC-008); bloqueo optimista; cierre de sesiones al
  desactivar.
- **k6**: 30 usuarios virtuales durante 5 minutos inician y cierran sesión con 30 cuentas de
  prueba distintas (para no activar el bloqueo); umbral `http_req_duration{p(95)} < 2000` ms
  (SC-007) y 0 % de errores. Además, el 95 % de las operaciones de administración responde en
  2 segundos o menos en las pruebas de integración con carga.

## 4. Revisión de seguridad rápida

- `docker compose exec postgres psql -U migrador -c "select hash_contrasena from administracion.usuario"`:
  solo aparecen hashes `$argon2id$...` (SC-004).
- Buscar en `historial.evento.detalle` y en los registros de la aplicación cualquier contraseña de
  prueba: no debe aparecer (SC-004).
- La cookie `__Host-sesion` aparece con `HttpOnly; Secure; SameSite=Strict` en las herramientas
  de desarrollo del navegador.
