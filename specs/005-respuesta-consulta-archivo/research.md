# Investigación y decisiones: Respuesta del área, consulta de seguimiento y archivo (005-lite)

**Plan**: [plan.md](plan.md) · **Spec**: [spec.md](spec.md)

Cada decisión tiene la forma *Decisión · Justificación · Alternativas descartadas*. No quedan
`NEEDS CLARIFICATION`: lo que depende del instituto está marcado **[PENDIENTE]** y se resuelve con
valores configurables (D10), no con suposiciones (Principio III).

Lo verificado en el código existente, que fundamenta varias decisiones:

- `Caddyfile`: no define `trusted_proxies`, así que Caddy reemplaza el `X-Forwarded-For` del cliente;
  `backend/src/shared/http/app.ts` fija `trust proxy` = 1.
- `backend/src/modules/recepcion/presentation/limites.middleware.ts`: los límites públicos de 002 usan
  `express-rate-limit` **en la memoria del proceso**, con ventanas fijas (decisión de ADR-014).
- Redis 8 está en Compose, pero solo como caché prescindible (ADR-006; `src/shared/cache.ts`).
- `recepcion.expediente.clave_consulta_hash` guarda Argon2id (`CHECK ... LIKE '$argon2id$%'`); el
  código es único (`expediente_codigo_unico`).
- `derivacion/infrastructure/postgres-derivacion.repository.ts:83`: el bloqueo por expediente es
  `pg_advisory_xact_lock(hashtextextended('derivacion:' || expediente_id, 0))`.
- `derivacion.derivacion` es inmutable salvo las columnas de estado (disparador `proteger_derivacion`).
- `recepcion.expediente` fija `derivado_en` una sola vez (migración 008): es el **precedente** de una
  marca de una escritura en una tabla ajena.
- El catálogo de acciones del historial está en código (`historial/domain/evento.ts`); no hay `CHECK` en
  la base. `notificaciones.envio.plantilla` sí tiene `CHECK` (migración 007).

---

## D1. Módulos, puertos y dependencias (pregunta 1)

**Decisión.** Tres lugares, con una sola regla de dependencias.

| Parte | Módulo | Por qué ahí |
|---|---|---|
| Respuesta (historia 1) y conformidad (historia 2) | **`respuestas`** (nuevo) | Son actos del área sobre el expediente, escritos por el personal. Comparten competencia («derivación de atención vigente»), documentos y evento. Es el componente que el C4 ya preveía |
| Consulta pública y contadores de intentos (historia 3) | **`consulta`** (nuevo) | Tiene otra superficie (pública, sin sesión), otro riesgo (enumeración, fuerza bruta) y otro ritmo de cambio. Solo **lee** de los demás; no escribe sus tablas |
| Archivo y vista de archivados (historia 4) | **`derivacion`** (ampliado) | Archivar es una transición del ciclo del expediente. Derivación ya es dueño del bloqueo por expediente, de `SituacionExpediente` y de la regla de acceso (ADR-015); si el archivo viviera en otro módulo, **dos módulos** tendrían que coordinar el mismo bloqueo para decidir entre «archivar» y «derivar/devolver» (SC-010) |

El componente «Respuestas y Consulta» del C4 se **divide en dos módulos**. Se registra en el C4
nivel 3 de este plan.

**Regla de dependencias** (sin imports entre módulos, dentro de ADR-015):

1. El **dominio y la aplicación** de un módulo nunca importan a otro módulo.
2. Cada módulo **declara el puerto que necesita** en su `domain/` (lo que él consume, con sus propios
   tipos).
3. El adaptador del puerto vive en `infrastructure/` y, si el proveedor no depende del consumidor,
   importa **solo el `index.ts`** del proveedor (patrón de `derivacion/infrastructure/recepcion-*.adapter.ts`).
4. Si el proveedor ya depende del consumidor (habría ciclo), el consumidor declara el puerto y
   **`aplicacion.ts` lo inyecta** con una función `crear...(pool)` del proveedor, sin ningún import
   entre ellos (como `AccesoDocumentos`).

Grafo resultante (flecha = «usa»; `⇢` = inyección en `aplicacion.ts`, sin import):

```text
respuestas ──► recepcion (expedientes, archivos)      [index.ts]
respuestas ──► notificaciones (programar aviso)       [index.ts]
respuestas ──► historial                              [index.ts]
respuestas ⇢  derivacion (CompuertaExpediente, AccesoDeArea)   [inyección; derivacion no importa respuestas]

consulta   ──► recepcion (localizar por código, descarga verificada)   [index.ts]
consulta   ──► administracion (nombres de áreas)      [index.ts]
consulta   ──► historial                              [index.ts]
consulta   ⇢  derivacion (SeguimientoPublico)         [inyección]
consulta   ⇢  respuestas (RespuestasPublicas)         [inyección]

derivacion ──► recepcion, administracion, historial   [index.ts, como en 003]
recepcion  ⇢  derivacion (ConsultaAcceso, DocumentosExternos)   [inyección, como en 003]
```

Se prefiere la inyección entre `consulta`, `respuestas` y `derivacion` porque los tres son pares de la
misma capa y así **ninguno** queda importando a otro: `dependency-cruiser` (`sin-ciclos`,
`modulos-por-index`) se mantiene en verde sin excepciones.

**Puertos nuevos** (detalle y firmas en [contracts/api-publica-modulos.md](contracts/api-publica-modulos.md)):

