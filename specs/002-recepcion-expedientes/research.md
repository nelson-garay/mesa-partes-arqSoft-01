# Investigación (Fase 0): Recepción y registro de expedientes

**Funcionalidad**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Fecha**: 2026-12-02

Cada decisión respeta el stack de ADR-008, la API REST de ADR-009, el monolito modular de ADR-001,
la Clean Architecture por módulo de ADR-002, la sesión de ADR-010 y la unidad de trabajo de
ADR-011. No se agrega ningún contenedor al despliegue de producción (Principio VI). El servidor de
correo de pruebas (D7) vive solo en desarrollo y en la CI.

Dependencias nuevas del backend, todas de software libre, sin servicios externos:

| Paquete | Para qué | Decisión |
|---|---|---|
| `multer` 2 | Recibir archivos `multipart/form-data` con límites | D10 |
| `file-type` | Detectar el tipo real por los primeros bytes | D1 |
| `@cantoo/pdf-lib` 2.x (versión exacta) | Validar PDF (legible, sin contraseña, sin contenido activo) y generar el cargo | D1, D3 |
| `yauzl` | Leer ZIP por streaming sin extraerlo al disco | D1 |
| `nodemailer` | Enviar correo por SMTP | D7 |

---

## D1. Validación de adjuntos (RF02, FR-007)

**Decisión**: cada archivo pasa por un **validador del dominio** (`ValidadorDocumento`, puerto)
antes de quedar aceptado. Su implementación en infraestructura aplica, en este orden, y se detiene
en el primer fallo:

| # | Comprobación | Cómo | Motivo del rechazo (código) |
|---|---|---|---|
| 1 | Tamaño | `multer` corta la subida al pasar `ADJUNTO_MAXIMO_MB` (10 MB por archivo) | `ARCHIVO_MUY_GRANDE` |
| 2 | Tipo real | `file-type` lee la firma de los primeros bytes; solo `application/pdf` o `application/zip`. La extensión y el `Content-Type` que manda el navegador se ignoran | `TIPO_NO_PERMITIDO` |
| 3 | PDF legible | `@cantoo/pdf-lib` carga el documento (`PDFDocument.load`) y exige al menos una página | `PDF_ILEGIBLE` |
| 4 | PDF sin contraseña | La biblioteca lanza `EncryptedPDFError` si el tráiler tiene `/Encrypt` | `PDF_PROTEGIDO` |
| 5 | PDF sin contenido activo | Se recorren **todos los objetos indirectos** del documento cargado (`context.enumerateIndirectObjects()`), incluidos los que están dentro de *object streams*. Se rechaza si algún diccionario tiene la clave `/JS` o `/JavaScript`, una acción `/S /Launch` o `/S /JavaScript`, la clave `/EmbeddedFiles` (en `/Names`) o un objeto `/Type /EmbeddedFile` o `/Filespec` con `/EF`. No se ejecuta ni se interpreta nada: solo se buscan nombres en los diccionarios | `PDF_CONTENIDO_ACTIVO` |
| 6 | ZIP íntegro | `yauzl` abre el directorio central; si falla, el ZIP está dañado | `ZIP_DANADO` |
| 7 | ZIP sin cifrar | Bit 0 del campo de banderas de cada entrada | `ZIP_CIFRADO` |
| 8 | Solo PDF dentro | Cada entrada se lee **por streaming** y debe pasar las comprobaciones 2 a 5. Las carpetas se ignoran; una entrada que es otro ZIP (u otro comprimido) se rechaza | `ZIP_CONTENIDO_NO_PERMITIDO` · `ZIP_ANIDADO` · y los de los pasos 3 a 5, indicando qué entrada falló |
| 9 | Límites del ZIP (contra *zip bombs*) | Se **cuentan los bytes descomprimidos mientras se leen**, sin confiar en los tamaños que declara el ZIP. Se corta al superar `ZIP_DESCOMPRIMIDO_MAXIMO_MB` (50 MB) o `ZIP_ARCHIVOS_MAXIMO` (50 entradas), o si la razón de compresión de una entrada supera 100:1 | `ZIP_DEMASIADO_GRANDE` |

**Contenido activo (paso 5)**: un PDF puede llevar código JavaScript que corre al abrirlo
(`/OpenAction` con `/JS`), acciones que lanzan otros programas (`/Launch`) o archivos completos
incrustados (`/EmbeddedFiles`), que son el vehículo habitual de *malware* en documentos. Un
expediente administrativo no necesita nada de eso, y el personal abrirá esos archivos en sus
equipos. Por eso se rechazan. El mensaje para el administrado es sencillo: *"Este PDF contiene
elementos que no aceptamos por seguridad (por ejemplo, programas o archivos dentro del PDF).
Ábralo y guárdelo de nuevo con «Imprimir como PDF», y vuelva a adjuntarlo."* Los formularios PDF
con campos (`/AcroForm`) sin JavaScript sí se aceptan.

Límites de la comprobación:

- Se buscan claves por nombre en los objetos ya analizados por la biblioteca. Un PDF tan dañado
  que la biblioteca no pueda analizarlo cae antes, en `PDF_ILEGIBLE`.
- No sustituye a un antivirus (ver la última alternativa descartada): no detecta *exploits* en
  imágenes o fuentes incrustadas. Ese riesgo queda en el plan.
- Las pruebas unitarias usan PDF de prueba generados en la propia prueba: uno con `/OpenAction`
  JavaScript, uno con `/Launch`, uno con un archivo incrustado y uno con un formulario sin
  JavaScript (que se acepta).

**Biblioteca de PDF: `@cantoo/pdf-lib` frente a `pdf-lib`**

| Criterio | `pdf-lib` | `@cantoo/pdf-lib` |
|---|---|---|
| Última versión | 1.17.1, del 6 de noviembre de 2021 | 2.11.1, del 15 de septiembre de 2026 |
| Mantenimiento | Sin versiones ni correcciones desde 2021; *issues* y PR sin atender | Activo: cuatro versiones entre agosto y septiembre de 2026 |
| API | — | La misma (`PDFDocument.load`, `create`, `embedFont`, `drawText`…). Es una bifurcación (*fork*) que se cambia solo en el `import` |
| Cifrado | `EncryptedPDFError` si hay `/Encrypt` | Igual: la misma comprobación en `PDFDocument.load`. Además puede leer PDF cifrados, opción que **no** se usa |
| Licencia | MIT | MIT |
| Dependencias | `@pdf-lib/standard-fonts`, `@pdf-lib/upng`, `pako`, `tslib` | Las mismas, más `culori`, `fflate` y `node-html-better-parser` |

**Decisión**: `@cantoo/pdf-lib`, fijada a una **versión exacta** en `package.json` (sin `^`).

**Riesgo de la biblioteca elegida** (también en la tabla de riesgos del plan):

- La mantiene una sola empresa (Cantoo); podría dejar de mantenerla como pasó con el original.
- Trae más dependencias transitivas, y con ellas más superficie de ataque. Analiza PDF que
  llegan de cualquier persona en internet.
- **Mitigación**:
  - se usa solo detrás de dos puertos propios (`ValidadorDocumento` y `GeneradorCargo`), así que
    cambiarla afecta a dos adaptadores y no al dominio;
  - la versión exacta evita actualizaciones sin revisar, y `npm audit` en la CI avisa de
    vulnerabilidades conocidas;
  - si quedara sin mantenimiento, las salidas son volver a `pdf-lib` (misma API) o, para validar,
    `pdfjs-dist`;
  - la validación corre con el límite de 10 MB por archivo y dentro de un `try/catch`: cualquier
    excepción inesperada de la biblioteca es `PDF_ILEGIBLE`, nunca un error 500.

- El ZIP se guarda **tal como llegó**: no se extrae al disco, así que no hay riesgo de rutas
  maliciosas (*zip slip*).
