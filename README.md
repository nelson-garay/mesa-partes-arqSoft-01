# Sistema de Gestión Documentaria – Mesa de Partes

IES Público Manuel Antonio Hierro Pozo. La primera funcionalidad
([specs/001-base-administracion](specs/001-base-administracion/spec.md)) cubre:

- el acceso del personal;
- el historial inalterable con verificación de integridad;
- los usuarios con sus asignaciones de rol y área;
- las áreas;
- el catálogo de tipos de trámite.

La segunda ([specs/002-recepcion-expedientes](specs/002-recepcion-expedientes/spec.md)) agrega:

- la presentación de trámites por la web, sin cuenta, con verificación del correo;
- el registro presencial en ventanilla;
- la bandeja del personal con los ingresos virtuales;
- el cargo de recepción en PDF y su envío por correo.

Esta guía es para el **personal de TI** que instala y mantiene el sistema (Principio VI).
Para comprobar el sistema de punta a punta, vea la
[guía de validación](specs/001-base-administracion/quickstart.md).

## 1. Qué se instala

Son cinco contenedores en una red interna. Solo Caddy publica puertos (80 y 443).

| Servicio   | Qué hace                                                                                                                                                                          | Datos                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `caddy`    | HTTPS automático (Let's Encrypt para un dominio real; CA local para `localhost`) y enrutamiento: `/api/*` va al backend; el resto, al frontend                                    | volumen `caddy-datos` (certificados)                                                |
| `frontend` | La aplicación web (archivos estáticos)                                                                                                                                            | —                                                                                   |
| `backend`  | API REST `/api/v1` y tareas programadas (pg-boss): envío de correos, limpieza de adjuntos temporales y verificación semanal de los documentos. Aplica las migraciones al arrancar | volumen `archivos`: ancla del historial, `documentos/` (solo lectura) y `temporal/` |
| `postgres` | PostgreSQL 18: datos y tareas                                                                                                                                                     | volumen `pg-datos`                                                                  |
| `redis`    | Caché prescindible del catálogo; si falla, el sistema sigue con PostgreSQL                                                                                                        | volumen `redis-datos`                                                               |

Requisitos: un servidor con Docker Engine y Docker Compose v2, y los puertos 80 y 443 libres.

**Mailpit no forma parte de la instalación.** Es el servidor de correo de pruebas y vive solo en
`docker-compose.pruebas.yml` (desarrollo, E2E y CI). Con `NODE_ENV=production` y
`SMTP_SERVIDOR=mailpit` el backend no arranca. No use ese archivo en el servidor del instituto.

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

Los **secretos nuevos de la segunda funcionalidad** son obligatorios: sin ellos el backend no
arranca. Genere cada uno con `openssl rand -base64 32`:

- `SECRETO_VERIFICACION`: firma (HMAC) de los códigos de verificación del correo.
- `CLAVE_CIFRADO_NOTIFICACIONES`: llave AES-256-GCM con la que se guarda, cifrado, el contenido
  de los correos pendientes. Si la pierde, los correos que aún no salieron no se pueden enviar.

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

### Cuenta de correo (SMTP)

El cargo y el código de verificación salen por SMTP. Complete `SMTP_SERVIDOR`, `SMTP_PUERTO`,
`SMTP_SEGURO`, `SMTP_USUARIO`, `CORREO_REMITENTE` y, como **secreto**, `SMTP_CLAVE`.

> **Requisito de despliegue PENDIENTE con el instituto** (research D13): la cuenta debe ser
> **exclusiva del sistema**, sin copia en "Enviados", o con ese buzón restringido a TI. El primer
> correo del cargo lleva la clave de consulta del expediente; quien lea el buzón la vería. Hasta
> que el instituto entregue esa cuenta, no instale el sistema para uso real.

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

| Variable                                                                                             | Valor inicial                 | Qué controla                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESION_INACTIVIDAD_MINUTOS` (*)                                                                     | 30                            | Cierre de la sesión por inactividad (FR-003)                                                                                                                                                                                                                                                                                                                                            |
| `SESION_DURACION_MAXIMA_HORAS` (*)                                                                   | 12                            | Duración máxima de una sesión, aunque haya actividad (FR-034)                                                                                                                                                                                                                                                                                                                           |
| `BLOQUEO_INTENTOS` (*)                                                                               | 5                             | Intentos fallidos seguidos antes de bloquear la cuenta (FR-007)                                                                                                                                                                                                                                                                                                                         |
| `BLOQUEO_MINUTOS` (*)                                                                                | 15                            | Duración del bloqueo (FR-007)                                                                                                                                                                                                                                                                                                                                                           |
| `CONTRASENA_MINIMO` (*)                                                                              | 15                            | Longitud mínima de las contraseñas (FR-033)                                                                                                                                                                                                                                                                                                                                             |
| `RATE_LIMIT_SESION`                                                                                  | 30                            | Intentos de inicio de sesión por IP cada 15 minutos                                                                                                                                                                                                                                                                                                                                     |
| `NOTIFICACION_REINTENTOS`, `NOTIFICACION_ESPERA_SEGUNDOS`, `NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS` (*) | 7, 360, 21600                 | Reintentos del correo con espera creciente: 8 intentos en **12,3 a 18,2 horas** en total (la spec admite hasta 24 h). Solo el rechazo del destinatario termina el envío; un fallo del servidor de correo se reintenta y genera una alerta                                                                                                                                               |
| `NOTIFICACIONES_CONCURRENCIA` (*)                                                                    | 3                             | Correos que el worker envía a la vez (entero desde 1; con otro valor el backend no arranca). Cada trabajador atiende como mucho uno cada 2 s: 3 ≈ 1,5 correos/s. Códigos y cargos comparten la cola. **Antes de subirlo, pregunte al instituto el límite de envío de su cuenta SMTP** (por minuto y por día): superarlo puede hacer que el proveedor rechace envíos o bloquee la cuenta |
| `ADJUNTO_MAXIMO_MB` y `ADJUNTO_MAXIMO_CUERPO` (*)                                                    | 10, `11MB`                    | Tamaño máximo de cada archivo y límite del cuerpo en Caddy para `/adjuntos`. **Van juntos**: el segundo debe ser algo mayor que el primero (el multipart agrega cabeceras). Si cambia uno, cambie el otro                                                                                                                                                                               |
| `DOCUMENTOS_VERIFICACION_CRON`                                                                       | `0 3 * * 0`                   | Verificación semanal de la huella de los documentos (domingo, 03:00, hora de Lima)                                                                                                                                                                                                                                                                                                      |
| `AVISO_DATOS_VALIDADO`                                                                               | `false`                       | Mientras valga `false`, el aviso de finalidad de los datos se muestra marcado como PENDIENTE DE VALIDACIÓN                                                                                                                                                                                                                                                                              |
| `ARGON2_MEMORIA_KIB`, `ARGON2_ITERACIONES`                                                           | 19456, 2                      | Costo del hash de contraseñas (Argon2id, OWASP)                                                                                                                                                                                                                                                                                                                                         |
| `HISTORIAL_VERIFICACION_CRON`                                                                        | `0 2 * * *`                   | Hora de la verificación diaria de integridad del historial (hora de Lima)                                                                                                                                                                                                                                                                                                               |
| `HISTORIAL_ANCLA_RUTA`                                                                               | `/datos/historial/anclas.log` | Archivo del **ancla** del historial, dentro del volumen `archivos` (ver §4)                                                                                                                                                                                                                                                                                                             |
| `DOMINIO`                                                                                            | `localhost`                   | Dominio del sistema (certificado HTTPS)                                                                                                                                                                                                                                                                                                                                                 |
| `ORIGEN_PERMITIDO`                                                                                   | `https://<DOMINIO>`           | Origen aceptado en las peticiones que modifican datos (protección CSRF)                                                                                                                                                                                                                                                                                                                 |

La lista de contraseñas bloqueadas, los términos del instituto, el aviso de finalidad de los datos
y los días no hábiles están en [backend/config/](backend/config/). Se pueden editar sin cambiar el
código, pero esa carpeta va **dentro de la imagen** del backend: después de editar un archivo hay
que **reconstruir la imagen**, no basta reiniciar:

```bash
docker compose up -d --build backend
```

- [`dias-no-habiles.txt`](backend/config/dias-no-habiles.txt): una fecha por línea
  (`AAAA-MM-DD motivo`). Solo se usa con `FECHA_PRESENTACION_MODO=SIGUIENTE_DIA_HABIL`. La lista
  inicial trae solo los feriados nacionales; falta lo que el Gobierno decrete cada año y los días
  propios del instituto.
- [`aviso-finalidad-datos.txt`](backend/config/aviso-finalidad-datos.txt): el aviso que ven el
  administrado y el operador antes de dar sus datos (Ley N.° 29733). Su texto actual es
  **provisional**. Cuando el instituto lo valide: reemplace el texto, ponga
  `AVISO_DATOS_VALIDADO=true` en `.env` y reconstruya el backend. Si el archivo falta, el backend
  no arranca y lo dice en el registro.

### Derivación interna de expedientes

Mesa de Partes deriva el expediente a un área; el área confirma la recepción en su bandeja y puede
devolverlo con un motivo o derivarlo a otra. Las reglas de abajo son **valores iniciales sin validar
por el instituto**: se cambian en `.env` y se aplican con `docker compose up -d`. Los valores
iniciales ya están en `.env.example` y `docker-compose.yml`, así que no hace falta tocarlos para
arrancar. La pregunta concreta de cada una está en
[`003-pendientes-instituto.md`](docs/05-evidencias/reportes/003-pendientes-instituto.md).

| Variable | Valor inicial | Qué controla |
| --- | --- | --- |
| `DERIVACION_CONOCIMIENTO_CONFIRMA` (*) | `true` | Si el área que recibe un expediente solo para conocimiento debe confirmar la recepción (FR-015). Con `false`, queda recibida desde el principio |
| `DERIVACION_CONOCIMIENTO_DERIVA` (*) | `false` | Si esa misma área puede derivarlo a su vez (FR-016) |
| `DERIVACION_ATENCION_SIMULTANEA` (*) | `false` | Si puede haber más de un área de atención a la vez (FR-017). **Sin efecto por ahora:** la derivación a varias áreas está diferida |
| `DERIVACION_CLASES_COMUNICACION` (*) | `OFICIO,DOCUMENTO_EXTERNO` | Qué clases de documento se tratarán como comunicación para derivarlas a varias áreas (FR-024). **Sin efecto por ahora**, por lo mismo |
| `DERIVACION_EXIGE_DOCUMENTOS_COMPLETOS` (*) | `false` | Si hay que tener todos los documentos para derivar (FR-030). **No ponga `true`: el backend no arranca**, y lo dice en el registro, porque la regla aún no está definida |

- **Bandejas.** Cada área ve las derivaciones dirigidas a ella, por defecto las que esperan su
  acción (por ejemplo, las pendientes de recepción). La
  vista **Enviados** muestra lo que el área derivó y en qué estado está, sin datos del
  administrado. El recorrido del expediente muestra cada derivación con quién actuó.
- **Quién ve qué.** Un área solo accede a los datos y a los documentos de un expediente mientras
  tiene una derivación vigente sobre él; al derivarlo o devolverlo pierde el acceso. Un área que
  recibió el expediente solo para conocimiento no ve el voucher. El Administrador del sistema no
  deriva ni recibe.
- **Restricción de descarga de Mesa de Partes.** Una vez derivado un expediente, el operador de
  Mesa de Partes sigue viendo sus datos, la lista de documentos y el recorrido, pero **no puede
  descargar los documentos** hasta que el expediente le sea devuelto. Es intencional.
- **Texto del motivo de la devolución.** Queda en el historial, que no se puede modificar. El
  formulario avisa de no escribir datos personales; capacite al personal para respetarlo.
- **Documentos adjuntos a una derivación.** Se guardan de solo lectura, con su huella, en el mismo
  almacén que los de Recepción, y entran en la verificación semanal (`DOCUMENTOS_VERIFICACION_CRON`).

### Respuesta, consulta de seguimiento y archivo

El área con la atención recibida responde al administrado (texto y documentos) y puede archivar el
expediente con un motivo; el administrado consulta su trámite en `/seguimiento` con el código y la
clave de su cargo, sin cuenta. Estas variables están en `docker-compose.yml` con sus valores
iniciales y se cambian en `.env` (con `docker compose up -d`):

| Variable | Valor inicial | Qué controla |
| --- | --- | --- |
| `CONSULTA_CODIGO_INTENTOS` · `_VENTANA_MINUTOS` · `_BLOQUEO_MINUTOS` | 5 · 15 · 15 | Intentos fallidos por código de expediente antes de bloquearlo, ventana en que se cuentan y duración del bloqueo |
| `CONSULTA_ORIGEN_INTENTOS` · `_VENTANA_MINUTOS` · `_BLOQUEO_MINUTOS` | 20 · 60 · 60 | Lo mismo por origen (IP; las IPv6 se agrupan por /64) |
| `CONSULTA_LIMPIEZA_CRON` | `15 * * * *` | Cuándo se borran los contadores vencidos |
| `RESPUESTA_COMPETENCIA` (*) | `ATENCION_VIGENTE` | Quién puede responder: el área con una derivación de atención recibida |
| `RESPUESTA_EXIGE_CONFORMIDAD` (*) | `false` | Si se exige la conformidad del voucher antes de responder. **No ponga `true`: el backend no arranca**, porque la conformidad (historia 2) aún no está implementada |
| `ARCHIVO_EXIGE_RESPUESTA` (*) | `false` | Si el área debe haber respondido antes de archivar |
| `RESPUESTA_AVISO_URL` | `https://<DOMINIO>/seguimiento` | Dirección que lleva el aviso por correo de una respuesta |

(*) Valor inicial **sin validar por el instituto**.

- **Si algún día hay otro proxy delante de Caddy** (un balanceador, una CDN), cambie **juntos** el
  `trust proxy` del backend (hoy 1) y los `trusted_proxies` del `Caddyfile`. Si se cambia solo uno,
  el origen que se usa para limitar los intentos de consulta deja de ser la IP real: se podría
  eludir el límite o bloquear a todos los administrados a la vez.
- **Los contadores de intentos están en PostgreSQL**, no en Redis (ADR-017): entran en el respaldo
  de la base y se limpian solos con `CONSULTA_LIMPIEZA_CRON`.
- **Archivar es definitivo.** El expediente queda de solo lectura, sale de las bandejas y se ve en
  «Archivados»; no hay reapertura. El administrado sigue consultándolo y ve «Archivado».
- **Documentos de respuesta.** Se guardan de solo lectura, con su huella, en el mismo almacén que los
  de Recepción y entran en la verificación semanal (`DOCUMENTOS_VERIFICACION_CRON`).
- **Pruebas de carga con k6.** `perf/.env.k6` eleva `CONSULTA_ORIGEN_INTENTOS`: k6 sale de una sola
  IP y con el tope de producción quedaría bloqueado. No use ese archivo en producción.

### Observación y subsanación (funcionalidad 004)

El área con la atención recibida observa un expediente con un motivo; el administrado lo ve en `/seguimiento`
y subsana con el mismo código y su clave, agregando o reemplazando documentos (la versión anterior se
conserva). El aviso por correo no lleva el motivo ni la clave y usa la misma dirección que el de respuestas
(`RESPUESTA_AVISO_URL`). Esta funcionalidad agrega la migración `013_observaciones.sql`, que se aplica con las
demás.

| Variable | Valor inicial | Qué controla |
| --- | --- | --- |
| `SUBSANACION_MAXIMO_CUERPO` | `32MiB` | Límite de Caddy para el cuerpo de `/api/v1/publico/seguimiento/subsanacion`. Use «MiB», no «MB» (en Caddy «MB» son 1 000 000 bytes). Debe ser mayor que `ENVIO_MAXIMO_MB` más 1 MiB de margen |
| `SUBSANACION_MAX_ARCHIVOS` | `10` (rango de 1 a 20) | Archivos por envío; límite técnico, no regla del instituto. Hoy `docker-compose.yml` no lo pasa al backend: se usa el valor inicial |

No están implementados el reenvío manual del aviso, la marca «observado» en las bandejas y en Mesa de Partes ni el
historial de observaciones anteriores en pantalla; ver
[`specs/004-observacion-subsanacion/validacion.md`](specs/004-observacion-subsanacion/validacion.md).

### Valores pendientes de validación por el instituto

Todos son valores iniciales razonables, **no decididos por el instituto**. Cada uno se cambia
en `.env` (con `docker compose up -d`), salvo los que indican otro lugar.

| Valor                                                                           | Valor inicial                                                                                                                                                                       | Dónde se cambia                                                                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Modo de la fecha de presentación (D-01, pendiente de confirmación del Director) | `MISMA_FECHA`                                                                                                                                                                       | `FECHA_PRESENTACION_MODO` (`MISMA_FECHA` o `SIGUIENTE_DIA_HABIL`)                                                          |
| Horario de atención                                                             | lunes a viernes, 08:00 a 16:00                                                                                                                                                      | `HORARIO_ATENCION_DIAS`, `HORARIO_ATENCION_INICIO`, `HORARIO_ATENCION_FIN`                                                 |
| Feriados y días no hábiles                                                      | feriados nacionales conocidos                                                                                                                                                       | `backend/config/dias-no-habiles.txt` (reconstruir la imagen)                                                               |
| Tamaños de los archivos                                                         | 10 MB por archivo, 30 MB por envío, ZIP de hasta 50 MB y 50 archivos                                                                                                                | `ADJUNTO_MAXIMO_MB` (con `ADJUNTO_MAXIMO_CUERPO`), `ENVIO_MAXIMO_MB`, `ZIP_DESCOMPRIMIDO_MAXIMO_MB`, `ZIP_ARCHIVOS_MAXIMO` |
| Vigencia de un adjunto sin confirmar                                            | 2 horas                                                                                                                                                                             | `ADJUNTO_TEMPORAL_HORAS`                                                                                                   |
| Formato del código del expediente                                               | `EXP-{AAAA}-{NNNNNN}`                                                                                                                                                               | `CODIGO_EXPEDIENTE_FORMATO`                                                                                                |
| Vigencia e intentos del código de verificación                                  | 10 minutos, 5 intentos                                                                                                                                                              | `VERIFICACION_CODIGO_MINUTOS`, `VERIFICACION_INTENTOS` (el token de envío dura `TOKEN_ENVIO_MINUTOS`, 60)                  |
| Reintentos del correo                                                           | 7 reintentos, 12,3 a 18,2 horas                                                                                                                                                     | `NOTIFICACION_REINTENTOS`, `NOTIFICACION_ESPERA_SEGUNDOS`, `NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS`                           |
| Envíos de correo simultáneos y límite de envío de la cuenta SMTP                | 3; límite del proveedor desconocido                                                                                                                                                 | `NOTIFICACIONES_CONCURRENCIA`; **preguntar el límite al instituto**                                                        |
| Límites del formulario público                                                  | 10 códigos por IP y 3 por correo cada hora; 30 confirmaciones por IP cada 15 minutos; 60 adjuntos por IP por hora y 20 por token; 10 envíos y 20 consultas de cargo por IP por hora | `RATE_LIMIT_PUBLICO_*`                                                                                                     |
| Cuenta SMTP                                                                     | sin definir                                                                                                                                                                         | `SMTP_*` y `CORREO_REMITENTE`; **requisito de la cuenta exclusiva: pendiente** (§2)                                        |
| Texto del aviso de finalidad de los datos                                       | provisional                                                                                                                                                                         | `backend/config/aviso-finalidad-datos.txt` y luego `AVISO_DATOS_VALIDADO=true`                                             |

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
# 2. Volumen `archivos` (ancla del historial y documentos recibidos).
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
Verificar la integridad del historial). Debe responder CORRECTA. Luego compruebe los documentos
(§6): `npm run verificar-documentos` no debe reportar alterados ni faltantes.