| Declarado por | Puerto | Lo implementa | Para qué |
|---|---|---|---|
| `respuestas` | `CompuertaExpediente` | `derivacion` (`crearCompuertaExpediente(pool)`) | Tomar el bloqueo por expediente y saber si el área tiene atención vigente y si está archivado, **en la misma transacción** que registra la respuesta o la conformidad |
| `respuestas` | `AccesoDeArea` | `derivacion` (`crearConsultaAcceso(pool)`, que lo cumple por estructura), inyectada | Regla de acceso del personal (FR-028) y `voucher`: `accesoDeArea(expedienteId, areaId)` → `{ datos, documentos, voucher, archivado }`. Evita tipar la dependencia con `ConsultaAcceso` de Derivación (ADR-015) |
| `respuestas` | `ConsultaExpedientes` | adaptador sobre `recepcion` | Código, correo para el aviso, condiciones congeladas (costo), `sinVoucher`, existencia de voucher |
| `respuestas` | `ArchivosRespuesta` | adaptador sobre `recepcion` | Subir, confirmar y leer documentos con el almacén de ADR-012 (igual que `ArchivosDerivacion`) |
| `respuestas` | `Notificador` | adaptador sobre `notificaciones` | Encolar el aviso en la transacción (ADR-013) y leer el estado del envío |
| `consulta` | `ExpedientesPublicos` | adaptador sobre `recepcion` | Localizar por código: id, hash de la clave, fecha de ingreso, nombre del tipo de trámite |
| `consulta` | `SeguimientoPublico` | `derivacion` (`crearSeguimientoPublico(pool)`) | Hechos neutros: derivaciones vigentes, recepciones y devoluciones con fecha y área, fecha de archivo |
| `consulta` | `RespuestasPublicas` | `respuestas` (`crearRespuestasPublicas(pool)`) | Respuestas y documentos del expediente, y un documento por id **atado al expediente** |
| `consulta` | `NombresDeAreas` | adaptador sobre `administracion` | Nombre de cualquier área, también desactivada |
| `consulta` | `DescargaVerificada` | adaptador sobre `recepcion` | Leer un documento comprobando su huella |
| `consulta` | `ContadoresDeIntentos` | PostgreSQL (propio) | D2 |
| `consulta` | `VerificadorClave` | Argon2id (propio) | D4 |
| `derivacion` | `ConsultaExpedientes` (ampliado) | adaptador sobre `recepcion` | Nuevo `marcarArchivado(id)` y el filtro de archivados en lotes (D5) |
| `recepcion` | `DocumentosExternos` (ampliado) | `aplicacion.ts` combina fuentes | Varias fuentes: derivación y respuestas (D8) |

**Justificación.** Es lo que 003 ya hizo con éxito (Derivación como fuente de la regla; ADR-015) y evita
una decisión nueva. Separar `consulta` de `respuestas` también permite construir la historia 3 sin
esperar a la 2 y mantener la superficie pública revisable en un solo lugar.

**Alternativas descartadas.**

- *Un solo módulo `respuestas` con consulta pública incluida* (como decía el C4): mezcla escrituras del
  personal con una superficie pública y obliga a que la fase recortable (conformidad) comparta módulo
  con lo crítico.
- *Archivo en un módulo `archivo` propio*: obliga a compartir el bloqueo y la situación del expediente
  con Derivación por un puerto de escritura, y duplica la regla «vigente».
- *`consulta` leyendo las tablas de `derivacion` y `respuestas`*: rompe la regla 3 del C4 nivel 3.
- *Importar `derivacion` desde `respuestas`*: es válido (no hay ciclo), pero deja a `respuestas` atado a
  tipos de otro módulo; la compuerta inyectada mantiene el dominio de `respuestas` puro y permite
  probarlo con un doble.

---

## D2. Contadores de intentos fallidos: PostgreSQL (pregunta 2)

**Decisión.** **PostgreSQL**, en una tabla propia `consulta.contador_intento`. Detalle en **ADR-017**.

**Justificación.**

- **ADR-014 ya descartó Redis para los límites públicos** y ADR-006 define Redis como **prescindible**.
  Un contador de seguridad no puede ser prescindible: si Redis cae, «fallar abierto» deja pasar la
  fuerza bruta y «fallar cerrado» deja sin consulta a todos.
- Redis en Compose tiene un volumen, pero sin garantía de persistencia de cada incremento: un reinicio
  borraría los bloqueos y reabriría el espacio de claves a quien ya estaba bloqueado.
- PostgreSQL ya se respalda, ya está en cada prueba de integración (Testcontainers) y permite una
  sentencia atómica, que es lo que el límite exacto necesita (abajo).
- La carga es baja: una consulta = 1 o 2 sentencias por clave sobre una clave primaria. Con 30
  consultas por segundo (SC-011) es despreciable frente a la verificación Argon2id.

**Esquema** (ver [data-model.md](data-model.md)): una fila por `(tipo, clave)`, con `tipo` = `CODIGO` u
`ORIGEN`, `clave` = HMAC-SHA256 de lo contado, `ventana_desde`, `intentos`, `bloqueado_hasta`.

**«Reservar, verificar, devolver».** Para que el límite sea **exacto aunque lleguen peticiones en
paralelo**, no se cuenta después de fallar, sino **antes de verificar**:

1. **Reservar**: una sentencia `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` por contador que, de forma
   atómica, (a) reinicia la ventana si venció (o si el bloqueo ya expiró), (b) suma 1 al contador y
   (c) si el contador **supera** el máximo, fija `bloqueado_hasta = now() + bloqueo`. Devuelve si la
   petición está permitida.
   **Orden fijo**: primero el contador de **origen** y después el de **código**.
2. Si el **origen** ya está bloqueado (o esta misma reserva lo bloquea), se responde `429` **sin reservar
   ni tocar el contador del código**: un origen bloqueado no puede quemar el contador de un código ajeno.
   Si el origen pasa y el **código** está bloqueado, se **devuelve la reserva del origen** y se responde
   `429`. En ambos casos **no se verifica la clave** (no se gasta Argon2id).