- La validación corre en el proceso de la API sobre el archivo temporal (D10). La carga de CPU
  está acotada por el límite de 10 MB por archivo.
- Los mensajes para el administrado salen del código de motivo, en lenguaje sencillo, como pide
  FR-007.

**Motivo**: la detección por firma es la que recomienda OWASP (*File Upload Cheat Sheet*), porque
la extensión y el `Content-Type` los controla el cliente. Cargar el PDF con una biblioteca
detecta tanto los archivos dañados como los cifrados, y permite revisar sus objetos en busca de
contenido activo sin ejecutarlo. Contar los bytes al descomprimir es la
defensa estándar contra las *zip bombs*, porque los tamaños de la cabecera pueden mentir.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Confiar en la extensión o en el `Content-Type` | Los controla el cliente; un ejecutable renombrado `.pdf` pasaría |
| `pdf-lib` (el original) | Misma API, pero sin mantenimiento desde 2021: ninguna corrección llegaría para un analizador que procesa archivos de internet |
| `pdfjs-dist` para validar | Más pesado (pensado para renderizar en el navegador). `@cantoo/pdf-lib` ya se usa para generar el cargo (D3) |
| Aceptar el PDF con contenido activo y desactivarlo (reescribir el PDF sin `/JS`) | Cambiaría lo que presentó el administrado; FR-008 exige guardar el archivo tal como llegó |
| `adm-zip` o `unzipper` | `adm-zip` carga el ZIP entero en memoria y extrae con facilidad al disco; `yauzl` lee por streaming, valida el directorio central y es la base de otras bibliotecas |
| Extraer el ZIP y guardar sus PDF por separado | Cambiaría lo que presentó el administrado; FR-008 exige guardar el archivo tal como llegó |
| Antivirus (ClamAV) | Sería un contenedor nuevo, con su propia base de firmas que actualizar (Principio VI, exigiría ADR). Hoy solo se admiten PDF validados y ZIP con PDF. Queda como riesgo en el plan |

---

## D2. Almacenamiento de documentos (FR-008, FR-009, ADR-003, Principio II) — **arquitectónica → ADR-012**

**Decisión**

- **Dónde**: en el volumen `archivos` (`/datos`), que ya existe y se respalda con la base
  (README §4). Hay dos áreas:
  - `/datos/documentos/AAAA/MM/<uuid>`, para los documentos de los expedientes;
  - `/datos/temporal/<uuid>`, para los adjuntos aún no confirmados (D10).
- **Nombre**: un UUID v7 por documento, nunca el nombre original. El nombre original y el tipo
  van en la base (`recepcion.documento`).
- **Huella**: SHA-256, calculada **mientras se recibe** el archivo, sin leerlo dos veces.
- **Sin sobrescribir nunca**:
  1. al confirmar el registro, el archivo temporal pasa al área de documentos con `fs.link`, que
     falla si el destino ya existe;
  2. el archivo queda con permiso de solo lectura (`0440`);
  3. el rol de la aplicación solo tiene `SELECT` e `INSERT` sobre `recepcion.documento`, y un
     disparador rechaza `UPDATE` y `DELETE`, como en el historial (FR-028 y FR-031 de 001).
- **Orden respecto de la transacción**: el `link` se hace **dentro** de la unidad de trabajo,
  antes de confirmar. La unidad de trabajo de 001 no tiene gancho de reversión, así que el caso
  de uso de registro envuelve la transacción en un `try/catch`: si falla, borra los enlaces que
  creó (mejor esfuerzo; si el borrado también falla, el archivo queda **huérfano** y lo reporta
  la verificación semanal). Después de confirmar (`despuesDeConfirmar`), se borra el temporal.
- **Verificación de integridad (FR-009)**:
  - **Antes de servir cada descarga**, se lee el archivo completo y se calcula su SHA-256. Solo
    si coincide con la huella registrada se empieza a enviar. Si no coincide (o falta el
    archivo), no se envía ni un byte: se registra `DOCUMENTO_ALTERADO` en el historial y se
    responde `500` con un problema `DOCUMENTO_ALTERADO`, que el operador ve como un aviso para
    TI. Leer el archivo dos veces cuesta poco: son 10 MB como máximo y quedan en la caché de
    páginas del sistema operativo. Verificar *mientras* se envía no sirve, porque el navegador
    ya habría recibido el contenido alterado cuando se detecta la diferencia.
  - Una tarea pg-boss (`DOCUMENTOS_VERIFICACION_CRON`, semanal) recorre todos los documentos y
    registra `DOCUMENTOS_VERIFICADOS` con los documentos **alterados**, los **faltantes** (fila
    sin archivo) y los **huérfanos**: archivos de `/datos/documentos` sin fila en
    `recepcion.documento`. Los huérfanos **no se borran**: pueden ser evidencia de una
    manipulación o de un fallo, y decidir qué hacer con ellos le corresponde a TI. El evento
    lleva sus rutas relativas, no su contenido.
  - Un comando, `npm run verificar-documentos`, hace lo mismo a pedido del personal de TI.

**Motivo**:

- ADR-003 y el C4 nivel 2 ya deciden guardar los documentos fuera de la base, en el volumen de
  archivos.
- El nombre por UUID evita colisiones y no expone datos personales en el sistema de archivos.
- `link` hace atómico el paso del temporal al definitivo.
- Solo lectura + `INSERT` sin `UPDATE` garantizan el Principio II en el disco y en la base.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Guardar los archivos en PostgreSQL (`bytea` o *large objects*) | Lo descarta ADR-003: la base y sus respaldos crecerían sin control |
| Almacenamiento de objetos (MinIO, S3) | Sería un contenedor o servicio externo nuevo (Principio VI, RC02) sin un requisito que lo justifique para el volumen esperado |
| Nombre por huella (direccionamiento por contenido) | Haría compartir un mismo archivo entre expedientes distintos; con UUID cada documento tiene su propia procedencia (quién y cuándo), y la huella sigue registrada |
| Mover con `rename` | `rename` reemplaza el destino si existe; `link` falla, que es lo que exige "nunca sobrescribir" |
| Verificar la huella mientras se envía la descarga | Cuando se detecta la diferencia, el navegador ya recibió el contenido alterado; FR-009 pide detectarlo antes de entregarlo |
| Borrar los archivos huérfanos en la verificación | Pueden ser evidencia de una manipulación; borrarlos sin revisión destruiría esa evidencia |

---

## D3. Cargo de recepción en PDF (FR-016, FR-017)

**Decisión**:

- **Cómo se genera**: el cargo es un PDF A4 que arma `@cantoo/pdf-lib` en el servidor, con las
  fuentes estándar (Helvetica) y un módulo de maquetación sencillo propio (`cargo-pdf.ts`):
  encabezado, tabla de datos y lista de documentos con su huella abreviada (los primeros 12
  caracteres hexadecimales).
- **Texto normalizado a WinAnsi**: las fuentes estándar solo codifican WinAnsi (Windows-1252),
  que cubre tildes, ñ, ü y los signos del español, pero no, por ejemplo, `Ł`, `ğ`, `ş`, `中` ni
  los emojis. Con un carácter fuera de WinAnsi, `drawText` lanza una excepción. Por eso **todo**
  texto que se dibuja (nombres, razón social, asunto, nombres de archivo, el tipo de trámite)
  pasa antes por `aWinAnsi(texto)`:
  1. normaliza a NFC;
  2. deja tal cual los caracteres representables en WinAnsi;
  3. a los demás les quita las marcas diacríticas (NFD y se eliminan los `\p{M}`) y, si el
     carácter base es representable, lo usa (`ğ` → `g`, `ş` → `s`);
  4. aplica una tabla corta para letras sin descomposición (`Ł` → `L`, `ł` → `l`, `Đ` → `D`,
     `ø` ya es WinAnsi);
  5. reemplaza lo que quede por `?` (`中` → `?`, un emoji → `?`).

  El dato **guardado** en la base no cambia: solo su representación en el PDF. Prueba unitaria
  `win-ansi.test.ts` con `"Łódź Ğüneş 中文 😀 Ñandú"`, que debe dar `"Lódz Günes ?? ? Ñandú"` (`ó`,
`ü`, `Ñ` y `ú` son WinAnsi y se conservan; el emoji es un solo `?` aunque ocupe dos unidades
UTF-16), y
  otra que genera el cargo con esos datos y comprueba que no lanza.