Los documentos que reciben los expedientes viven en `documentos/` **dentro del volumen
`archivos`**, el mismo que ya se respalda: no hay un respaldo aparte. Se guardan una sola vez y
en solo lectura; nada los sobrescribe ni los borra.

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
- **Integridad de los documentos:** cada descarga compara la huella SHA-256 antes de entregar el
  archivo y, además, corre sola cada semana (`DOCUMENTOS_VERIFICACION_CRON`). A pedido:

  ```bash
  docker compose exec backend npm run verificar-documentos
  ```

  Lista los documentos **alterados** (la huella no coincide), **faltantes** (hay registro y no hay
  archivo) y **huérfanos** (hay archivo y no hay registro), y sale con código 1 si hay alterados o
  faltantes. Solo informa: **los huérfanos se reportan y no se borran**; revíselos con el equipo
  de desarrollo antes de decidir qué hacer. Si una descarga detecta una alteración, responde error
  y deja el evento `DOCUMENTO_ALTERADO` en el historial.

- **Correos que no salen:** el detalle de cada envío está en la ficha del expediente (Envíos de
  correo). Un problema del servidor de correo (credenciales, conexión) se reintenta solo y se
  muestra como "Problema del servidor de correo"; corrija `SMTP_*` y reconstruya. El operador
  puede reenviar el cargo de un envío fallido.
