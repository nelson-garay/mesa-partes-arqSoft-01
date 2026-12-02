# Investigación (Fase 0): Base y administración del sistema

**Funcionalidad**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Fecha**: 2026-12-01

Cada decisión respeta el stack de ADR-008, la API REST de ADR-009, el monolito modular de
ADR-001 y la Clean Architecture por módulo de ADR-002. No se agregan contenedores ni servicios
nuevos (Principio VI).

---

## D1. Almacenamiento de contraseñas y reglas de FR-033

**Decisión**

- Hash con **Argon2id** (paquete `argon2`), con sal aleatoria por contraseña incluida en el
  hash codificado (formato PHC). Parámetros iniciales: memoria 19 MiB (`memoryCost=19456`),
  `timeCost=2` y `parallelism=1`, todos configurables por variable de entorno. Si los parámetros
  cambian, el hash se recalcula en el siguiente inicio de sesión exitoso (`needsRehash`).
- Antes de validar y de calcular el hash, la contraseña se **normaliza a Unicode NFKC**. No se
  recortan espacios ni se trunca.
- Reglas de FR-033, aplicadas en el dominio del módulo Administración (`politica-contrasena.ts`):

  | Regla | Valor | Fuente |
  |---|---|---|
  | Longitud mínima | 15 caracteres (configurable) | NIST SP 800-63B rev. 4: mínimo de 15 cuando la contraseña es el único factor |
  | Longitud máxima | 128 caracteres (FR-033) | NIST: permitir al menos 64; el tope evita abusos de cómputo |
  | Composición | Sin reglas (no se exigen mayúsculas, números ni símbolos) | NIST: no imponer reglas de composición |
  | Caracteres | Se aceptan espacios, tildes y cualquier carácter Unicode imprimible | NIST: aceptar espacios y Unicode |
  | Lista de bloqueadas | Contraseñas comunes + términos del instituto (nombre del IES, "hierro pozo", "ayacucho", "mesa de partes", etc.), comparadas tras normalizar (NFKC, minúsculas, sin tildes) | NIST: comparar contra una lista de contraseñas comunes o comprometidas |
  | Distinta del nombre de usuario | Comparación tras normalizar; también se rechaza si la contraseña contiene el nombre de usuario (FR-033) | NIST: rechazar valores específicos del contexto |
  | Distinta de la asignada | Al cambiarla, la nueva no puede ser la asignada por el administrador (se compara con su hash) | FR-033 |
  | Vencimiento | Ninguno; solo cambia por reasignación o por decisión del usuario | NIST: no exigir cambios periódicos |

- La lista de bloqueadas son dos archivos versionados en `backend/config/` (contraseñas comunes y
  términos institucionales), cargados al arrancar. Se puede ampliar sin cambiar código.
- El mensaje de rechazo indica el motivo (longitud mínima o máxima, lista de bloqueadas, contiene
  el nombre de usuario o es igual a la asignada), como recomienda NIST.
- La política se aplica igual a toda contraseña: la que elige el usuario, la que asigna el
  administrador y la del administrador inicial (`crear-admin-inicial`). Por eso la política y la
  lista de bloqueadas forman parte de los fundamentos (Fase 2 de las tareas).

**Motivo**: Argon2id es el algoritmo recomendado por OWASP y su uso de memoria lo hace resistente
a ataques con GPU. Con estos parámetros, un hash tarda decenas de milisegundos en un servidor
modesto, muy dentro de SC-007.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| bcrypt | Solo usa los primeros 72 bytes. Con frases largas y tildes (2 bytes en UTF-8) truncaría la contraseña, y NIST prohíbe truncar |
| scrypt (`node:crypto`) | Es válido y no necesita dependencias, pero sus parámetros son menos claros de ajustar y OWASP lo pone por debajo de Argon2id |
| PBKDF2 | No usa memoria, así que es más vulnerable a GPU; necesita cientos de miles de iteraciones |
| Reglas de composición y vencimiento cada 90 días | Contradicen NIST SP 800-63B rev. 4 y la decisión del responsable registrada en la spec |

---

## D2. Sesión del personal (FR-001 a FR-008, FR-032) — **arquitectónica → ADR-010**

**Decisión**: sesión en el servidor, guardada en PostgreSQL (tabla del módulo Administración),
con una cookie que solo lleva un identificador opaco.

- **Token**: 32 bytes aleatorios (`crypto.randomBytes`). En la base de datos se guarda solo su
  hash SHA-256, nunca el token. Se genera un token nuevo en cada inicio de sesión, lo que evita
  que alguien fije la sesión de otro de antemano.