- **El registro nunca falla por el cargo**: el PDF se genera **después** de reservar todo lo
  demás y dentro de un `try/catch`. Si aun así falla (un error inesperado de la biblioteca), el
  expediente se registra igual:
  - la respuesta en pantalla trae el código, la fecha, los documentos y la clave (el cargo en
    pantalla es HTML y no depende del PDF);
  - el correo se programa con el texto del cargo y **sin** el PDF adjunto;
  - se registra el error en el log y `cargoPdf: "NO_GENERADO"` en el detalle de
    `EXPEDIENTE_REGISTRADO`;
  - el PDF se puede pedir después (`POST .../cargo` con la clave, o la reimpresión).
- **Siempre a pedido**: el PDF **no se guarda**; se genera cada vez desde el expediente, que es
  inmutable. Así el cargo de una reimpresión es idéntico al original, salvo la clave (FR-017) y
  la leyenda "Reimpresión del <fecha>".
- **La clave nunca se guarda legible (D5).** Solo puede aparecer en un cargo si quien lo pide la
  entrega:
  - Justo después del registro, la respuesta de la API trae la clave **una sola vez**. La
    aplicación la conserva en memoria y la reenvía para obtener el PDF con clave (`POST .../cargo`,
    con la clave en el cuerpo).
  - El servidor la verifica contra su hash antes de incluirla.
  - Las reimpresiones (`GET .../cargo`) salen sin clave.
- El primer correo usa el mismo generador: Recepción arma el PDF con la clave en el momento del
  registro, mientras todavía la tiene en memoria (D13).

**Motivo**:

- `@cantoo/pdf-lib` ya entra por D1, así que no se agrega otra biblioteca.
- Normalizar a WinAnsi evita incrustar una fuente TrueType completa (cientos de KB por cargo)
  para casos poco frecuentes; los datos originales siguen intactos en la base.
- Generar a pedido evita guardar dos veces lo mismo y garantiza que el cargo refleje siempre el
  expediente inmutable.
- Pedir la clave para el PDF con clave cumple FR-017 sin almacenarla.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| `pdfkit` | Maqueta mejor el texto largo, pero sería una segunda biblioteca de PDF. El cargo es una página con tablas cortas |
| HTML a PDF con un navegador sin interfaz (Puppeteer) | Descarga Chromium (cientos de MB) dentro de la imagen del backend y consume mucha memoria por cargo (AC01) |
| Imprimir desde el navegador una página HTML | No hay un documento descargable idéntico para el administrado y el correo (FR-016) |
| Guardar el PDF del cargo en el volumen | Duplica el expediente; para incluir la clave habría que guardarla en el PDF, lo que contradice FR-017 |
| Incrustar una fuente Unicode (p. ej., Noto Sans) con `fontkit` | Cubre todo, pero agrega otra dependencia y cientos de KB por cargo; puede revisarse si el instituto recibe a menudo nombres fuera de WinAnsi |

---

## D4. Código del expediente (FR-013)

**Decisión**:

- **Contador por año**: tabla `recepcion.correlativo (anio PK, ultimo integer)`. Al registrar, en
  la **misma transacción** que crea el expediente, se ejecuta
  `INSERT … ON CONFLICT (anio) DO UPDATE SET ultimo = ultimo + 1 RETURNING ultimo`. La fila del
  año queda bloqueada hasta el commit, así que dos registros simultáneos reciben números
  consecutivos distintos.
- **Formato**: lo arma el dominio a partir de `CODIGO_EXPEDIENTE_FORMATO` (inicial
  `EXP-{AAAA}-{NNNNNN}`). Las únicas marcas son `{AAAA}` (año de recepción en America/Lima) y
  `{N…}` (correlativo con ceros a la izquierda, tantas posiciones como `N`).
- **Unicidad garantizada**: `UNIQUE (codigo)` en `recepcion.expediente`.
- **Inmutable**: el rol de la aplicación no tiene `UPDATE` sobre la columna `codigo`; un
  disparador rechaza cualquier cambio.

**Orden del registro** (D4, D5, D13 y D3 juntos). El correlativo serializa a todos los
registros del año desde que se toma hasta el commit, así que se toma **lo más tarde posible** y
todo lo lento se hace fuera de ese tramo:

1. **Antes de abrir la transacción**: validar el cuerpo, generar la clave de consulta y su hash
   Argon2id (D5; unos 50 a 100 ms de CPU, el paso más lento), generar el UUID del expediente y
   el del envío, y calcular la fecha de presentación con el reloj del servidor.
2. **Dentro de la transacción, antes del correlativo**: consumir el token de envío o comprobar
   la sesión, comprobar la idempotencia, leer y bloquear la condición ofrecible
   (`condicionOfrecible`, `FOR SHARE`), leer y bloquear los adjuntos temporales (`FOR UPDATE`),
   validar el voucher, el total de tamaños y los duplicados, y crear los enlaces de los
   archivos (`fs.link`, D2).
3. **El correlativo** (`INSERT … ON CONFLICT … RETURNING`), seguido de inmediato por el
   `INSERT` del expediente, de los documentos y del administrado.
4. **Lo que queda**: el PDF del cargo (D3, en memoria, pocos milisegundos; si falla no aborta),
   el cifrado del mensaje y `notificaciones.programar` (D13), y los eventos del historial, que
   toman su propio bloqueo consultivo al final.
5. Commit. Después (`despuesDeConfirmar`): borrar los temporales.

El historial ya serializa todas las escrituras con su bloqueo, así que el tramo crítico real es
desde el correlativo hasta el commit; con este orden queda en unos pocos `INSERT`.

**Por qué no quedan huecos ni códigos reutilizados**:

- Si el registro falla, la transacción entera se revierte, **incluido el incremento**.
- El número no llegó a pertenecer a ningún expediente ni a mostrarse. Así se cumple el caso
  límite "no queda un código consumido sin expediente visible".
- Ningún código de un expediente confirmado se repite (`UNIQUE`).

**Motivo**: un contador en la transacción es la forma estándar de numerar sin huecos y sin
repetir. Su único costo es que los registros del mismo año se serializan en ese paso, que es
corto. El historial ya los serializa con su bloqueo consultivo (research D3 de 001), y la k6 de
001 midió 0,4 s de p95 con 30 usuarios.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Secuencia de PostgreSQL (`nextval`) | No es transaccional: un registro fallido deja el número consumido. Contradice el caso límite de la spec y obliga a explicar huecos |
| `max(correlativo) + 1` | Dos registros simultáneos leen el mismo máximo; habría que bloquear toda la tabla |
| Código aleatorio o UUID | No es legible para el administrado ni para el personal, y no sigue el formato institucional `EXP-AAAA-NNNNNN` |

---

## D5. Clave de consulta (FR-017, Principio IV, ADR-004)

**Decisión**:

- **Formato**: 12 caracteres al azar del alfabeto Crockford Base32 (sin `I`, `L`, `O` ni `U`,
  para que no se confundan), mostrados en tres grupos: `7K3Q-M9TX-2HDV`. Se generan con
  `crypto.randomInt`, con unos 60 bits de entropía.