3. **Verificar** la clave (D4).
4. Si la clave es **correcta**, **devolver** la reserva: `intentos = greatest(intentos - 1, 0)` sobre la
   misma ventana. Un acierto no consume cupo; así el límite cuenta **fallos**, como pide FR-017.

Con el máximo en 5, los intentos 1 a 5 se verifican y el **sexto** encuentra el contador en 6, fija el
bloqueo y no se verifica: el escenario «6 intentos fallidos seguidos» de la historia 3. Con 100
peticiones en paralelo, solo 5 llegan a verificar; con «contar después de fallar», las 100 podrían
verificar antes de que el primer fallo se anote.

**Cada reserva y cada devolución es una sentencia autónoma, fuera de la unidad de trabajo** (ADR-011 no
aplica: no es una actuación sobre el expediente). Se ejecuta con el `pool` (autocommit), nunca con
`clienteActual(pool)`: se confirma **antes** de verificar la clave, de modo que **no retiene el candado de
fila durante el Argon2id** (varios administrados tras una misma red no se bloquean entre sí) y **persiste
aunque falle el evento o la actuación**.

**Un fallo de los contadores no abre la consulta**: si la base no responde, la petición falla con el error
genérico (cerrado), no se consulta sin límite.

**Expiración de los bloqueos.** No hay trabajos que «levanten» nada:

- El bloqueo vale **mientras `bloqueado_hasta > now()`** y se evalúa en cada petición con el reloj de la
  base. Al vencer, la siguiente petición reinicia el contador (la sentencia de reserva lo trata como
  ventana nueva).
- Las ventanas son **fijas** (inician con el primer intento); se acepta el pico de hasta el doble en el
  borde de dos ventanas (10 intentos en un instante, no más), documentado como limitación.
- **Limpieza**: una tarea programada con pg-boss (el mismo mecanismo de 002) borra cada hora las filas con
  `bloqueado_hasta` vencido o `ventana_desde` más antigua que la mayor ventana. Sirve para acotar el
  tamaño: un atacante que pruebe códigos inventados crea una fila por código (D3 limita cuántos).
  Si la tarea no corre, **nada se rompe**: solo crece la tabla.
- Los bloqueos **no se extienden** por seguir intentando mientras están activos (los intentos bloqueados
  no suman); así no se perpetúan solos.

**Alternativas descartadas.**

- *Redis*: ver arriba (ADR-006, ADR-014); sumaría una dependencia de disponibilidad y de consistencia a un
  control de seguridad.
- *`express-rate-limit` en memoria* (como 002): se pierde al reiniciar el proceso y no sirve si algún día hay
  más de una instancia; además no distingue «bloqueo por código» de «por IP» con las ventanas de FR-017.
- *Contar después de fallar*: no es exacto bajo concurrencia (ver arriba).
- *Una tabla de intentos individuales y contar con `count(*)`*: crece sin cota y cada consulta paga el
  conteo; el contador agregado hace lo mismo con una fila.

---

## D3. IP de origen detrás de Caddy (pregunta 3)

**Decisión.** Usar **solo `req.ip`**, con la configuración existente (`trust proxy` = 1, Caddy sin
`trusted_proxies`). Nunca leer `X-Forwarded-For` a mano.

**Justificación.**

- Caddy es el **único** servicio que publica puertos (Compose). Sin `trusted_proxies`, Caddy trata
  cualquier `X-Forwarded-For` entrante como no confiable y lo **reemplaza** por la IP real de la conexión.
  Con `trust proxy` = 1, Express toma la **última** dirección de la cadena: la que escribió Caddy. Un
  cliente que mande `X-Forwarded-For: 1.2.3.4` no cambia su origen.
- Es la configuración ya revisada en 001 y 002 (comentario del `Caddyfile`); esta funcionalidad **no la
  cambia** y agrega pruebas que la fijan.

**Tres refuerzos propios de esta funcionalidad:**

1. **IPv6 por prefijo /64**: quien tiene un bloque IPv6 puede rotar entre miles de millones de direcciones
   y esquivar un límite por dirección completa. La clave del contador es el prefijo **/64** para IPv6 y la
   dirección completa para IPv4. Las direcciones IPv4 mapeadas en IPv6 (`::ffff:a.b.c.d`) se normalizan a
   IPv4. Es una función pura de dominio (`origen.ts`), con pruebas de tabla; no se agrega ninguna
   biblioteca.
2. **No se guarda la IP**: el contador y los eventos llevan `HMAC-SHA256(secreto, 'consulta-origen:' ||
   origen)`. Los eventos del historial son inmutables y no se pueden borrar: guardar la IP en claro ahí
   sería un dato personal permanente (Ley 29733). El HMAC permite **correlacionar** intentos del mismo
   origen sin revelar la dirección; la dirección en claro queda solo en el registro de acceso de Caddy
   (stdout, con la rotación del servidor). El secreto es el `SECRETO_VERIFICACION` que ya existe (con un
   prefijo de contexto, para no reutilizar la misma función): no hay secretos nuevos.
3. **Si algún día hay otro proxy delante de Caddy** (un CDN, un balanceador), `trust proxy` y
   `trusted_proxies` deben cambiar **juntos**; queda como nota en el `README` y en ADR-016. Si no, todos
   los visitantes compartirían un origen y el bloqueo por origen afectaría a todos.

**Limitación aceptada** (de la spec): varios administrados detrás de una misma red comparten el límite por
origen. Los 20 intentos fallidos por hora son holgados para eso.

**Pruebas**: integración con `supertest` (sin Caddy) enviando `X-Forwarded-For` falsificado con una cadena
de dos entradas; E2E existente `limites-proxy.spec.ts` se amplía a la consulta (con Caddy real, **fuera de
este plan**).

**Alternativas descartadas.**