- **Cookie**: `__Host-sesion`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, sin dominio.
  JavaScript no puede leerla, lo que limita el daño de un XSS.
- **CSRF**: además de `SameSite=Strict`, toda petición que modifique datos debe llevar la
  cabecera `X-Requested-With: mesa-partes` y un `Origin` igual al del sistema; si no, `403`.
- **Inactividad (FR-003)**: la sesión expira tras `SESION_INACTIVIDAD_MINUTOS` (30 por defecto)
  sin peticiones. La última actividad se actualiza como máximo una vez por minuto, para no
  escribir en cada petición.
- **Duración máxima**: 12 horas desde el inicio de sesión (configurable), para no mantener
  sesiones abiertas de una jornada a otra. Es un valor inicial pendiente de validación por el
  instituto.
- **Validación en cada petición**: el middleware de `src/shared/http` llama al puerto
  `VerificadorSesion`, que implementa Administración. Este lee la sesión, el estado del usuario
  y su asignación vigente en **una sola consulta indexada**, así que los cambios de rol, de área
  o la desactivación se aplican a la siguiente petición, sin esperar a que la sesión expire
  (caso límite "cambio de rol con sesión abierta").
- **Desactivación (FR-008)**: desactivar un usuario cierra todas sus sesiones abiertas en la
  misma transacción (`motivo_cierre = USUARIO_DESACTIVADO`). Reasignar la contraseña también las
  cierra.
- **Cambio obligatorio (FR-032)**: si `debe_cambiar_contrasena` está activo, el middleware solo
  permite `GET /sesion`, `PUT /sesion/contrasena` y `DELETE /sesion`; cualquier otra ruta
  responde `403` con el código `CAMBIO_CONTRASENA_REQUERIDO`.
- **Bloqueo (FR-007)**: la tabla `usuario` lleva `intentos_fallidos` y `bloqueado_hasta`. El
  quinto fallo seguido fija `bloqueado_hasta = ahora + 15 min` y registra `CUENTA_BLOQUEADA`.
  Durante el bloqueo no se verifica la contraseña. Un inicio exitoso reinicia el contador. El
  fin del bloqueo se registra como `CUENTA_DESBLOQUEADA` en el siguiente intento posterior al
  vencimiento (no hace falta un proceso aparte para eso); su `detalle` incluye `bloqueadoHasta`,
  la hora real en que venció el bloqueo, porque la `fecha_hora` del evento es la del intento.
- **Mismo mensaje y mismo tiempo (FR-006)**: si el usuario no existe se calcula igualmente un
  hash Argon2id de relleno, para que el tiempo de respuesta no revele si existe.
- **Límite por IP**: además, `express-rate-limit` en memoria (un solo proceso) permite
  `RATE_LIMIT_SESION` intentos de inicio de sesión (30 por defecto) por IP cada 15 minutos, para
  frenar ataques contra muchas cuentas a la vez. El valor es configurable: el entorno de la
  prueba k6 lo sube, porque todos los usuarios virtuales salen de una misma IP.
- **IP real detrás de Caddy**: Express se configura con `trust proxy` = 1 (un solo proxy de
  confianza, Caddy), así que `req.ip` es la IP del cliente que Caddy pone en
  `X-Forwarded-For`, y no la de Caddy. Caddy reemplaza esa cabecera con la IP real (no se le
  configura `trusted_proxies`), de modo que un cliente no puede falsificarla. Sin esto, todo el
  personal compartiría la IP de Caddy y el límite pasaría a ser global para la institución.

**Motivo**: permite invalidar sesiones al instante (FR-008) y aplicar el rol vigente en cada
petición. Usa PostgreSQL, que ya existe, y deja Redis como copia temporal prescindible
(ADR-006). Con el personal reducido del instituto, una consulta indexada por petición no afecta
a SC-007.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| JWT sin estado | No se puede revocar al instante al desactivar un usuario (FR-008). Si se guarda en `localStorage` queda expuesto a XSS, y si se agrega una lista de revocación se pierde la ventaja de no tener estado |
| Sesiones en Redis | Redis es una caché prescindible (ADR-006); un reinicio sin persistencia cerraría todas las sesiones. Además mezclaría datos de seguridad con datos temporales |
| `express-session` + `connect-pg-simple` | Es viable, pero guarda la sesión como un JSON opaco fuera del dominio. Cerrar todas las sesiones de un usuario y hacer cumplir FR-032 resulta más limpio con una tabla propia del módulo |
| Sesión en la memoria del proceso | Se pierde al reiniciar el contenedor (ADR-007 lo reinicia automáticamente) |

