# Revisión de seguridad (T114)

**Fecha**: 2026-12-07 · **Alcance**: 002-recepcion-expedientes (portal público sin cuenta,
registro presencial, bandeja, almacenamiento de documentos y correo), sobre el repositorio.
Cada punto indica cómo se comprobó. `[x]` es un punto comprobado; `[ ]` es un punto
**pendiente**, con el motivo. La revisión de 001 está en
[la checklist de seguridad de 001](../../001-base-administracion/checklists/seguridad.md) y sus
puntos (cabeceras, CSRF, `trust proxy`, cookie de sesión) siguen vigentes.

> Esta revisión se hizo **sin ejecutar Docker en la máquina de desarrollo**: lo que exige el
> sistema levantado (búsqueda en los registros de una corrida E2E, `gitleaks` local) queda
> pendiente y se indica abajo.

## Archivos recibidos

- [x] **Validación por contenido, no por nombre ni por tipo declarado.** El tipo real sale de la
  firma del archivo (`file-type`): solo PDF o ZIP; un ejecutable con nombre `.pdf` se rechaza
  (`TIPO_NO_PERMITIDO`). Lo comprueba [`validador-documento.test.ts`](../../../backend/tests/unit/recepcion/validador-documento.test.ts)
  y la E2E de presentación virtual.
- [x] **Contenido activo.** Un PDF con `/OpenAction` o JavaScript se rechaza
  (`PDF_CONTENIDO_ACTIVO`), también dentro de un ZIP, nombrando la entrada. Lo comprueba la
  misma prueba unitaria. Los PDF cifrados (`PDF_PROTEGIDO`) o ilegibles (`PDF_ILEGIBLE`) también
  se rechazan.
- [x] **ZIP: sin descomprimir al disco y con límites.** Cifrado, anidado, con archivos que no son
  PDF, con más de 50 entradas o dañado: rechazados con su motivo.
- [x] ***Zip bombs*.** Una bomba con tamaños reales y otra con **tamaños falsos en la cabecera**
  se rechazan con `ZIP_DEMASIADO_GRANDE` sin leer más de 60 MB (la prueba lo verifica).
- [x] **413 de Caddy.** Un cuerpo de 12 MB a las dos rutas de adjuntos lo rechaza Caddy, no el
  backend, y uno de 9 MB llega al backend. Lo comprueba
  [`e2e/limites-proxy.spec.ts`](../../../e2e/limites-proxy.spec.ts) (T067).
- [x] **Documentos de escritura única y de solo lectura.** El paso del temporal al definitivo usa
  `link`, que falla si el destino existe; el archivo queda con permiso 0440 y la tabla de
  documentos rechaza `UPDATE` y `DELETE` con un disparador. Lo comprueban
  [`almacen-documentos.test.ts`](../../../backend/tests/integration/recepcion/almacen-documentos.test.ts)
  y las pruebas de migraciones.
- [x] **Huella verificada antes de servir.** `leerVerificado` lee el archivo, compara el SHA-256 y
  solo entonces entrega esos mismos bytes; si no coincide, responde 500 `DOCUMENTO_ALTERADO` sin
  enviar ni un byte y deja el evento. Se comprobó con
  [`integridad-documentos.test.ts`](../../../backend/tests/integration/recepcion/integridad-documentos.test.ts)
  y **rompiendo el código a propósito** (sin verificar la huella, la prueba falla): ver
  [`002-desviacion-tdd-y-mutaciones.md`](../../../docs/05-evidencias/reportes/002-desviacion-tdd-y-mutaciones.md).
  Las descargas llevan `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`.
- [x] **Nada se borra.** La verificación (`verificar-documentos`) y la limpieza de temporales
  reportan o borran solo lo temporal; los huérfanos se reportan y **no se borran**.

## Clave de consulta, código y token

- [x] **La clave de consulta solo existe como Argon2id.** Se muestra una vez, en la respuesta del
  registro; en la base queda `$argon2id$…` y nunca la clave
  ([`registrar-expediente.test.ts`](../../../backend/tests/integration/recepcion/registrar-expediente.test.ts),
  líneas del hash). La reimpresión y el reenvío se arman **sin** la clave.
- [x] **Censura de token, código y clave en los registros (configuración).** pino censura
  `x-token-envio`, `idempotency-key`, `claveConsulta`, `codigoVerificacion`, `tokenEnvio` y las
  contraseñas ([`RUTAS_REDACTADAS`](../../../backend/src/shared/http/app.ts)); no hay `console.*` con
  datos personales en `backend/src` ni en `frontend/src`.