- **Almacenamiento**: solo el hash **Argon2id** (los mismos parámetros que las contraseñas,
  research D1 de 001) en `recepcion.expediente.clave_consulta_hash`. Al comparar, se ignoran los
  guiones y la diferencia entre mayúsculas y minúsculas.
- **Cuándo se genera**: la clave y su hash se calculan **antes de abrir la transacción** (orden
  del registro en D4), para no alargar el tramo en que el correlativo está bloqueado. Si el
  registro falla, la clave se descarta sin haberse mostrado.
- **Entrega**: va solo en la respuesta del registro, en el PDF con clave y en el primer correo
  (D13). No se escribe en los eventos ni en los registros.
- **Censura en los registros (`pino`)**: se agregan a `RUTAS_REDACTADAS` de
  `shared/http/app.ts`:

  | Ruta | Qué protege |
  |---|---|
  | `req.headers["x-token-envio"]` | El token de envío (D6, D8) |
  | `req.headers["idempotency-key"]` | No es secreta, pero vincula envíos; se censura por prudencia |
  | `*.claveConsulta` | La clave en la respuesta del registro y en el cuerpo de `POST .../cargo` |
  | `*.codigoVerificacion` | El código de 6 dígitos en `POST .../confirmacion` |
  | `*.tokenEnvio` | El token en la respuesta de la confirmación |

  El campo del código se llama `codigoVerificacion` (no `codigo`) en el contrato, para censurarlo
  sin ocultar los `codigo` de los problemas ni el código del expediente. `pino-http` no registra
  los cuerpos por defecto; la censura cubre los registros explícitos de los casos de uso y los
  objetos de error. Una prueba unitaria del logger comprueba que ninguno de esos valores aparece
  en la salida.

**Motivo**:

- 60 bits hacen inviable adivinar la clave en línea, y la consulta (funcionalidad 005) tendrá
  límites por intento.
- Argon2id hace costoso el ataque fuera de línea si se filtra la base.
- Nadie del personal puede leer la clave, como exige FR-017.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Guardar la clave cifrada (reversible) | Quien tenga la llave podría leerla; FR-017 dice "ninguna persona" |
| SHA-256 sin costo | Con 60 bits es resistente, pero Argon2id agrega costo con una biblioteca que ya se usa |
| Usar el número de documento del administrado como factor de consulta | Es un dato que conocen terceros; no es "algo que solo conozca el administrado" (Principio IV) |
| PIN de 6 dígitos | Muy poca entropía (10⁶) para una consulta pública sin cuenta |

---

## D6. Verificación del correo con código de un solo uso (FR-004) — **arquitectónica → ADR-014 (con D8)**

**Decisión**:

**Flujo** (todo bajo `/api/v1/publico`, sin sesión):

1. `POST /verificaciones-correo` con el correo. Se crea una verificación y se envía el código
   **en segundo plano** por Notificaciones (D7). Responde 202 con el `id` y la hora de
   vencimiento.
2. `POST /verificaciones-correo/{id}/confirmacion` con el código (campo `codigoVerificacion`,
   censurado en los registros, D5). Si es correcto, responde un
   **token de envío**: 32 bytes al azar en base64url, vigente 60 minutos. Con él el
   administrado sube sus adjuntos (D10) y envía el trámite, **una sola vez**.

**El código**:

- 6 dígitos de `crypto.randomInt`.
- Se guarda como `HMAC-SHA256(SECRETO_VERIFICACION, id ‖ código)` y se compara en tiempo
  constante.
- Vence a los 10 minutos y admite como máximo 5 intentos; al quinto fallo la verificación queda
  bloqueada.
- Todos estos valores son configurables (`VERIFICACION_CODIGO_MINUTOS`,
  `VERIFICACION_INTENTOS`).

**El token de envío**:

- Se guarda solo su SHA-256.
- Queda **consumido** cuando se registra el expediente (columna `usada_en`).

**Eventos del historial (FR-027)**: FR-027 exige registrar "cada verificación de correo
solicitada", pero no la confirmación. Por eso:

- se registra `VERIFICACION_CORREO_SOLICITADA` al pedir cada código (actor `ANONIMO` con el
  correo enmascarado, D11);
- **no** hay evento propio de confirmación. La confirmación queda en la fila
  `verificacion_correo` (`confirmada_en`) y, cuando el trámite se envía, en el **detalle** de
  `EXPEDIENTE_REGISTRADO`: `verificacionCorreo: { id, confirmadaEn }`. Así el historial muestra
  qué verificación respaldó cada expediente, sin registrar confirmaciones que nunca llegaron a
  un trámite.

**Límites (FR-022)**:

- Como máximo 3 códigos por correo cada hora, contados en la base.
- Un número máximo de solicitudes por IP (D8).

**Si el correo no responde al pedir el código** (caso límite de la spec): el código se envía en
segundo plano, así que la respuesta `202` no sabe si el servidor de correo está caído. Por eso
el formulario **siempre** muestra, después de pedir el código, el aviso: *"Si el código no llega
en unos minutos, revise su carpeta de correo no deseado, pida otro código más tarde o presente su
trámite en ventanilla."* Así se cumple lo que pide la spec sin cambiar el envío asíncrono ni el
contrato.

**Motivo**:

- El HMAC con un secreto del servidor impide recuperar el código desde la base. Un hash sin
  secreto se rompería probando el millón de combinaciones.
- El token separa la verificación del envío: el administrado verifica una vez y luego puede
  corregir sus adjuntos sin pedir otro código (escenario 4 de la historia 1).

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Mandar el código junto con el formulario completo | Si el código falla, habría que volver a subir todos los archivos (la spec pide no perderlos) |
| Enlace mágico por correo | El administrado tendría que salir del formulario y volver; descartado en la clarificación (opción B) |
| Argon2id para el código | Un código de 6 dígitos se rompe probando todas las combinaciones aunque el hash sea lento; el secreto del HMAC es la protección real |
| Guardar la verificación en Redis | Redis es prescindible (ADR-006); una caída impediría presentar trámites |

**Secreto nuevo**: `SECRETO_VERIFICACION` (32 bytes aleatorios) en `.env`. Nunca se versiona y se
genera en la instalación (README).

---

## D7. Correo por SMTP y servidor de correo de pruebas (RC05, ADR-005) — **arquitectónica → ADR-013**

**Decisión**

**Módulo Notificaciones**:

- **Puerto y adaptador** (ADR-005): `EnvioCorreo` (puerto) con un adaptador SMTP
  (`correo-smtp.adapter.ts`) sobre **`nodemailer`**. La conexión se configura con `SMTP_SERVIDOR`,
  `SMTP_PUERTO`, `SMTP_SEGURO` (TLS), `SMTP_USUARIO`, `SMTP_CLAVE` (secreto) y `CORREO_REMITENTE`.
- **Encolar en la misma transacción**: el módulo que necesita notificar llama a
  `notificaciones.programar(...)` desde su API pública. Esa llamada inserta la fila
  `notificaciones.envio` (`PENDIENTE`) y **encola el trabajo de pg-boss en la misma
  transacción**, con la opción `db` de `send()` apuntando al cliente de la unidad de trabajo. Si
  el registro se revierte, no queda ni el envío ni el trabajo. El trabajo solo lleva el `id` del
  envío.
- **Reintentos con pg-boss**: cola `notificaciones.enviar-correo`, con `retryLimit` = 7 (8
  intentos), `retryBackoff` = true, `retryDelay` = 360 s y `retryDelayMax` = 21 600 s (6 h).
  Se configuran con `NOTIFICACION_REINTENTOS`, `NOTIFICACION_ESPERA_SEGUNDOS` y
  `NOTIFICACION_ESPERA_MAXIMA_SEGUNDOS`.