- **Redis caído:** el sistema sigue funcionando con PostgreSQL. Revise
  `docker compose logs redis` y reinícielo con `docker compose restart redis`.

## 7. Desarrollo y pruebas

| Ámbito   | Herramientas                                                     |
| -------- | ---------------------------------------------------------------- |
| Backend  | Node.js 26, TypeScript, Express 5, PostgreSQL 18, pg-boss, Redis |
| Frontend | React 19 y Vite                                                  |
| Pruebas  | Jest, Testcontainers, Playwright y k6                            |

Los comandos de cada suite y la prueba de rendimiento están en la
[guía de validación](specs/001-base-administracion/quickstart.md). La integración continua
([.github/workflows/ci.yml](.github/workflows/ci.yml)) publica como artefactos las capturas y
los videos de las pruebas end-to-end y los resúmenes de k6.

Para desarrollo y pruebas se usa **además** [`docker-compose.pruebas.yml`](docker-compose.pruebas.yml),
que agrega Mailpit (bandeja en <http://127.0.0.1:8025>, solo en esta máquina) y apunta el correo
del backend a él:

```bash
docker compose -f docker-compose.yml -f docker-compose.pruebas.yml up -d --build --wait
```

Ese archivo es **solo para desarrollo, E2E y CI**: nunca en el servidor de producción. También
amplía los límites por IP para que las pruebas, que salen de una sola IP, no los agoten. Las
pruebas de rendimiento (`perf/`) usan además `perf/.env.k6`.

La documentación de arquitectura está en [docs/](docs/): análisis, decisiones (ADR), diseño y
modelo C4.