- [ ] **Censura comprobada en los registros de una corrida E2E.** *Pendiente*: exige levantar el
  sistema. Procedimiento: tras la suite E2E, `docker compose logs backend` y buscar el último
  código de verificación (Mailpit), una clave de consulta y un token de envío; esperado, 0
  coincidencias.
- [x] **Código de verificación con HMAC y token de un solo uso.** El código se guarda firmado
  (`SECRETO_VERIFICACION`), vence a los 10 minutos y tiene 5 intentos; el token de envío viaja en
  una cabecera, nunca en una cookie. Pruebas: `verificacion-correo.test.ts` y `portal-publico.test.ts`.
- [x] **AAD del contenido cifrado de los correos.** AES-256-GCM con el **id del envío como dato
  autenticado**: descifrar con otro id o alterar un byte falla, y una llave de otro tamaño se
  rechaza ([`aes-gcm.cifrador.test.ts`](../../../backend/tests/unit/notificaciones/aes-gcm.cifrador.test.ts)).
  El contenido se borra al terminar el envío (restricción de la tabla).

## Portal público

- [x] **La cookie de sesión se ignora en `/publico/*`.** Con la cookie válida de un operador, el
  portal sigue siendo anónimo
  ([`rutas-publicas-sin-sesion.test.ts`](../../../backend/tests/integration/recepcion/rutas-publicas-sin-sesion.test.ts)).
- [x] **Límites por IP y por correo, y varios CGNAT.** Códigos, confirmaciones, adjuntos, envíos
  y consultas de cargo tienen tope por IP; los códigos, además, por correo. Un `X-Forwarded-For`
  con varias IP no permite falsificar el origen: cuenta la que pone el proxy
  ([`limites-publicos.test.ts`](../../../backend/tests/integration/recepcion/limites-publicos.test.ts)).
  Quienes comparten una IP (operadores móviles) se ven por el tope de la IP: por eso los valores
  son configurables y están **pendientes de validación por el instituto** (research D8; README).
- [x] **Idempotencia.** Una misma `Idempotency-Key` devuelve el mismo expediente y no repite el
  correo; solo la respeta su dueño. La prueba de T084 se comprobó rompiendo la regla.
- [x] **Roles.** Registro presencial y bandeja solo para el operador de Mesa de Partes: otro rol
  recibe 403 y queda `ACCESO_DENEGADO` (pruebas de integración y E2E).

## Secretos y dependencias

- [x] **Secretos fuera del repositorio.** `SECRETO_VERIFICACION`, `CLAVE_CIFRADO_NOTIFICACIONES`
  y `SMTP_CLAVE` están vacíos en `.env.example` y se generan por instalación (README §2);
  `perf/credenciales.json` está en `.gitignore` y los scripts k6 no llevan credenciales.
- [x] **Mailpit solo fuera de producción.** No aparece en `docker-compose.yml` (la CI lo
  comprueba) y, con `NODE_ENV=production` y `SMTP_SERVIDOR=mailpit`, el backend no arranca.
- [x] **`gitleaks` en la CI.** Corre en cada push ([`ci.yml`](../../../.github/workflows/ci.yml),
  job "Búsqueda de secretos"); la CI de las fases 1 a 5 está en verde.
- [ ] **`gitleaks` sobre los archivos de la fase 6.** *Pendiente*: el ejecutable no está en esta
  máquina; se comprueba con el primer push de estos cambios (`perf/`, `docs/`, README).
- [x] **`npm audit --omit=dev --audit-level=high`, el umbral de la CI.** Frontend: 0
  vulnerabilidades. Backend: **0 altas o críticas**; 2 **moderadas** transitivas
  (`node-pg-migrate` → `glob` 13.0.7 → `minimatch` 10.2.6: denegación de servicio con patrones
  glob y `ignore`). Solo corren al aplicar migraciones, con archivos del propio repositorio. No se
  actualizaron para no cambiar versiones exactas sin probarlas; queda como **seguimiento** para
  la próxima actualización de dependencias.

## Pendiente con el instituto

- [ ] **Cuenta SMTP exclusiva del sistema (requisito de despliegue, research D13).** *Pendiente
  con el instituto*: la cuenta debe ser exclusiva, sin copia en "Enviados" o con ese buzón
  restringido a TI, porque el primer correo del cargo lleva la clave de consulta. Está en el
  README (§2), en `.env.example` y en el ADR-013. Hasta que se cumpla, el sistema no debe usarse
  con personas reales.
- [ ] **Texto legal del aviso de finalidad de los datos.** *Pendiente de validación
  institucional* (Ley N.° 29733); el texto actual es provisional y se marca como tal en pantalla.