- **Tiempo total, según el código de pg-boss 12** (no "unas 13 horas", como decía la primera
  versión de este documento). Con *backoff*, la espera antes del reintento *n* es
  `retryDelay · (2ⁿ/2 + 2ⁿ/2 · aleatorio)`, es decir, un valor al azar entre
  `retryDelay · 2ⁿ⁻¹` y `retryDelay · 2ⁿ`, acotado por `retryDelayMax`:

  | Configuración | Espera total de los 7 reintentos |
  |---|---|
  | 180 s, sin tope (la primera versión) | entre 6,3 h y 12,7 h |
  | **360 s, tope de 6 h (decisión)** | **entre 12,3 h y 18,2 h** |
  | 360 s, sin tope | entre 12,7 h y 25,4 h |

  Con la decisión, un correo que no se puede entregar queda `FALLIDO` entre unas 12 y 18 horas
  después del registro, dentro del mismo día hábil siguiente, y el operador puede reenviarlo
  (FR-024). A eso se suma la latencia de sondeo de pg-boss, que **no es despreciable bajo carga**
  (ver "Concurrencia del worker").
- **Concurrencia del worker (revisión tras medir con k6)**: con `batchSize` 1, sondeo de 2 s y
  concurrencia 1, el worker atiende como máximo **un correo cada 2 s**, aunque haya cola, porque
  pg-boss espera el resto del intervalo antes de pedir otro trabajo. Medido con
  `perf/presentacion-virtual.k6.js` (30 usuarios virtuales, Mailpit, equipo de desarrollo):
  66 correos en 134 s, **~0,5 correos/s**; ninguno se perdió, pero el código no llegaba a tiempo
  (la comprobación "el código llegó al correo" fallaba, 7/66; ver
  `resultados-rendimiento.md`). Códigos y cargos comparten la cola, así que el atraso afecta
  también a SC-007. **Decisión**: la concurrencia del worker (`localConcurrency`) es configurable
  con `NOTIFICACIONES_CONCURRENCIA` (entero ≥ 1, por defecto **3**, es decir, hasta ~1,5
  correos/s con envíos de menos de 2 s). No cambian `batchSize` ni el sondeo, y **no** se usa
  `pool: true` en nodemailer: cada envío abre su conexión. El valor depende del límite de envío
  de la cuenta SMTP del instituto, **pendiente de confirmar**: subirlo sin saberlo puede hacer que
  el proveedor rechace o bloquee envíos.
- **Prueba de integración del tiempo real** (`tests/integration/notificaciones/reintentos-pgboss.test.ts`): con pg-boss real
  (Testcontainers), `retryDelay` = 1 s, `retryLimit` = 4 y un servidor SMTP de prueba que
  siempre responde un error temporal, se registra la hora de cada intento. La prueba comprueba
  que cada espera *n* cae entre `2ⁿ⁻¹` y `2ⁿ` segundos (más un margen por el sondeo), que el
  total cae entre 15 y 30 s más el margen, y que tras el último intento el envío queda
  `FALLIDO`. Así se confirma la fórmula de la tabla con la biblioteca real, no solo leyendo su
  código. Otra prueba unitaria calcula el intervalo esperado a partir de la configuración y se
  usa en el README para informar el tiempo total.
- **Qué pasa en cada intento**: se registra el resultado en `envio` (intentos, último error) y en
  el historial (`NOTIFICACION_ENVIADA` o `NOTIFICACION_FALLIDA`, con actor `SISTEMA`). Al agotar
  los reintentos, el envío queda `FALLIDO` (definitivo).
- **Clasificación de los errores** (función pura `clasificarErrorSmtp`, con pruebas unitarias):

  | Error | Ejemplos | Qué se hace |
  |---|---|---|
  | **Rechazo del destinatario** | 5xx en `RCPT TO` (550 buzón inexistente, 553 dirección inválida); la dirección aparece en `rejected` de `nodemailer` (`EENVELOPE`) | `FALLIDO` **definitivo de inmediato**, sin más reintentos. Es el único caso definitivo |
  | **Autenticación o configuración del SMTP** | `EAUTH`, respuesta 535 o 534, `ECONNECTION`, `ECONNREFUSED`, `ETIMEDOUT`, `ESOCKET`, `EDNS`, `ETLS` | Se **reintenta** y genera una **alerta**: registro de nivel `error` con `alerta: "SMTP_CONFIGURACION"` y `NOTIFICACION_FALLIDA` con `causa: "CONFIGURACION"` en el detalle. El detalle del expediente lo muestra como "Problema del servidor de correo: avise a TI" |
  | **Temporal** | 4xx (421, 450, 451, 452), cualquier otro error | Se reintenta, con `causa: "TEMPORAL"` |
  | **Otro 5xx que no es del destinatario** | 554 en `DATA` (mensaje rechazado), 552 | Se reintenta con `causa: "TEMPORAL"`: puede deberse a una política pasajera del servidor, y los reintentos están acotados |

  Un error de configuración afecta a **todos** los envíos, no a un administrado. Marcar esos
  envíos como `FALLIDO` haría perder correos que se entregarán en cuanto TI corrija la cuenta;
  por eso se reintentan y se alerta. Si la configuración sigue mal cuando se agotan los
  reintentos, el envío queda `FALLIDO` como cualquier otro y se puede reenviar.
- **Rebotes posteriores**: los avisos de rebote que llegan después, por correo, no se procesan:
  sería necesario leer un buzón (supuesto del plan).
- **Plantillas**: funciones TypeScript que devuelven el texto plano y el HTML (con escapado de
  todo dato del administrado). Las plantillas iniciales son `CODIGO_VERIFICACION` y
  `CARGO_RECEPCION`. No se agrega un motor de plantillas.

**Servidor de correo de pruebas**:

- Se usa **Mailpit** (`axllent/mailpit`): un servidor SMTP que no entrega nada y guarda los
  mensajes, con una API HTTP para leerlos.
- **Desarrollo y E2E**: va en un archivo aparte, `docker-compose.pruebas.yml`, que se combina
  con `-f docker-compose.yml -f docker-compose.pruebas.yml`. Agrega el servicio `mailpit` y
  apunta `SMTP_SERVIDOR` a él. El `docker-compose.yml` de producción no lo nombra.
- **Pruebas de integración**: un `GenericContainer` de Testcontainers.
- **CI**: usa el archivo de pruebas para la E2E y Testcontainers para la integración.
- **Salvaguarda**: si `NODE_ENV=production` y `SMTP_SERVIDOR=mailpit`, el backend no arranca.

**Motivo**:

- `nodemailer` es el cliente SMTP de referencia en Node, sin dependencias, y expone el código de
  la respuesta (`responseCode`), el comando que falló (`command`) y los destinatarios rechazados
  (`rejected`), lo que permite separar el rechazo del destinatario de un error de
  configuración.
- Encolar en la misma transacción evita los dos fallos clásicos: un correo de un registro que se
  revirtió, o un registro sin su correo.
- Mailpit permite comprobar el contenido real de los mensajes en las pruebas sin enviar correos
  a nadie.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Encolar después de confirmar (gancho `despuesDeConfirmar`) | Si el proceso cae entre el commit y el encolado, el cargo nunca se envía; habría que añadir un barrido periódico |
| Tabla de salida (*outbox*) con un barrido | Funciona, pero pg-boss ya permite encolar en la misma transacción; el barrido sería código de más |
| API HTTP de un proveedor de correo (SendGrid, Mailgun) | Es un servicio en la nube; RC05 pide un servicio de correo y RC02 el servidor propio. La cuenta institucional (SMTP) aún está pendiente |
| MailHog | Sin mantenimiento desde 2020; Mailpit es su reemplazo activo |
| Mailpit en el `docker-compose.yml` con un perfil | Un perfil activado por error lo levantaría en producción; el archivo aparte deja claro que no es parte del despliegue |
| Motor de plantillas (Handlebars, MJML) | Dos plantillas cortas no justifican una dependencia |