- *Leer `X-Real-IP` o la primera dirección de `X-Forwarded-For`*: la primera es la que controla el
  cliente.
- *`trust proxy = true`*: confía en toda la cadena y permite falsificar el origen.
- *Guardar la IP en claro*: ver arriba.

---

## D4. Respuestas indistinguibles (pregunta 4) — ADR-016

**Decisión.** Hacer **el mismo trabajo** para código inexistente y para clave incorrecta, y devolver **una
sola forma de respuesta**.

**Mismo trabajo, paso a paso** (en `ConsultarSeguimientoUseCase`; el orden es fijo):

1. **Validar la forma** de código y clave con `zod`. Si la forma es inválida, el trabajo siguiente se
   hace igual con valores de relleno; no hay un camino «rápido» por malformado.
2. **Reservar** los contadores en el orden de D2: **origen** y luego **código**; si el origen está
   bloqueado, `429` sin tocar el código. El contador de **código** se reserva también cuando el código no
   existe: así el bloqueo no revela existencia.
3. **Localizar** el expediente por código (una lectura por índice único). Puede devolver nada.
4. **Verificar con Argon2id siempre**: contra el hash real si existe, o contra un **hash simulado** si no.
   El hash simulado se calcula **una vez al arrancar**, con los mismos parámetros de Argon2id que usa
   Recepción (`ARGON2_MEMORIA_KIB`, `ARGON2_ITERACIONES`), de una clave aleatoria que se descarta. El
   resultado se ignora si el hash era el simulado.
5. **Devolver la reserva** solo si la clave fue correcta.
6. **Registrar el evento de la denegación**: con expediente asociado si existe; en la auditoría de
   accesos (sin expediente) si no. **Una escritura en ambos casos.**
7. Responder con el cuerpo genérico.

**Comparación de tiempo constante.** La comparación de la clave la hace `argon2.verify`, que usa la
comparación de tiempo constante de la biblioteca de referencia de Argon2. No se escribe una comparación
propia. El **hash simulado** hace que el tiempo dominante (Argon2id, decenas de milisegundos) sea el mismo.
Lo que resta (una lectura por índice y una escritura) es del orden de milisegundos y similar en ambos
casos; la prueba de SC-005 compara **distribuciones** de tiempo, no valores sueltos.

**Una sola forma de respuesta.**

| Caso | Estado HTTP | Código de error | Mensaje |
|---|---|---|---|
| Código inexistente, clave incorrecta, forma inválida, documento de otro expediente, documento inexistente | `401` | `CONSULTA_NO_AUTORIZADA` | «El código o la clave no son correctos» |
| Bloqueo por código **o** por origen | `429` | `CONSULTA_BLOQUEADA` | «Se hicieron demasiados intentos. Vuelva a intentarlo más tarde.» (sin hora, sin `Retry-After`) |

- Mismo cuerpo `application/problem+json`, mismas cabeceras (`Cache-Control: no-store`), **sin
  `Retry-After` y sin `reintentarEn`** en ningún caso (el tiempo de bloqueo de cada límite es distinto y
  revelaría cuál se alcanzó), sin ecos del código.
- El bloqueo aplica a **cualquier** código (existente o no) y a cualquier origen: **no revela nada** sobre
  la existencia. El mensaje de bloqueo **no dice cuál** de los dos límites se alcanzó **ni cuánto falta**.

> **Ajuste a la spec, aprobado por el responsable e incorporado a `spec.md` (Principio III).** FR-016 decía que
> «bloqueo» devuelve **la misma** respuesta que clave incorrecta, mientras que el escenario 5 de la
> historia 3 pide un **aviso de bloqueo** (que el administrado sepa que debe esperar). Se interpreta así:
> *indistinguible entre código existente e inexistente* (lo que protege contra la enumeración) y, aparte,
> *un aviso de bloqueo igual para todos los códigos*. Si el responsable prefiere que el bloqueo devuelva
> exactamente la respuesta genérica, es un cambio de una línea en el controlador y en el contrato, a costa
> de que el administrado no sabría por qué fallan sus intentos.

**Documento de otro expediente (escenario 7).** La descarga se hace por `POST` con **código y clave**
(otra vez la verificación completa) y el id del documento. La consulta del documento se hace **con el
expediente como parte de la condición** (`WHERE id = $1 AND expediente_id = $2`): un id ajeno y un id
inexistente son la misma ausencia y dan la misma respuesta genérica.

**Sin sesión del administrado.** Cada petición lleva código y clave en el **cuerpo** (`POST`), no en la
URL (FR-018). El frontend los mantiene solo en memoria (estado de React), nunca en `localStorage`, en
cookies ni en la URL. Los registros HTTP de `pino-http` no incluyen el cuerpo; una prueba comprueba que
la clave no aparece en ningún registro.

**Otras salvaguardas.**

- `Cache-Control: no-store` y `Referrer-Policy: no-referrer` en las respuestas de consulta.
- La consulta no devuelve nunca: nombres de personal, roles, motivos, indicaciones, voucher,
  conformidad, documentos presentados, documento de identidad ni correo (FR-014). Se aplica **por
  construcción**: el modelo de respuesta (`SeguimientoPublico`) no tiene esos campos, y una prueba de
  contrato recorre la respuesta buscando valores de los datos sembrados.
- El adaptador Argon2id de `consulta` es propio (y pequeño): evita que el dominio de `consulta` dependa
  de Recepción solo para verificar un hash, y que Recepción exponga su `HashClave`.

**Alternativas descartadas.**

- *Sesión corta tras la primera consulta (token de descarga)*: más superficie (emisión, expiración,
  repetición) y un secreto más que proteger. Se paga con una verificación Argon2id por descarga, que es
  barata y ya está limitada por los contadores.
- *Temporizador fijo (todas las respuestas tardan N ms)*: más frágil que hacer el mismo trabajo y obliga a
  elegir N con la carga real.