---

## D3. Historial con huellas encadenadas y verificación (ADR-003, FR-026 a FR-030)

**Decisión**

- **Cadena global**: cada evento tiene una `secuencia` sin huecos y
  `hash = SHA-256(hash_anterior ‖ JSON canónico del evento)`. El JSON canónico sigue RFC 8785
  (paquete `canonicalize`), de modo que el mismo contenido siempre produce la misma huella. El
  primer evento usa como `hash_anterior` 32 bytes en cero.
- **Orden y concurrencia**: el evento se inserta en la misma transacción que la operación
  (ADR-011). Antes de insertar se toma `pg_advisory_xact_lock(<clave del historial>)`, se lee el
  último `(secuencia, hash)` y se inserta el siguiente. El bloqueo se libera al confirmar la
  transacción. Por eso, el registro del evento es **el último paso** de cada caso de uso, y así
  el bloqueo dura lo mínimo.
- **Protección en la base de datos**:
  - la aplicación se conecta con el rol `app_mesa_partes`, que solo tiene `INSERT` y `SELECT`
    sobre `historial.evento` (sin `UPDATE`, `DELETE` ni `TRUNCATE`);
  - un disparador rechaza cualquier `UPDATE` o `DELETE` sobre esa tabla;
  - las migraciones corren con otro rol, `migrador`.
- **Ancla externa (tras cada evento)**: es el *registro externo de control* que mencionan
  FR-029 y SC-002 de la spec. Cuando se confirma la transacción que registró un
  evento, `RegistrarEventoUseCase` agrega con `despuesDeConfirmar` (ADR-011) una línea
  `fecha|secuencia|hash` a un archivo de solo anexar en el volumen de archivos
  (`HISTORIAL_ANCLA_RUTA`, por defecto `/datos/historial/anclas.log`), que se incluye en los
  respaldos. Las pruebas usan una ruta temporal.
  - Si la transacción se revierte, no se anexa nada; el ancla nunca contiene eventos que no
    existen.
  - Las escrituras se serializan en una cola dentro del proceso. Como dos transacciones pueden
    confirmar casi a la vez, las líneas pueden quedar fuera de orden; la verificación las indexa
    por `secuencia`, así que el orden del archivo no importa.
  - Si la escritura del ancla falla después de confirmar, la operación ya está hecha: se
    registra el error en el log de la aplicación y la siguiente verificación informa ese evento
    como `SIN_ANCLA` (resultado `ERROR`).
  - Con una línea por evento, el ancla guarda la huella de **cada** evento confirmado. Quien
    altere, borre o inserte eventos y vuelva a calcular toda la cadena no puede hacer coincidir
    las huellas con el ancla. La única ventana sin cubrir son los milisegundos entre la
    confirmación y la escritura de la línea.
  - Límite: quien controle a la vez la base de datos y el volumen del ancla puede alterar ambos;
    para eso están los respaldos fuera del servidor (Principio VI).
- **Verificación**:
  - Una tarea **pg-boss** programada (`historial.verificar-integridad`, `0 2 * * *`, zona
    `America/Lima`) y la misma tarea a pedido del administrador
    (`POST /api/v1/historial/verificaciones`, responde `202`).
  - Recorre la tabla en lotes de 5 000 eventos ordenados por `secuencia`, recalcula cada huella,
    comprueba que no falten secuencias y compara cada evento con su línea del ancla:
    - huella recalculada distinta de la guardada → `HUELLA_INVALIDA`;
    - hueco en la secuencia → `SECUENCIA_FALTANTE`;
    - huella guardada distinta de la del ancla, o una secuencia del ancla que ya no existe en la
      tabla (borrado o inserción con la cadena recalculada) → `NO_COINCIDE_CON_ANCLA`;
    - evento sin línea en el ancla, o ancla ausente → `SIN_ANCLA`.
  - Resultado: `ALTERADA` si hay alguno de los tres primeros tipos; `ERROR` si solo hay
    `SIN_ANCLA` o la verificación no pudo completarse; `CORRECTA` en otro caso. Se registra en
    `verificacion_integridad` y como el evento `INTEGRIDAD_VERIFICADA`, `INTEGRIDAD_ALTERADA` o
    `INTEGRIDAD_ERROR` (FR-029: toda verificación queda registrada con su resultado).
  - Si el resultado es `ALTERADA` o `ERROR`, crea una `alerta_integridad` (FR-029): con la
    primera secuencia afectada si hay alteración, o con el motivo del error. Así, borrar o vaciar
    el ancla no pasa inadvertido. La respuesta de inicio de sesión de cada administrador incluye las alertas sin
    revisar, hasta que un administrador marca la alerta como revisada (lo que también genera un
    evento).