---

## D8. Protección del formulario público (FR-022, Principio IV) — **arquitectónica → ADR-014 (con D6)**

**Decisión**:

- **Ubicación de las rutas**: todas las rutas públicas cuelgan de `/api/v1/publico/*`. Se montan
  **antes** del middleware de autenticación, igual que `POST /sesion`.

**CSRF**:

- Se mantiene la protección global de 001, que exige `X-Requested-With: mesa-partes` y el
  `Origin` permitido en todo `POST`.
- Sin cookie no hay credenciales que un sitio ajeno pueda aprovechar, pero la exigencia frena
  los formularios automatizados más simples.
- Las peticiones públicas usan el token de envío de D6 en la cabecera `X-Token-Envio`, nunca en
  una cookie, así que un sitio ajeno no puede usarlo.

**Límites** (`express-rate-limit`, en la memoria del único proceso; ADR-001):

| Ruta | Límite inicial (configurable) | Variable |
|---|---|---|
| Pedir un código | 10 por IP cada hora y 3 por correo cada hora (este último, en la base) | `RATE_LIMIT_PUBLICO_CODIGOS_IP`, `RATE_LIMIT_PUBLICO_CODIGOS_CORREO` |
| Confirmar un código | 30 por IP cada 15 minutos, además de los 5 intentos por verificación | `RATE_LIMIT_PUBLICO_CONFIRMACIONES_IP` |
| Subir adjuntos | 60 por IP cada hora y 20 por token de envío | `RATE_LIMIT_PUBLICO_ADJUNTOS_IP`, `RATE_LIMIT_PUBLICO_ADJUNTOS_TOKEN` |
| Enviar el trámite | 10 por IP cada hora | `RATE_LIMIT_PUBLICO_ENVIOS_IP` |
| Descargar el cargo con la clave | 20 por IP cada hora: frena los intentos repetidos de adivinar una clave, aunque sus 60 bits ya lo hacen inviable | `RATE_LIMIT_PUBLICO_CARGO_IP` |
| Catálogo público y aviso de datos | Sin límite propio (están en caché o son un archivo fijo, ADR-006) | — |

Las ventanas (una hora; 15 minutos para confirmar) son fijas en el código, con un comentario;
lo configurable es el número máximo.

Al superar un límite se responde 429 con un mensaje en español que indica cuándo reintentar.
Todos los valores son variables de entorno (`RATE_LIMIT_PUBLICO_*`).

**Supuesto: muchas personas con una misma IP (CGNAT)**. Los operadores móviles del Perú
comparten una IP pública entre muchos clientes (*carrier-grade NAT*), y lo mismo ocurre en la
red del propio instituto o en una cabina de internet. Por eso:

- los límites **por IP** son holgados y solo frenan el abuso masivo, nunca a un grupo de
  estudiantes que presenta desde la misma red;
- la barrera principal son los límites **por correo** (3 códigos por hora) y **por token de
  envío**, que identifican a una persona y no a una red;
- la IP que se cuenta es la del cliente según Caddy (`trust proxy` = 1, un solo salto, como en
  `shared/http/app.ts` de 001), no una cabecera `X-Forwarded-For` que el cliente pueda
  falsificar;
- si el instituto observa rechazos 429 legítimos (por ejemplo, en una campaña de matrícula),
  sube `RATE_LIMIT_PUBLICO_*` sin cambiar código. Este supuesto queda en la tabla de riesgos del
  plan.

**Idempotencia** (doble clic, reenvío, caso límite de la spec):

- La aplicación genera una clave UUID por formulario y la envía en `Idempotency-Key`.
- `recepcion.expediente.clave_idempotencia` es `UNIQUE`.
- Si llega un segundo envío con la misma clave y el mismo token, se responde `200` con el **mismo**
  expediente, sin la clave de consulta (ya se entregó). El token de envío, además, solo sirve
  una vez.
- El registro presencial usa el mismo mecanismo con la sesión del operador.

**Motivo**:

- El límite en memoria basta para un solo proceso y no depende de Redis, que es prescindible.
- El código de verificación (D6) ya es una barrera fuerte contra los envíos automatizados.
- La clave de idempotencia es el patrón estándar para reintentos seguros de un `POST`.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| reCAPTCHA o hCaptcha | Servicio externo que recibe datos de los visitantes (Ley 29733) y depende de internet; descartado en los supuestos de la spec |
| CAPTCHA propio (imagen) | Mala accesibilidad (AC05) y poco eficaz frente a bots modernos; la verificación del correo ya cumple esa función |
| Límites en Redis | Redis es prescindible (ADR-006); con un solo proceso, la memoria basta |
| Detectar duplicados comparando los datos del envío | Dos trámites legítimos e idénticos del mismo administrado no deben fusionarse |

---

## D9. Fecha de presentación, horario y días no hábiles (FR-015, FR-021)

**Decisión**:

- **Dónde vive la regla**: es un servicio del dominio de Recepción, `CalculadoraFechaPresentacion`,
  con un puerto `CalendarioInstitucional` (horario y días no hábiles).
- **Modos** (`FECHA_PRESENTACION_MODO`):
  - `MISMA_FECHA` (**valor inicial**, pendiente de D-01): la fecha de presentación es la fecha
    de recepción en America/Lima;
  - `SIGUIENTE_DIA_HABIL`: si la recepción cae fuera del horario o en un día no hábil, se toma
    el primer día hábil siguiente.
- **Horario** (`HORARIO_ATENCION_DIAS=1-5`, `HORARIO_ATENCION_INICIO=08:00`,
  `HORARIO_ATENCION_FIN=16:00`): solo se usa en el modo `SIGUIENTE_DIA_HABIL`.
- **Días no hábiles**: `backend/config/dias-no-habiles.txt`, una fecha `AAAA-MM-DD` por línea con
  su motivo. Se carga al arrancar, como las listas de contraseñas de 001; el instituto lo edita
  sin cambiar código.
- **Qué se guarda en cada expediente**: `fecha_presentacion` (`date`) y `regla_fecha_presentacion`
  (el modo aplicado). Un cambio posterior del modo no altera los expedientes ya registrados
  (FR-015).
- **Presencial**: siempre la fecha de recepción. Mesa de Partes atiende en horario, y la regla
  solo trata los ingresos fuera de él.
- **Uso futuro**: el mismo calendario servirá a las funcionalidades 003 a 005 para contar los
  plazos en días hábiles.

**Motivo**: dejar la regla en el dominio con un puerto de calendario la hace comprobable con
pruebas unitarias (fechas en el borde: 15:59, 16:00, viernes por la noche, feriado seguido de fin
de semana). Guardar el modo aplicado conserva la evidencia de cómo se calculó cada fecha.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Calcular la fecha de presentación al consultarla | Un cambio del modo alteraría retroactivamente los plazos de expedientes ya presentados |
| Tabla de feriados con pantalla de administración | No está en la spec; el archivo de configuración basta y se puede llevar a Administración más adelante |
| Biblioteca de feriados nacionales | Los días no laborables del sector público se decretan año a año, y el instituto puede tener días propios |

---

## D10. Subida de archivos y limpieza de los temporales (FR-007, FR-021)

**Decisión**:

**Un archivo por petición**: `POST /publico/adjuntos` (con el token de envío) y
`POST /recepcion/adjuntos` (con la sesión del operador), en `multipart/form-data`. Los campos son
`archivo` y `clase` (`SOLICITUD`, `DOCUMENTO`, `VOUCHER` o `DIGITALIZADO`).

**Recepción del archivo**:

- `multer` 2 lo escribe en `/datos/temporal/<uuid>` mientras un *stream* calcula el SHA-256.
- Límites: `fileSize` = `ADJUNTO_MAXIMO_MB` (10 MB), `files` = 1 y `fields` = 2.
- Al pasar la validación (D1), se crea `recepcion.adjunto_temporal` y se responde `201` con el
  `id`, el nombre, el tamaño, el tipo y la huella. Si falla, se borra el archivo y se responde
  `422` con el motivo.

**Envío del trámite**: el cuerpo es JSON y lleva los `id` de los adjuntos. En la misma
transacción, el registro comprueba:

- que cada adjunto pertenezca al mismo token o al mismo operador, no esté usado ni vencido;
- que la suma de tamaños no pase `ENVIO_MAXIMO_MB` (30 MB);
- que haya al menos un documento y, si el trámite tiene costo, un `VOUCHER` (FR-005);
- que no se repita una huella en el mismo envío: un mismo archivo adjuntado dos veces cuenta
  una sola vez (caso límite).

**Limpieza**:

- Una tarea pg-boss cada 30 minutos (`recepcion.limpiar-temporales`) borra los adjuntos
  temporales no usados con más de 2 horas (`ADJUNTO_TEMPORAL_HORAS`): primero el archivo, luego
  la fila.
- La misma tarea borra las verificaciones de correo vencidas hace más de 24 horas.
- Son datos que nunca pertenecieron a un expediente, así que borrarlos no contradice FR-031.

**Límites de tamaño fuera de la aplicación**:

- Caddy no limita el cuerpo por defecto. Se agrega al `Caddyfile` de la raíz un límite **solo
  para las rutas de adjuntos**, para que un cuerpo enorme se corte en el proxy antes de llegar
  al backend:

  ```caddy
  @adjuntos path /api/v1/publico/adjuntos /api/v1/recepcion/adjuntos
  request_body @adjuntos {
      max_size {$ADJUNTO_MAXIMO_CUERPO:11MB}
  }
  ```

  `ADJUNTO_MAXIMO_CUERPO` debe ser algo mayor que `ADJUNTO_MAXIMO_MB` (el `multipart` agrega
  las cabeceras de la parte y el campo `clase`): con 10 MB por archivo, 11 MB. Si se cambia uno,
  se cambia el otro (README y `.env.example`). Caddy responde `413` al pasarlo; la aplicación
  traduce ese estado al mismo mensaje que `ARCHIVO_MUY_GRANDE`. `multer` sigue siendo el límite
  exacto por archivo.
- Las demás rutas de la API no llevan límite en Caddy: `express.json` mantiene su límite de
  100 kB, porque los archivos no pasan por JSON.

**Motivo**:

- Subir un archivo por petición permite validar y avisar archivo por archivo, como pide el
  escenario 5 de la historia 1, y reintentar solo el que falló.
- El área temporal en el mismo volumen permite pasar el archivo con `link` (D2).

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Todo en un solo `multipart` con los datos y los archivos | Si un archivo es inválido, hay que reenviar todos; un envío de 30 MB tarda en conexiones lentas |
| `busboy` directo | Es lo que usa `multer` por dentro; `multer` ya trae los límites y el almacenamiento en disco |
| Archivos en base64 dentro de JSON | 33 % más de tamaño y todo el archivo en memoria |
| Guardar los temporales en memoria | 30 usuarios × 30 MB agotarían la memoria del contenedor |
| Subida por partes reanudable (tus) | Complejidad innecesaria para archivos de 10 MB como máximo |

---

## D11. Actor "administrado" y eventos nuevos del Historial (FR-027, FR-028)

**Decisión**: el módulo Historial (su dominio y una migración propia) amplía sus catálogos:

| Catálogo | Valores nuevos |
|---|---|
| Tipo de actor | `ADMINISTRADO`: sin `actor_id`. `actor_nombre_usuario` guarda el identificador `<tipo de documento> <número>` (por ejemplo, `DNI 12345678`); ni el correo ni el nombre |
| Tipo de entidad | `EXPEDIENTE`, `NOTIFICACION`, `VERIFICACION_CORREO` |
| Acciones (13) | `VERIFICACION_CORREO_SOLICITADA`, `EXPEDIENTE_REGISTRADO`, `DOCUMENTO_INCORPORADO`, `EXPEDIENTE_CONSULTADO`, `DOCUMENTO_DESCARGADO`, `INGRESO_REVISADO`, `CARGO_REIMPRESO`, `NOTIFICACION_PROGRAMADA`, `NOTIFICACION_ENVIADA`, `NOTIFICACION_FALLIDA`, `NOTIFICACION_REENVIO_SOLICITADO`, `DOCUMENTO_ALTERADO`, `DOCUMENTOS_VERIFICADOS` |

- **Sin `VERIFICACION_CORREO_CONFIRMADA`**: FR-027 enumera "cada verificación de correo
  solicitada", no la confirmación. La confirmación se anota en el detalle de
  `EXPEDIENTE_REGISTRADO` (`verificacionCorreo: { id, confirmadaEn }`), como se explica en D6.
- **Detalle de `EXPEDIENTE_REGISTRADO`**: canal, tipo de trámite y versión de la condición,
  fecha de presentación y regla, documentos (id, clase, huella), `sinVoucher`,
  `verificacionCorreo` (solo virtual) y `cargoPdf` (`GENERADO` o `NO_GENERADO`, D3).
- **Detalle de `NOTIFICACION_FALLIDA`**: intento, `definitivo` (sí o no), `causa`
  (`DESTINATARIO`, `CONFIGURACION` o `TEMPORAL`, D7) y el código de respuesta SMTP; nunca el
  contenido.

- La restricción `evento_actor_tipo_valido` se reemplaza por otra que admite `ADMINISTRADO`. La
  migración solo cambia la restricción: no toca filas, así que la cadena de huellas sigue
  intacta.
- **Al pedir el código**, todavía no se conoce el documento: el evento se registra con
  `ANONIMO`, y en `actor_nombre_usuario` el correo **enmascarado** (`j***@gmail.com`).
- **Ningún evento** lleva la clave de consulta, el código de verificación, el token ni el
  contenido de los documentos (FR-027).
- **"Envío reintentado" (FR-027)**: no tiene una acción propia. Cada intento fallido que no es
  definitivo queda como `NOTIFICACION_FALLIDA` con `definitivo: false` e `intento: n`, y el
  intento siguiente vuelve a registrar `NOTIFICACION_ENVIADA` o `NOTIFICACION_FALLIDA` con
  `intento: n + 1`. Así cada reintento queda en el historial.

**Motivo**: la huella de cada evento ya incluye el tipo de actor (JCS de 001), así que un valor
nuevo no afecta a los eventos anteriores. El número de documento identifica al administrado sin
cuenta y es lo mínimo necesario (Ley 29733).

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Registrar al administrado como `ANONIMO` | Pierde quién actuó; FR-028 exige identificarlo por su documento |
| Registrar nombre y correo completos en el evento | Duplica datos personales en un registro que nunca se borra (minimización, Ley 29733) |
| Tabla de actores en Historial | Historial no conoce a los administrados (no hay FK entre esquemas, C4 nivel 3, regla 3) |

---

## D12. Portal público en la aplicación web

**Decisión**:

- **Rutas sin sesión**: el portal del administrado vive bajo `/tramites` en la misma SPA:
  - `/tramites` para el catálogo;
  - `/tramites/presentar` para el asistente: tipo, datos, verificación del correo, adjuntos,
    revisión y cargo.