- *CAPTCHA*: ADR-014 lo descartó (servicio externo, accesibilidad).
- *Clave en la URL o en un enlace del correo*: prohibido por FR-018.

---

## D5. Archivo y solo lectura sin romper 003 (pregunta 5)

**Decisión.** Un **acto** inmutable más dos **marcas de una sola escritura**, y un predicado en las
consultas.

1. **El acto**: `derivacion.archivo_expediente` (una fila por expediente, `UNIQUE (expediente_id)`): quién,
   rol, área, fecha y hora, motivo y a qué título archivó (`AREA` o `MESA_DE_PARTES`). Solo inserción.
2. **Marca en las derivaciones**: columna `derivacion.derivacion.archivada_en`, que se fija **una vez**, en
   la misma transacción, **en todas las derivaciones del expediente** (vigentes o cerradas). El disparador
   `proteger_derivacion` (004 y 009) agrega esa columna a las modificables y la protege: solo pasa de
   nulo a un valor.
3. **Marca en el expediente**: `recepcion.expediente.archivado_en` y `archivado_por`, con el mismo patrón
   que `derivado_en` (migración 008): se fija una vez por un método de Recepción
   (`marcarArchivado`), invocado por el puerto `ConsultaExpedientes` de Derivación.

**Por qué dos marcas.** La marca en el expediente existe porque **Recepción** necesita saber, sin leer
tablas ajenas, que un expediente por derivar ya está archivado (lista «por derivar», marcar revisado,
FR-021). La marca en las derivaciones existe porque las **bandejas** de Derivación se paginan por índice:
un `NOT EXISTS` sobre el archivo obligaría a recorrer todo lo archivado que sigue «vigente» (las
derivaciones de un expediente archivado no se cierran, FR-023) antes de llegar a lo pendiente. Con la
columna, los índices parciales **excluyen** lo archivado. El acto (`archivo_expediente`) es la fuente de
verdad; las marcas son una proyección que se escribe en la misma transacción.

**«Solo lectura» (RN-04).** `SituacionExpediente`, que ya se carga bajo el bloqueo por expediente,
agrega `archivado: boolean`. Los casos de uso de **derivar**, **confirmar recepción** y **devolver** (003),
**responder** y **conformidad** (005) y **archivar** lo comprueban **dentro del bloqueo** y responden
`409 EXPEDIENTE_ARCHIVADO`; como archivar toma el mismo bloqueo, **solo gana uno** (SC-010).

**Qué no cambia de 003** (garantía de la regresión):

- `accesoDeArea` devuelve los mismos `datos`, `documentos`, `voucher` y `motivo` para un expediente
  archivado: la derivación sigue **vigente** (no se cierra), así que el acceso de lectura sigue (FR-025,
  Supuesto «archivo de áreas»). Solo se **agrega** `archivado`.
- Las derivaciones **no cambian de estado ni de datos de negocio**; solo reciben la marca `archivada_en`,
  de **una sola escritura** (única excepción a FR-006 de 003, que se lee así para este caso y se
  refleja en FR-023 de la 005); el recorrido de 003 las sigue mostrando.
- La descarga de documentos y de datos sigue regida por FR-026 de 003.

**Qué cambia, y solo eso:**

| Consulta | Cambio |
|---|---|
| Bandeja de pendientes, enviados y sus conteos | `AND archivada_en IS NULL`; índices parciales `derivacion_bandeja_vigente` y `derivacion_enviados` rehechos con el predicado |
| `contarPendientesDeAccion` (Administración) | excluye lo archivado: un área puede desactivarse si lo único que le queda son expedientes archivados |
| Lista «por derivar» de Recepción | `archivado_en IS NULL`; índice `expediente_por_derivar` rehecho |
| Marcar revisado (Recepción) | se niega si el expediente está archivado |
| Vista de archivados | consulta nueva, con índices propios sobre `archivada_en IS NOT NULL` |

**Quién puede archivar** (política en `PoliticaArchivo`, pura y probada):

- **Área**: usuario activo con rol Usuario de área o Dirección General y una derivación de **atención
  vigente** (`RECIBIDA`) del área sobre el expediente, **sin** derivación pendiente de recepción
  (FR-022). La regla «haber respondido antes» es **configurable** (`ARCHIVO_EXIGE_RESPUESTA`, inicial
  `false`; FR-020, **[PENDIENTE]**).
- **Mesa de Partes**: Operador, solo si el expediente está **por derivar** (sin derivaciones) o su única
  vigente es una **devolución recibida por Mesa de Partes** (FR-021, decisión del 2026-11-20). Se niega y
  se registra en cualquier otro caso.
- **Motivo** obligatorio (FR-020, escenario 9).

**Vista de archivados.** Para un área: los expedientes archivados donde el área fue origen o destino de
alguna derivación (acceso de datos y documentos según FR-026 de 003, sin cambios). Para Mesa de Partes:
todos los archivados. Código, tipo, fecha de archivo y quién archivó; filtros por fecha y búsqueda por
código; los nombres del administrado se piden a Recepción por lote, como en la bandeja de 003.

**Alternativas descartadas.**

- *Cerrar las derivaciones al archivar* (un estado `ARCHIVADA`): cambia el significado de «vigente» y, con
  él, `ConsultaAcceso` y el acceso de lectura que FR-025 pide conservar; rompería 003.
- *Solo `NOT EXISTS` sobre el archivo en las bandejas*: correcto, pero con un costo creciente (ver arriba).
- *Una columna `estado = 'ARCHIVADO'` en `recepcion.expediente`*: Recepción dejaría de ser inmutable salvo
  tres marcas, y mezclaría el ciclo de vida con el ingreso.
- *Archivo en un módulo aparte*: ver D1.

