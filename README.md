# Sistema de Gestión Documentaria – Mesa de Partes

IES Público Manuel Antonio Hierro Pozo. Esta primera funcionalidad
([specs/001-base-administracion](specs/001-base-administracion/spec.md)) cubre:

- el acceso del personal;
- el historial inalterable con verificación de integridad;
- los usuarios con sus asignaciones de rol y área;
- las áreas;
- el catálogo de tipos de trámite.

Esta guía es para el **personal de TI** que instala y mantiene el sistema (Principio VI).
Para comprobar el sistema de punta a punta, vea la
[guía de validación](specs/001-base-administracion/quickstart.md).

## 1. Qué se instala

Son cinco contenedores en una red interna. Solo Caddy publica puertos (80 y 443).

| Servicio | Qué hace | Datos |
|---|---|---|
| `caddy` | HTTPS automático (Let's Encrypt para un dominio real; CA local para `localhost`) y enrutamiento: `/api/*` va al backend; el resto, al frontend | volumen `caddy-datos` (certificados) |
| `frontend` | La aplicación web (archivos estáticos) | — |
| `backend` | API REST `/api/v1` y tareas programadas (pg-boss). Aplica las migraciones al arrancar | volumen `archivos` (ancla del historial) |
| `postgres` | PostgreSQL 18: datos y tareas | volumen `pg-datos` |
| `redis` | Caché prescindible del catálogo; si falla, el sistema sigue con PostgreSQL | volumen `redis-datos` |

Requisitos: un servidor con Docker Engine y Docker Compose v2, y los puertos 80 y 443 libres.

## 2. Instalación

```bash
git clone <repositorio> mesa-partes && cd mesa-partes
cp .env.example .env
```

Edite `.env` y complete los **secretos** con contraseñas largas y aleatorias, distintas entre
sí. Por ejemplo, genere cada una con `openssl rand -hex 24`:

- `POSTGRES_PASSWORD`: superusuario de PostgreSQL. Solo lo usa el script de inicialización.
- `DB_MIGRADOR_PASSWORD`: rol `migrador`, dueño de los esquemas, que aplica las migraciones.
- `DB_APP_PASSWORD`: rol `app_mesa_partes`, con el que se conecta la API. No tiene `DELETE`
  ni `TRUNCATE`, porque nada se borra (FR-031).

`.env` **nunca** se versiona ni se envía por correo. Guárdelo en un lugar seguro, junto con
los respaldos.

Para un dominio real, complete también `DOMINIO`, por ejemplo `mesadepartes.iesp.edu.pe`.
El dominio debe apuntar al servidor; Caddy obtiene el certificado solo.

```bash
docker compose up -d --build --wait
docker compose ps        # los cinco servicios en estado "healthy"
```

En la **primera** instalación, con el volumen `pg-datos` vacío, PostgreSQL ejecuta
[postgres/initdb/01-roles.sh](postgres/initdb/01-roles.sh). El script:

- crea los roles `migrador` y `app_mesa_partes` con las contraseñas de `.env`;
- crea el esquema `pgboss`;
- quita los permisos públicos.

Si cambia esas contraseñas en `.env` **después** de la instalación, el script no vuelve a
ejecutarse. Cámbielas también en PostgreSQL con `ALTER ROLE ... PASSWORD`.

### Administrador inicial

```bash
docker compose exec backend npm run crear-admin-inicial
```

El comando pide:

- el nombre de usuario;
- el nombre completo;
- el **área inicial** (por ejemplo, "Tecnologías de la Información");
- una contraseña de 15 caracteres o más.

En su primer ingreso, el administrador debe cambiar esa contraseña. Desde ahí, crea las demás
áreas, los usuarios y los tipos de trámite desde la aplicación, en `https://<DOMINIO>`. El
comando solo funciona si aún no existe ningún administrador.

## 3. Variables configurables

Todas están en `.env` (ver [.env.example](.env.example)). Los valores marcados con (*) son
iniciales y están **pendientes de validación por el instituto**. Tras cambiar una variable,
aplíquela con `docker compose up -d`.

| Variable | Valor inicial | Qué controla |
|---|---|---|
| `SESION_INACTIVIDAD_MINUTOS` (*) | 30 | Cierre de la sesión por inactividad (FR-003) |
| `SESION_DURACION_MAXIMA_HORAS` (*) | 12 | Duración máxima de una sesión, aunque haya actividad (FR-034) |
| `BLOQUEO_INTENTOS` (*) | 5 | Intentos fallidos seguidos antes de bloquear la cuenta (FR-007) |
| `BLOQUEO_MINUTOS` (*) | 15 | Duración del bloqueo (FR-007) |
| `CONTRASENA_MINIMO` (*) | 15 | Longitud mínima de las contraseñas (FR-033) |
| `RATE_LIMIT_SESION` | 30 | Intentos de inicio de sesión por IP cada 15 minutos |
| `ARGON2_MEMORIA_KIB`, `ARGON2_ITERACIONES` | 19456, 2 | Costo del hash de contraseñas (Argon2id, OWASP) |
| `HISTORIAL_VERIFICACION_CRON` | `0 2 * * *` | Hora de la verificación diaria de integridad del historial (hora de Lima) |
| `HISTORIAL_ANCLA_RUTA` | `/datos/historial/anclas.log` | Archivo del **ancla** del historial, dentro del volumen `archivos` (ver §4) |
| `DOMINIO` | `localhost` | Dominio del sistema (certificado HTTPS) |
| `ORIGEN_PERMITIDO` | `https://<DOMINIO>` | Origen aceptado en las peticiones que modifican datos (protección CSRF) |

La lista de contraseñas bloqueadas y los términos del instituto están en
[backend/config/](backend/config/). Se pueden editar sin cambiar el código. Después,
reconstruya el backend: `docker compose up -d --build backend`.

## 4. Respaldos

Respalde **juntos** la base de datos (`pg-datos`) y el volumen `archivos`. El volumen
`archivos` contiene el **ancla del historial**: un registro externo con la huella de cada
evento, contra el que se comprueba que nadie alteró el historial en la base de datos. Si se
restaura una base de datos sin su ancla, o con un ancla de otro momento, la verificación de
integridad responderá ERROR o ALTERADA.

```bash
FECHA=$(date +%Y%m%d-%H%M)
mkdir -p respaldos
# 1. Base de datos (consistente, sin detener el sistema).
docker compose exec -T postgres pg_dump -U postgres -d mesa_partes -Fc > respaldos/bd-$FECHA.dump
# 2. Volumen `archivos` (ancla del historial y, más adelante, documentos).
docker run --rm -v mesa-partes_archivos:/datos:ro -v "$PWD/respaldos:/respaldo" alpine \
  tar czf /respaldo/archivos-$FECHA.tgz -C /datos .
```

Guarde los respaldos fuera del servidor y pruebe a restaurarlos de vez en cuando. Para
restaurar en una instalación nueva, con los mismos secretos de `.env`:

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U postgres -d mesa_partes --clean --if-exists < respaldos/bd-<FECHA>.dump
docker compose create backend   # crea el volumen `archivos` si no existe
# El backend corre como el usuario `node` (uid 1000): los archivos restaurados deben ser suyos.
docker run --rm -v mesa-partes_archivos:/datos -v "$PWD/respaldos:/respaldo" alpine \
  sh -c 'tar xzf /respaldo/archivos-<FECHA>.tgz -C /datos && chown -R 1000:1000 /datos'
docker compose up -d --wait
```

Después de restaurar, pida una verificación de integridad desde la aplicación (Inicio >
Verificar la integridad del historial). Debe responder CORRECTA.

El volumen `redis-datos` no necesita respaldo: es una caché.

## 5. Actualización

```bash
# Antes: respaldo (§4).
git pull
docker compose up -d --build --wait
```

El backend aplica las migraciones pendientes al arrancar, con el rol `migrador`. Si una
migración falla, el backend no arranca y el detalle aparece en `docker compose logs backend`.
En ese caso, restaure el respaldo y comuníquese con el equipo de desarrollo.

## 6. Operación diaria

- **Registros:** `docker compose logs -f backend`. Las contraseñas y las cookies nunca se
  registran.
- **Verificación de integridad:** corre sola cada día, a la hora de
  `HISTORIAL_VERIFICACION_CRON`. Si detecta una alteración, todo Administrador del sistema ve
  una alerta al iniciar sesión.
- **Redis caído:** el sistema sigue funcionando con PostgreSQL. Revise
  `docker compose logs redis` y reinícielo con `docker compose restart redis`.

## 7. Desarrollo y pruebas

| Ámbito | Herramientas |
|---|---|
| Backend | Node.js 26, TypeScript, Express 5, PostgreSQL 18, pg-boss, Redis |
| Frontend | React 19 y Vite |
| Pruebas | Jest, Testcontainers, Playwright y k6 |

Los comandos de cada suite y la prueba de rendimiento están en la
[guía de validación](specs/001-base-administracion/quickstart.md). La integración continua
([.github/workflows/ci.yml](.github/workflows/ci.yml)) publica como artefactos las capturas y
los videos de las pruebas end-to-end y los resúmenes de k6.

La documentación de arquitectura está en [docs/](docs/): análisis, decisiones (ADR), diseño y
modelo C4.