- **Rutas del personal**: siguen en `/` y en `/recepcion/*`, con sesión.
- **Enlace entre ambos**: la página de inicio de sesión muestra un enlace al portal.
- **Aviso de finalidad del tratamiento de datos (FR-019, Ley N.° 29733)**: el portal y el
  registro presencial muestran el aviso antes de pedir los datos. El texto **no** está en el
  código: sale de `backend/config/aviso-finalidad-datos.txt`, que el instituto edita sin cambiar
  el sistema, y se entrega por `GET /api/v1/publico/aviso-datos` con `pendienteValidacion`.
  Hasta que el instituto lo valide, el archivo trae un texto **provisional** marcado
  "PENDIENTE DE VALIDACIÓN INSTITUCIONAL" (`AVISO_DATOS_VALIDADO=false`), y el formulario
  lo indica. Esta funcionalidad no redacta el texto legal definitivo (Principio III).
- **Cabeceras**: el `Caddyfile` del frontend no cambia, salvo la CSP. La CSP estricta de la Fase
  8 de 001 ya permite todo lo necesario (`connect-src 'self'`, sin recursos externos).

**La cookie del personal en las rutas públicas**: el portal y la aplicación del personal están
en el mismo sitio, y la cookie `__Host-sesion` tiene `Path=/`. Por eso, si una persona del
personal con sesión abierta usa el portal en el mismo navegador, **la cookie sí llega** a
`/api/v1/publico/*` (es una petición del mismo sitio; `SameSite=Strict` no la bloquea). Lo que
garantiza la separación es el servidor:

- las rutas públicas se montan **antes** del middleware `autenticacion`, así que
  `req.sesion` nunca se llena para ellas;
- sus controladores y casos de uso **nunca leen la sesión**: el actor de sus eventos se arma
  explícitamente (`ADMINISTRADO` con su documento, o `ANONIMO` con el correo enmascarado), no
  desde el contexto de la petición;
- la cookie tampoco da ningún permiso en esas rutas: la autorización es el token de envío.

**Prueba de integración** (`tests/integration/recepcion/rutas-publicas-sin-sesion.test.ts`): con la cookie válida de un
operador, se pide un código, se confirma, se sube un adjunto y se envía un trámite por
`/api/v1/publico/*`. Se comprueba que todos los eventos tienen actor `ANONIMO` o
`ADMINISTRADO`, **nunca** `USUARIO` ni el id del operador, que el expediente tiene canal
`VIRTUAL` y que la sesión del operador no cambia (ni su última actividad).

**Motivo**: una sola SPA, sin un contenedor nuevo (Principio VI). La sesión del personal no se
mezcla con el portal porque las rutas públicas la ignoran por diseño, no porque el navegador
deje de enviarla.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Una segunda SPA o un contenedor para el portal | Duplica la compilación, el despliegue y los estilos (Principio VI) |
| Mover el personal a `/personal` y el portal a `/` | Cambia todas las rutas de 001 y sus pruebas. Si el instituto lo prefiere, se puede hacer después con una redirección en Caddy |

---

## D13. El primer correo lleva la clave sin guardarla legible (FR-017, FR-023)

**El problema**: el envío es asíncrono (RC05, ADR-005), así que el trabajo de pg-boss corre
después del registro y necesita la clave para incluirla en el primer correo. Pero FR-017 prohíbe
guardarla de forma legible.

**Decisión**:

- **Al registrar**, mientras todavía tiene la clave en memoria, Recepción arma el mensaje
  completo: el asunto, el texto, el HTML y el PDF del cargo con la clave (D3). Lo entrega a
  `notificaciones.programar(...)`.
- **Notificaciones** cifra **todo** el contenido con **AES-256-GCM**, usando
  `CLAVE_CIFRADO_NOTIFICACIONES` (32 bytes, secreto en `.env`), y lo guarda en
  `notificaciones.envio.contenido_cifrado`. El trabajo de pg-boss solo lleva el `id` del envío.
  - Cada cifrado usa un IV de 12 bytes al azar, que se guarda junto al texto cifrado y la
    etiqueta.
  - El **`id` del envío es el AAD** (dato autenticado adicional): el contenido de un envío no
    se puede descifrar como si fuera de otro. Si alguien con acceso a la base copia el
    `contenido_cifrado` de un envío a otra fila, el descifrado falla por la etiqueta y el envío
    queda `FALLIDO` con `causa: "CONTENIDO_INVALIDO"`, sin enviar nada. Por eso el `id` del envío
    se genera **antes** de cifrar (orden del registro en D4).
  - Prueba unitaria: descifrar con otro `id` como AAD falla.
- **Orden**: el mensaje (con el PDF) se arma y se cifra al final de la transacción del registro,
  después del correlativo, porque necesita el código del expediente. La clave de consulta y su
  hash ya se generaron antes de abrir la transacción (D4, D5).
- **Al enviar**, el worker descifra, envía y, en la misma transacción que marca el envío como
  `ENVIADO`, **borra el contenido cifrado** (`contenido_cifrado = NULL`). Lo mismo al quedar
  `FALLIDO`.
- **Notificaciones no conoce los expedientes**: solo envía lo que recibe. Si generara el cargo,
  dependería de Recepción, que ya depende de Notificaciones, y dependency-cruiser prohíbe los
  ciclos.
- **Todo envío se cifra igual**, aunque no lleve clave: el código de verificación y los reenvíos
  sin clave (FR-024) también llevan datos personales.

Así, la clave solo existe cifrada mientras el correo está pendiente, con una llave que no está en
la base, y deja de existir al terminar el envío. Un cargo pesa unos pocos KB, así que guardarlo
cifrado unas horas no es un problema.

**Motivo**: es la única forma de cumplir a la vez el envío asíncrono y que nadie pueda leer la
clave en la base. Ni los respaldos ni un acceso directo a PostgreSQL la exponen sin la llave del
servidor.

**Riesgo: la copia en "Enviados" de la cuenta SMTP**. Muchos servidores de correo
(Microsoft 365, Google Workspace y otros) guardan una copia de cada mensaje enviado por SMTP en
la carpeta "Enviados" de la cuenta. Esa copia contiene el primer correo **con la clave de
consulta**, legible para cualquiera que abra esa bandeja. El sistema no puede impedirlo: ocurre
fuera de él. Por eso es un **requisito de despliegue** (README y tabla de riesgos del plan):

- la cuenta SMTP debe ser **exclusiva del sistema**: no la usa ninguna persona ni otra
  aplicación;
- debe configurarse **sin copia en "Enviados"** (por ejemplo, en Microsoft 365, desactivar
  `SaveToSentItems` para envíos SMTP o usar un conector de retransmisión; en Google Workspace,
  un relé SMTP sin buzón) **o**, si no es posible, con el acceso al buzón restringido al
  personal de TI y una política de borrado periódico de "Enviados";
- **estado: PENDIENTE con el instituto**, junto con la cuenta institucional misma (supuesto de
  la spec). Hasta que se confirme, el sistema puede funcionar, pero la checklist de despliegue
  lo marca como no cumplido.

Los reenvíos (FR-024) y el correo del código no llevan la clave, así que el riesgo se limita al
primer correo de cada expediente.

**Alternativas descartadas**

| Alternativa | Motivo |
|---|---|
| Poner la clave en los datos del trabajo de pg-boss | Quedaría legible en la tabla de pg-boss y en su archivo de trabajos terminados |
| Enviar el primer correo dentro de la petición | Contradice RC05 y ADR-005: un fallo del correo afectaría el registro |
| Primer correo sin la clave | Contradice FR-017 y la clarificación ("solo en el cargo, en pantalla, impreso y por correo") |
| Generar una clave nueva para el correo | Habría dos claves válidas para un mismo expediente |
| Que el worker de Notificaciones genere el cargo | Notificaciones dependería de Recepción, y Recepción ya depende de Notificaciones (ciclo prohibido) |

**Secreto nuevo**: `CLAVE_CIFRADO_NOTIFICACIONES` en `.env` (se genera en la instalación, README).