---

## D6. Estados y recorrido en lenguaje del administrado (pregunta 6)

**Decisión.** No se guarda ningún estado: se **calculan al consultar**, en el dominio de `consulta`, a
partir de **hechos neutros** que entregan los otros módulos. Los textos en lenguaje del administrado
existen **solo** en `consulta/domain/textos-publicos.ts`.

**Hechos neutros** (lo único que cruza la frontera; ningún texto, rol, nombre ni motivo):

| Fuente | Hecho |
|---|---|
| Recepción | `recibidoEn`, `canal`, nombre del tipo de trámite |
| Derivación (`SeguimientoPublico`) | Por cada derivación: `areaDestinoId`, `finalidad`, `esDevolucion`, `creadaEn`, `recibidaEn`, `vigente`. Y `archivadoEn` con el `areaId` que archivó (o Mesa de Partes) |
| Respuestas (`RespuestasPublicas`) | Por cada respuesta: id, `areaId`, `areaNombre` (copia al registrar), `registradaEn`, texto, documentos (id, nombre, tipo, tamaño) |
| Administración | Nombre de las áreas por id (también desactivadas) |

**Estado.** Precedencia fija, de mayor a menor:

| Estado | Condición |
|---|---|
| **Archivado** | Hay acto de archivo |
| **Respondido** | Hay al menos una respuesta y no está archivado |
| **En trámite** | Hay al menos una derivación (con o sin vigente) y no se cumple lo anterior |
| **Recibido** | No hay derivaciones |

Los nombres son **[PENDIENTE]** de validación con el instituto (FR-013) y se centralizan en un solo
archivo de textos. «Respondido» se **deriva** de las respuestas, porque responder no cierra la derivación
(Supuesto «Respuesta y derivación»); si luego el área deriva o devuelve, el estado sigue siendo
«Respondido» hasta que se archive. Se anota como decisión revisable con el instituto.

**Área actual** (FR-013), en este orden: el área con una derivación de **atención vigente**; si no hay, el
área de la derivación **vigente** más reciente; si no hay ninguna, **Mesa de Partes**. En un expediente
archivado se muestra el área donde estaba al archivarse (la regla da el mismo resultado: las derivaciones
siguen vigentes).

**Recorrido.** Una lista ordenada por fecha de pasos, cada uno con **fecha y hora (America/Lima), área y
texto**. Se arma así:

| Hecho | Texto (plantilla) |
|---|---|
| Ingreso | «Recibido en Mesa de Partes» |
| Derivación (no devolución), finalidad atención | «Enviado a {área}» |
| Derivación, finalidad conocimiento | «Enviado a {área} para su conocimiento» |
| Recepción de una derivación | «Recibido en {área}» |
| Devolución | «Devuelto a {área}» |
| Respuesta | «Respondido» (con el área que respondió) |
| Archivo | «Archivado» |

- **No se muestra** el motivo de una devolución, las indicaciones, quién derivó ni los documentos de
  derivación (hallazgos **b**, **h**, **i** de 003): la derivación llega a `consulta` **sin** `indicaciones`,
  `responsable_*` ni documentos, porque `SeguimientoPublico` ni siquiera los selecciona.
- Las derivaciones **múltiples** (diferidas) se mostrarían como varios «Enviado a»; no se implementan.
- Los pasos con la misma fecha se ordenan por un orden estable de tipo (ingreso, envío, recepción,
  devolución, respuesta, archivo).
- Las respuestas se ven **aparte** del recorrido, con su texto y sus documentos; el recorrido solo dice
  «Respondido».

**Pruebas.** Dominio puro, con una tabla de casos por estado y por área actual (incluidos: sin derivar,
devuelto a Mesa de Partes, área desactivada, archivado desde Mesa de Partes) y una prueba de contrato que
busca los datos sembrados que **no** deben aparecer (SC-007).

**Alternativas descartadas.**

- *Guardar el estado en una columna*: sería una segunda fuente que sincronizar con las derivaciones, las
  respuestas y el archivo.
- *Reutilizar el recorrido de 003 y «limpiarlo»*: expone por construcción lo que no debe y obliga a
  quitar campos; es más seguro **no pedirlos**.
- *Que cada módulo ponga sus propios textos*: dispersa el lenguaje al administrado y dificulta validar los
  nombres con el instituto.

---

## D7. Historial y auditoría

**Decisión.** Acciones nuevas (catálogo en `historial/domain/evento.ts`; no hay `CHECK` en la base), todas
con **entidad `EXPEDIENTE`** y en la misma transacción que la actuación (ADR-011):

| Acción | Cuándo | Actor |
|---|---|---|
| `RESPUESTA_REGISTRADA` | Cada respuesta | Usuario |
| `DOCUMENTO_RESPUESTA_INCORPORADO` | Cada documento de respuesta | Usuario |
| `CONFORMIDAD_VOUCHER_REGISTRADA` | Cada conformidad (fase 5) | Usuario |
| `EXPEDIENTE_ARCHIVADO` | Cada archivo | Usuario |
| `SEGUIMIENTO_CONSULTADO` | Consulta correcta | `ANONIMO` «administrado (sin cuenta)» |
| `DOCUMENTO_RESPUESTA_DESCARGADO` | Descarga correcta | ídem |
| `SEGUIMIENTO_DENEGADO` | Clave incorrecta o código inexistente | ídem, con el HMAC de origen |
| `SEGUIMIENTO_BLOQUEADO` | **Una vez por bloqueo**, al fijarlo | ídem |

Los intentos denegados del personal (responder, conformidad, archivar sin derecho) usan el
`ACCESO_DENEGADO` existente, con `detalle.motivo`.