- **Worker**: los consumidores de pg-boss corren **dentro del proceso de la API Backend**. Así
  se resuelve el pendiente "Worker de notificaciones" del C4 nivel 2.
- **Uso por otros módulos (FR-030)**: el `index.ts` de Historial expone
  `registrarEvento(evento)`. Los demás módulos lo usan a través de su propio puerto
  `RegistroHistorial` y un adaptador, como en el módulo de referencia Derivación.

**Motivo**: la cadena detecta la alteración, el borrado o la inserción en cualquier punto, y el
ancla por evento detecta además que alguien haya recalculado la cadena completa o borrado los
últimos eventos (SC-002). El bloqueo serializa solo el último paso de cada transacción, lo cual es aceptable con
unos 30 usuarios simultáneos (AC06). Los permisos y el disparador impiden modificar eventos
desde la aplicación (FR-028).

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Encadenar después, con un proceso en segundo plano | Mientras no se encadena, un evento podría alterarse sin que se detecte |
| Una cadena por expediente o por entidad | Reduce la espera entre transacciones, pero no detecta el borrado de una cadena completa y complica la verificación. Se puede reconsiderar si la carga lo exige |
| Firmar los eventos con una clave del servidor (HMAC) | La clave estaría en el mismo servidor y no aporta frente a quien lo controle; además complica la rotación de claves. La cadena más el ancla externa es suficiente para AC03 |
| Una tabla de auditoría alimentada por disparadores de PostgreSQL | No captura el actor, el rol ni el área de forma confiable, y desplaza la lógica fuera del dominio |
| Blockchain o un servicio externo de sellado de tiempo | Contradice RC02 y el Principio VI |

---

## D4. Acceso a datos en PostgreSQL y migraciones

**Decisión**

- Driver **`pg` (node-postgres)** con SQL parametrizado dentro de los repositorios. Es lo que
  establece `docs/03-diseño-de-software/patrones-de-diseño.md` (patrón Repository).
- **Migraciones** con `node-pg-migrate`, escritas en SQL. Se versionan en
  `backend/migrations/` y se ejecutan con el rol `migrador` al arrancar el contenedor (paso
  previo) o con `npm run migrar`.
- **Roles de la base de datos**: un script de inicialización de PostgreSQL
  (`postgres/initdb/01-roles.sh`, montado en `/docker-entrypoint-initdb.d`) corre como
  superusuario solo la primera vez que se crea el volumen `pg-datos`. Crea los roles `migrador`
  (dueño de los esquemas, con `CREATE` sobre la base) y `app_mesa_partes` con las contraseñas de
  `DB_MIGRADOR_PASSWORD` y `DB_APP_PASSWORD`, y el esquema `pgboss` con `app_mesa_partes` como
  dueño, para que pg-boss cree y actualice sus propias tablas. Así las migraciones, que corren
  como `migrador`, no necesitan crear roles.
- **Nada se borra (FR-031)**: el rol `app_mesa_partes` recibe solo `SELECT`, `INSERT` y `UPDATE`
  sobre las tablas de `administracion` (y solo `SELECT` e `INSERT` sobre `historial.evento`);
  nunca `DELETE` ni `TRUNCATE`.
- **Un esquema de PostgreSQL por módulo** (`administracion`, `historial`) y el esquema `pgboss`
  propio de pg-boss. Así la regla "un módulo no accede a las tablas de otro" se ve en el SQL y
  puede revisarse en el código.
- Las restricciones de integridad (unicidad normalizada, `CHECK`, rangos sin superposición con
  `btree_gist`) viven en la base de datos, además de en el dominio.

**Motivo**: SQL explícito, sin capas que oculten las transacciones, los bloqueos ni las
restricciones de exclusión que necesitan D3, D6 y D7. Son pocas dependencias y el equipo ya
conoce `pg`.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Prisma | Genera su propio cliente y sus migraciones; los disparadores, los permisos por rol, las restricciones de exclusión y el bloqueo consultivo quedan fuera de su modelo. Tiende a filtrar tipos del ORM hacia el dominio |
| TypeORM | Acopla las entidades del dominio a decoradores del ORM, lo que rompe la regla de dependencia (ADR-002) |
| Kysely o Knex (query builder) | Es viable, pero agrega otra dependencia sin una necesidad concreta; los repositorios son pocos y el SQL es simple |

