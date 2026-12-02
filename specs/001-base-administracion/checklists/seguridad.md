# Revisión de seguridad (T130)

**Fecha**: 2026-12-02 · **Alcance**: 001-base-administracion, sobre el sistema completo
levantado con Docker Compose (Caddy + backend + frontend + PostgreSQL + Redis) y el repositorio.
Cada punto indica cómo se comprobó.

## Cabeceras y navegador

- [x] **helmet activo en la API.** `GET /api/v1/salud` devuelve:
  - `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`);
  - `Strict-Transport-Security` (1 año, `includeSubDomains`);
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` y `Referrer-Policy: no-referrer`;
  - `Cross-Origin-Opener-Policy` y `Cross-Origin-Resource-Policy`;
  - sin `X-Powered-By`.
- [x] **CSP en la aplicación web.** *Hallazgo corregido en esta revisión*: el HTML de la SPA
  (servido por el Caddy del frontend) no enviaba ninguna cabecera de seguridad. Se agregaron en
  [frontend/Caddyfile](../../../frontend/Caddyfile):
  - una CSP estricta (`default-src 'self'`, sin `unsafe-inline`, `frame-ancestors 'none'`);
  - HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Permissions-Policy`.

  Comprobado con `curl -I`, con la suite end-to-end (18/18) y recorriendo 9 páginas en Chromium
  sin ninguna violación de CSP en la consola.
- [x] **Cookie de sesión.** `__Host-sesion` va con `HttpOnly; Secure; SameSite=Strict; Path=/`,
  sin `Domain`. Lo comprueban la prueba de integración de sesión y Chromium en la Fase 8.
  `SameSite=Strict` explica el 401 al abrir la API desde un enlace externo (quickstart §5); es
  intencional.

## Peticiones

- [x] **`proteccionCsrf` global.** Se registra una sola vez sobre `/api/v1`, antes de las rutas
  de los módulos ([backend/src/aplicacion.ts](../../../backend/src/aplicacion.ts)). Toda
  petición `POST`, `PUT`, `PATCH` o `DELETE` sin `X-Requested-With: mesa-partes` y sin el
  `Origin` permitido responde 403. Lo comprueban las pruebas unitarias del middleware y la de
  sesión.
- [x] **`trust proxy` = 1 y `X-Forwarded-For` reemplazado por Caddy.** Prueba empírica: con el
  límite de 3 inicios de sesión por IP, 5 intentos con un `X-Forwarded-For` falso distinto cada
  uno dieron 401, 401, 401, **429**, 429. Caddy descarta la cabecera del cliente y el límite por
  IP no se puede burlar.
- [x] **Límite por IP y bloqueo de cuenta.** 30 intentos por IP cada 15 min y bloqueo de la
  cuenta tras 5 fallos. Lo comprueban las pruebas de integración y end-to-end.

## Datos personales y secretos

- [x] **Sin `console.log` con datos personales.** No hay ningún `console.*` en
  `backend/src` ni en `frontend/src`. El backend registra con pino, que censura cookies,
  `authorization` y todo campo de contraseña: en los registros de la prueba de carga hubo 32 068
  valores censurados (`[oculto]`). Los comandos de instalación (`crear-admin-inicial`,
  `sembrar-perf`) escriben en la terminal del operador solo el usuario y los identificadores
  creados; `sembrar-perf` escribe las credenciales aleatorias de prueba en
  `perf/credenciales.json`, que no se versiona.
- [x] **gitleaks sin hallazgos.** `gitleaks git` revisó todo el historial (39 commits, 2,8 MB) y
  `gitleaks dir` los archivos aún sin confirmar (código, pruebas, configuración, `perf/`,
  `specs/`, `docs/`, CI y Compose): "no leaks found" en todos. La CI lo repite en cada push.
- [x] **SC-004: ninguna contraseña legible.** Después de la suite end-to-end y de las dos
  pruebas k6:
  - los 1 428 usuarios de la base tenían hash `$argon2id$`;
  - se buscaron 46 contraseñas de prueba (las de la E2E, las 35 aleatorias de k6 y las iniciales
    que asignó k6) en el volcado completo de la base (12 MB, incluido `historial.evento.detalle`)
    y en los registros del backend (41 MB): **0 coincidencias**.
- [x] **Secretos fuera del repositorio.** `.env` y `perf/credenciales.json` están en
  `.gitignore`; la CI genera secretos aleatorios por ejecución.
- [x] **Nada se borra (FR-031).** El rol `app_mesa_partes` no tiene `DELETE` ni `TRUNCATE`, y el
  disparador del historial rechaza `UPDATE` y `DELETE`. Lo comprueban las pruebas de integración
  de migraciones y de historial.
- [x] **Historial íntegro bajo carga.** Tras 18 844 eventos registrados en paralelo, el ancla
  tenía una línea por evento y la verificación respondió CORRECTA.

## Pendiente fuera de esta funcionalidad

- Repetir la revisión de cabeceras con el dominio real del instituto (certificado de Let's
  Encrypt en lugar de la CA local).