- El actor del administrado es `ANONIMO` con el nombre de usuario «administrado (sin cuenta)»: no se
  inventa un documento de identidad que la consulta no conoce (el tipo `ADMINISTRADO` exige tipo y número
  y la consulta no debe revelarlos).
- Una denegación sobre un código **inexistente** no tiene expediente: el evento usa la entidad
  `EXPEDIENTE` **sin id**, con el código intentado como etiqueta **solo si cumple la forma esperada** (las
  entradas con otra forma se registran como «código con formato inválido»), para que no se use el
  historial como depósito de texto arbitrario. Nunca lleva la clave (ya prohibida por el historial:
  `CLAVE_PROHIBIDA`).
- Los eventos de consulta nunca llevan el texto de las respuestas ni el contenido de los documentos.

> **Ajuste a FR-026 y SC-008, aprobado por el responsable e incorporado a `spec.md` (Principio III).** FR-026 decía que el máximo de
> FR-017 acota cuántas consultas denegadas se registran, pero **los intentos bloqueados** no los acota
> nadie: quien insista contra un bloqueo llenaría el historial inmutable. Se propone registrar **un**
> `SEGUIMIENTO_BLOQUEADO` al fijar el bloqueo y, mientras dure, solo un **registro de aplicación** (no un
> evento) con el contador. Así el historial queda acotado a 5 denegaciones más 1 bloqueo por código y 20
> más 1 por origen y hora. Un atacante con muchos orígenes distintos no queda acotado por esto, pero sí
> por el límite de cada uno.

**Falla al registrar el evento**: la actuación **no se aplica** (Principio I). Para una consulta
denegada eso significa responder error, pero **el contador ya se reservó** (D2) en su propia
sentencia: la falla del historial nunca baja un contador.

---

## D8. Documentos de respuesta (FR-003, FR-027)

**Decisión.** Reutilizar el almacén de Recepción como 003 (`ArchivosDerivacion` → `ArchivosRespuesta`):
subida a `temporal/`, validación del contenido real, SHA-256, confirmación con `link` dentro de la
transacción, permiso 0440 y descarte si la transacción se revierte. La tabla
`respuestas.documento_respuesta` guarda ruta, huella y datos; **no se escribe en las tablas de Recepción**.

**Verificación periódica (FR-027).** Hoy `crearModuloRecepcion` recibe **una** fuente
`documentosExternos` (derivación). Se amplía a **una lista de fuentes**; `aplicacion.ts` compone
`[crearConsultaDocumentos(pool) /* derivación */, crearDocumentosRespuesta(pool)]`. Así los documentos
de respuesta se verifican y **no se informan como huérfanos**, sin que Recepción importe `respuestas`. El
cambio de firma de Recepción es mínimo y se cubre con la prueba de 003 que ya existe (FR-033).

**Descarga del administrado.** Pasa por `DescargaVerificada` (Recepción): lee el archivo y compara la
huella **antes** de entregarlo; si falla (alterado o faltante) responde el error genérico y avisa a TI con
`DOCUMENTO_ALTERADO`, como 002. Cabeceras: `Content-Disposition: attachment`, `X-Content-Type-Options:
nosniff`, `Cache-Control: no-store`.

**Límites**: los de 002 para adjuntos (`ADJUNTO_MAXIMO_MB`, cantidad y tamaño), sin variables nuevas.

**Alternativas descartadas.**

- *Guardar los documentos de respuesta con `recepcion.documento`*: obligaría a Recepción a conocer
  respuestas; ADR-012 ya se aplicó a derivación con tabla propia y fuente externa.
- *Servir los archivos desde Caddy*: saltaría la verificación de huella y la autorización.

---

## D9. Dependencias

**Decisión: ninguna nueva.** Se usan `argon2`, `pg`, `pg-boss`, `zod`, `file-type`, `redis` (sin uso nuevo)
y `express` ya instalados.

- La normalización del origen (IPv4/IPv6 /64) es una función de unas 20 líneas con pruebas de tabla; no se
  suma `ipaddr.js` ni se usa el generador de claves de `express-rate-limit` (que es de su capa y no de
  nuestro dominio).
- `express-rate-limit` **no** se usa para la consulta (D2); sigue usándose en 002.
- El HMAC usa `node:crypto`.
- La hora del bloqueo se evalúa con el reloj de la base (`now()`), no con el del proceso, para que los
  contadores sean coherentes si algún día hay más de una instancia.

---

## D10. Configuración (AC07) y valores pendientes

Variables de entorno validadas con `zod` (como las de 003). Todos los valores son iniciales y
**[PENDIENTE]** de validación con el instituto salvo que se indique.

| Variable | Valor inicial | Spec | Efecto |
|---|---|---|---|
| `CONSULTA_CODIGO_INTENTOS` | `5` | FR-017 | Fallos por código en la ventana |
| `CONSULTA_CODIGO_VENTANA_MINUTOS` | `15` | FR-017 | Ventana por código |
| `CONSULTA_CODIGO_BLOQUEO_MINUTOS` | `15` | FR-017 | Bloqueo por código |
| `CONSULTA_ORIGEN_INTENTOS` | `20` | FR-017 | Fallos por origen en la ventana |
| `CONSULTA_ORIGEN_VENTANA_MINUTOS` | `60` | FR-017 | Ventana por origen |
| `CONSULTA_ORIGEN_BLOQUEO_MINUTOS` | `60` | FR-017 | Bloqueo por origen |
| `CONSULTA_LIMPIEZA_CRON` | `15 * * * *` | D2 | Limpieza de contadores vencidos |
| `RESPUESTA_COMPETENCIA` | `ATENCION_VIGENTE` | FR-001 | Regla de competencia; es la única que se implementa hoy (D-03 **[PENDIENTE]**); otro valor impide arrancar |
| `RESPUESTA_EXIGE_CONFORMIDAD` | `false` | FR-010 | Solo admite `false` hasta que el instituto defina la regla |
| `ARCHIVO_EXIGE_RESPUESTA` | `false` | FR-020 | `true` exige al menos una respuesta del área antes de archivar |
| `RESPUESTA_AVISO_URL` | `https://${DOMINIO}/seguimiento` | FR-006 | Enlace que va en el aviso |