---

## D5. Validación de las entradas de la API

**Decisión**: **zod** en `presentation/<recurso>.schema.ts` de cada módulo, como indica el
diseño interno de módulos.

- Un middleware común en `src/shared/http` valida `body`, `params` y `query`, y responde `400`
  con el formato `application/problem+json` (RFC 9457) y mensajes en español por campo.
- El contrato es el archivo OpenAPI 3.1 escrito a mano
  ([contracts/openapi.yaml](contracts/openapi.yaml)), como exige ADR-009, y se copia a
  `backend/openapi/`.
- Las **pruebas de contrato** (Jest con `jest-openapi`) comprueban que las respuestas reales
  cumplen el OpenAPI, de modo que zod y el contrato no se separen.
- Las reglas del negocio (unicidad, último administrador, política de contraseña) **no** van en
  zod: se validan en el dominio y responden `409` o `422`.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Generar el OpenAPI desde zod (`zod-to-openapi`) | El contrato debe poder revisarse en la spec antes de programar (Principio III); generarlo desde el código invierte ese orden |
| `express-openapi-validator` como único validador | Ata la validación al documento y da mensajes poco claros en español; el diseño ya define `.schema.ts` por módulo |
| Joi o class-validator | class-validator necesita decoradores; zod infiere los tipos de TypeScript y no tiene dependencias |

---

## D6. Ediciones simultáneas de un mismo registro

**Decisión**: **bloqueo optimista** con una columna `version` (entero) en `usuario`, `area` y
`tipo_tramite`.

- `GET` devuelve `ETag: "<version>"`. Toda modificación exige `If-Match`: si falta, responde
  `428`; si no coincide, responde `412` con el código `REGISTRO_MODIFICADO`.
- El `UPDATE ... WHERE id = $1 AND version = $2` incrementa la versión. Si no afecta a ninguna
  fila, hubo un conflicto.
- La interfaz muestra: "Otro administrador modificó este registro. Recargue para ver los
  cambios".
- Las reglas que cruzan registros usan bloqueos dentro de la transacción:
  - **Último administrador (FR-016)**: `SELECT ... FOR UPDATE` sobre las asignaciones vigentes
    con rol de administrador, para que dos administradores no puedan desactivarse entre sí a la
    vez.
  - **Área en uso (FR-020)**: `FOR UPDATE` sobre el área mientras se comprueban sus usuarios y
    tipos de trámite.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Gana el último que guarda | Pierde cambios sin avisar y deja eventos con valores "anteriores" que no son reales |
| Bloqueo pesimista desde que se abre el formulario | Deja registros bloqueados si el administrador abandona la pantalla; necesita gestionar tiempos de expiración |
| Comparar la fecha de modificación | Puede colisionar si dos cambios caen en el mismo milisegundo; un contador es exacto |

---

## D7. Versionado de las condiciones de los tipos de trámite (FR-023, FR-024)

**Decisión**: separar la identidad del tipo de su **versión de condiciones**.

- `tipo_tramite` guarda la identidad estable (nombre, estado, `version` para D6).
- `condicion_tipo_tramite` guarda cada versión inmutable: `numero_version`, requisitos (`jsonb`,
  lista ordenada de textos, puede estar vacía), costo (`numeric(10,2)` ≥ 0), plazo en días
  hábiles (> 0), área destino, `vigente_desde`, `vigente_hasta` (nulo si es la vigente) y quién
  la registró.
- Cambiar alguna condición cierra la versión vigente (`vigente_hasta = ahora`) e inserta la
  nueva (`vigente_desde = ahora`) en la misma transacción. Una restricción `EXCLUDE USING gist`
  sobre `tstzrange(vigente_desde, vigente_hasta)` impide que dos versiones se superpongan.
- El `index.ts` de Administración expone `condicionesVigentesEn(tipoId, fecha)` y
  `tiposOfrecibles()`. El futuro módulo Recepción guardará en el expediente el
  `condicion_tipo_tramite.id` vigente al presentarlo, así que un cambio posterior no lo altera
  (FR-024).
- Cambiar solo el nombre del tipo no crea una versión de condiciones; se registra como un
  evento con el valor anterior y el nuevo.