Siguiendo el criterio de 003 (D8): una regla que el instituto aún no definió **no se implementa con un
valor distinto del inicial**; el sistema no arranca con él, para no dar a entender que está soportada.
`RESPUESTA_EXIGE_CONFORMIDAD` y `RESPUESTA_COMPETENCIA` solo aceptan su valor inicial. Los **nombres de los
estados** del administrado se configuran en `textos-publicos.ts` (un archivo), no en variables.

Los límites de la consulta se pasan a SQL como parámetros (no se interpolan).

---

## D11. Concurrencia, idempotencia y atomicidad

**Decisión.** Reutilizar los mecanismos de 003.

- **Una sola sección crítica por expediente**: `respuestas` y `derivacion` toman **el mismo** bloqueo
  `pg_advisory_xact_lock(hashtextextended('derivacion:' || expediente_id, 0))` por medio de
  `CompuertaExpediente`. Responder, registrar conformidad, archivar, derivar, confirmar y devolver sobre un
  mismo expediente se serializan; el que llega segundo ve el estado nuevo y recibe `409` sin crear
  registros (SC-010).
- **Transacción única** (ADR-011): respuesta + documentos + evento + aviso encolado (pg-boss) se confirman o
  se revierten juntos. El archivo en disco se enlaza dentro y se descarta si se revierte (ADR-012).
- **Idempotencia** (escenario «doble clic»): cabecera `Idempotency-Key` y restricción
  `UNIQUE (usuario_id, clave_idempotencia)` en `respuesta` y en `conformidad_voucher`; en el archivo basta
  `UNIQUE (expediente_id)`. Un reenvío con la misma clave devuelve el registro original (`200`), sin duplicar.
- **Corrección de una respuesta**: `corrige_id` apunta a la respuesta anterior; no se modifica ni borra la
  original. Se valida que la corregida sea del mismo expediente.
- **La consulta no toma el bloqueo por expediente**: es solo lectura y no debe competir con el personal;
  lee con el aislamiento por defecto.

**Alternativas descartadas.** Bloquear con `SELECT ... FOR UPDATE` sobre el expediente: Recepción no
debe ser escrita para esto, y 003 ya definió el candado asesor como el estándar.

---

## D12. Aviso de la respuesta al administrado (FR-006)

**Decisión.** Reutilizar Notificaciones (ADR-013) con la plantilla nueva `AVISO_RESPUESTA`:

- Se encola en la misma transacción que la respuesta; reintentos y estado de envío visibles para el área,
  como el cargo de 002. Un fallo del correo **no afecta** el registro (RC05).
- Se genera un `envio_id` **antes** y se guarda en la fila de la respuesta (inmutable): así el detalle
  de la respuesta muestra el estado de **su** envío sin tocar la tabla.
- Contenido: «Hay una respuesta a su expediente {código}. Consúltela en {URL}». **Sin** el texto, los
  documentos ni la clave (`incluyeClave: false`); el código del expediente no es secreto y no basta para
  consultar.
- El `CHECK` de `notificaciones.envio.plantilla` se amplía en la migración `010`.
- Si el expediente no tiene correo (presencial sin correo), no hay aviso ni error: la respuesta se ve en la
  consulta.

---

## D13. Pruebas y rendimiento

**Pruebas por capa** (Principio VII), con los nombres de archivos reales a definir en `tasks.md`:

- **Unitarias**: estados y área actual; textos del administrado; normalización de origen; política de
  intentos; `PoliticaRespuesta`, `PoliticaArchivo`, `PoliticaConformidad`.
- **Integración** (Testcontainers, sin Docker en este plan): reserva atómica con 100 peticiones en paralelo
  (solo 5 verifican); expiración del bloqueo con reloj controlado; inmutabilidad por disparadores; archivar
  frente a responder/derivar con dos conexiones (SC-010); verificación de documentos con varias fuentes;
  que la clave no aparece en ningún registro.
- **Contrato**: rutas nuevas contra `openapi.yaml`; la respuesta pública **no contiene** los datos
  sembrados prohibidos (SC-007); la respuesta de «código inexistente» y la de «clave incorrecta» son
  **idénticas campo a campo**.
- **Tiempo (SC-005)**: prueba estadística que mide N repeticiones de cada caso y compara las medianas y
  los percentiles; **no** compara valores individuales.
- **E2E (Playwright)**: responder; consultar con clave correcta e incorrecta; bloqueo; archivar y ver el
  expediente de solo lectura; conformidad (fase 5).
- **k6**: `perf/consulta.k6.js` (30 consultas a la vez, mezcla de aciertos y fallos) y
  `perf/respuestas.k6.js` (30 usuarios de personal). **Se escriben en este plan como tarea; no se
  ejecutan aquí.**
- **Regresión de 003**: toda la suite de 003 y 002 se vuelve a ejecutar al cerrar la fase 3 y la fase 4
  (sección «Impacto en 003 y en 002» del plan).

**Riesgo de rendimiento conocido**: Argon2id en la ruta pública. Con `ARGON2_MEMORIA_KIB=19456` y 2
iteraciones es del orden de decenas de milisegundos de CPU. A 30 consultas por segundo son del orden de
un núcleo; el bloqueo por origen y por código **corta** el Argon2id de quien insiste (no se verifica
bloqueado). Si el k6 lo supera, la palanca es `CONSULTA_*` primero y la concurrencia del proceso después;
**no** se baja el costo de Argon2id de las claves ya emitidas.