- El **mismo patrón temporal** se usa en `asignacion` (rol + área por periodo), con una
  restricción de exclusión por usuario (FR-012, SC-008).
- **Caché (ADR-006, patrón Decorator)**: `CachedCatalogoRepository` guarda en Redis la lista de
  tipos ofrecibles y de áreas activas (TTL de 5 minutos). Las claves se borran **después de
  confirmar** la transacción que modifica el catálogo, mediante un gancho posterior al commit de
  la unidad de trabajo. Si Redis no responde, se consulta PostgreSQL directamente; la caché nunca
  es obligatoria.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Sobrescribir el tipo y copiar sus condiciones en cada expediente | Duplica datos en cada expediente y no permite responder "qué condiciones regían el día X" (SC-008) |
| Guardar el historial de cambios solo como eventos | Reconstruir el estado desde eventos complica las consultas y mezcla la auditoría con los datos del negocio |
| Tablas temporales del sistema (`SYSTEM VERSIONING`) | PostgreSQL no las trae de forma nativa; las extensiones agregan dependencias que el personal de TI tendría que operar |

---

## D8. Transacción compartida con el Historial (Unit of Work) — **arquitectónica → ADR-011**

`patrones-de-diseño.md` deja este punto "para el plan de la primera spec", y
`diseño-interno-de-modulos.md` §5 lo deja abierto.

**Decisión**: `src/shared/db/unidad-de-trabajo.ts` ofrece `ejecutarEnTransaccion(fn)`.

- Abre una transacción en un cliente de `pg` y la guarda en un **`AsyncLocalStorage`**.
- Los repositorios de todos los módulos obtienen el cliente con `clienteActual()`, que usa el de
  la transacción si hay una abierta y, si no, el pool.
- Historial inserta en **su propia tabla**, pero dentro de la misma transacción. Si el evento
  falla, se revierte toda la operación (Principio I, FR-027).
- Los casos de uso reciben el puerto `UnidadDeTrabajo` por el constructor y no conocen `pg`.
- La unidad de trabajo permite registrar ganchos `despuesDeConfirmar` (por ejemplo, para borrar
  la caché).

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Pasar el cliente `pg` como parámetro por los puertos | Filtra `pg` hacia el dominio y la aplicación, lo que rompe ADR-002 |
| Registrar el evento después del commit, o con una cola o una tabla outbox | El cambio podría quedar sin su evento; el Principio I exige la misma transacción |
| Observer o eventos de dominio en memoria | Es previsto para más adelante; ahora no hay suficientes llamadas repetidas que lo justifiquen |

---

## D9. Otras decisiones menores del esqueleto

| Tema | Decisión | Motivo |
|---|---|---|
| Versión de Node.js | Node.js 26 LTS | Versión LTS activa en diciembre de 2026 |
| Framework HTTP | Express 5 | ADR-008; maneja de forma nativa los errores de los manejadores `async` |
| Base de datos | PostgreSQL 18 (imagen oficial) | ADR-008; soporta `btree_gist` y `pg_advisory_xact_lock` |
| Cabeceras de seguridad | `helmet` | Agrega CSP, HSTS y `nosniff` sin configuración compleja |
| Registros de la aplicación | `pino` en JSON, sin datos personales ni contraseñas | Es rápido; se excluyen `body.contrasena*` con `redact` |
| Pruebas de integración | Jest + Testcontainers (`@testcontainers/postgresql`, `@testcontainers/redis`) | PostgreSQL real, igual en local y en la CI |
| End-to-end | Playwright contra `docker compose` levantado en la CI | Prueba el flujo completo a través de Caddy |
| Frontend | React + Vite + React Router; `fetch` con `credentials: 'include'`; pruebas de componentes con Jest + Testing Library | ADR-008; sin librerías de estado adicionales; Jest también en el frontend para no cambiar el stack |
| Calidad estática | ESLint (typescript-eslint), Prettier, `tsc --noEmit` y dependency-cruiser | Exigencias de la constitución (Principio VII) y del C4 nivel 3, regla 6 |
| Administrador inicial | Comando `npm run crear-admin-inicial` que pide el usuario, el nombre y el área inicial y crea la cuenta con `debe_cambiar_contrasena = true`; el evento se registra con el actor `SISTEMA` | Caso límite "primer acceso"; no hay contraseñas por defecto en el repositorio |
| Hora | Contenedores con `TZ=America/Lima`; columnas `timestamptz` | Constitución: hora oficial del servidor |
