# ADR-025 · Autorización de la subida: una petición multipart con código y clave, autenticada antes del primer archivo

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA04 Seguridad; DA10
Rendimiento; DA03 Disponibilidad · **Relacionada con**: ADR-014, ADR-016, ADR-017, ADR-015

## Contexto

El administrado debe subsanar sin sesión y sin un token nuevo (spec 004, FR-018): se autentica con su código
y su clave **en la misma petición** que lleva los archivos. Hoy la subida pública (`/publico/adjuntos`) se
autoriza con un token de envío de un solo uso (ADR-014) y `crearSubida` (`recepcion/presentation/
subida.middleware.ts`) acepta **un** archivo (`.single('archivo')`, `files: 1`, `fields: 2`) y lo escribe en
`temporal/` **antes** de que nadie lo valide. La autenticación de la consulta es `AutenticadorConsulta`
(`consulta/application/autenticador-consulta.ts`), con contadores por origen y por código reservados antes de
verificar (ADR-017) y devueltos solo si la clave es correcta.

Tres problemas:

1. **Orden.** En un cuerpo `multipart/form-data` los campos y los archivos llegan en orden. Si se acepta un
   archivo antes de autenticar, cualquiera podría escribir hasta 30 MB en disco sin credenciales.
2. **Anfitrión.** `consulta` es una hoja que nadie importa (ADR-015) y es dueña de `AutenticadorConsulta`;
   la regla de la subsanación es de `observaciones`. Ninguno puede importar al otro.
3. **Contadores.** Un archivo inválido **después** de autenticar no debe contar como intento de clave
   (FR-035), y un código inexistente, una clave errónea o una forma inválida deben dar la misma respuesta.

**Verificación hecha para este plan** (prototipo local con el `multer 2.5.0` del proyecto, sin Docker):

| Caso | Resultado observado |
|---|---|
| Campos de texto antes de los archivos | `fileFilter` los ve ya en `req.body` (`codigo`, `clave`) |
| `fileFilter` asíncrono (50 ms) | Funciona: multer espera a que llame al callback |
| Archivo antes del campo `codigo` | `fileFilter` no lo ve; se rechaza y **0 bytes** se escriben |
| Campo posterior a los archivos | Llega a `req.body` al terminar el análisis (sirve para datos no sensibles) |
| Sin archivos | `fileFilter` no se llama: la autenticación **no puede depender** de él |
| Más archivos que `files` | `Too many files` y nada queda escrito |

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Una sola petición `multipart/form-data`; `codigo` y `clave` van antes de los archivos; la autenticación corre en el `fileFilter` del primer archivo (y, si no hay archivos, después del análisis); `consulta` es el anfitrión HTTP y llama a un puerto que `observaciones` cumple** | Una sola petición, sin token, sin sesión; ningún byte se escribe sin autenticar; `consulta` sigue siendo hoja | La autenticación se dispara desde un `fileFilter` (se memoiza para no contar dos veces) |
| B | Dos pasos: autenticar y recibir un token de subida, y subir con él | Reutiliza la ruta de adjuntos de Recepción | Es lo que la spec descarta (sin token nuevo); más superficie: emisión, expiración y repetición de un secreto más (como ADR-016) |
| C | Escribir los archivos y autenticar al final | Más simple | Escritura sin autenticar: un atacante llena el disco; los contadores no protegen el espacio |
| D | Clave en una cabecera (`X-Clave-Consulta`) para autenticar antes de leer el cuerpo | Autentica antes del cuerpo | La clave en cabeceras se filtra a registros de proxy (ADR-016 la descartó en URL y enlaces); `pino-http` y Caddy registran cabeceras |
| E | `observaciones` importa `AutenticadorConsulta` desde `consulta` | Sin puerto | `consulta` deja de ser hoja; `observaciones` pasaría a depender de `consulta` y esta de aquella (lectura de la observación vigente): ciclo |

## Decisión

**Alternativa A.**

1. **Ruta y anfitrión.** `POST /api/v1/publico/seguimiento/subsanacion` (`multipart/form-data`) la sirve el
   módulo **`consulta`** (`consulta.routes.ts`), con las mismas cabeceras `Cache-Control: no-store` y
   `Referrer-Policy: no-referrer` y el mismo middleware de origen. Se monta **antes** de la autenticación
   del personal, como las demás rutas `/publico/*`.
2. **Puerto del consumidor.** `consulta` declara `Subsanaciones` (puerto) con `presentar(...)` y
   `documentosVigentes(expedienteId)`; `observaciones` lo cumple por estructura con una fábrica que
   `aplicacion.ts` inyecta (ADR-015). Ni `consulta` importa `observaciones` ni al revés
   (reglas nuevas de dependency-cruiser en [api-publica-modulos.md](../contracts/api-publica-modulos.md)).
3. **Orden de campos.** Se exige: `codigo`, `clave`, `declaraciones` (JSON) y luego los archivos
   (`archivos`, repetido). Un archivo que llega antes de `codigo` o `clave` se rechaza **sin escribir nada**
   con `400 ORDEN_DE_CAMPOS_INVALIDO`. Es un error de forma del cliente, no depende de si el código existe.
   El frontend lo cumple porque `FormData` conserva el orden de `append`.
4. **Autenticación una sola vez.** Un middleware propio de `consulta` envuelve a multer (que llega por
   `recepcion.archivos`, ADR-026): en el `fileFilter` del primer archivo llama a `autenticar(...)` y
   **memoiza la promesa en `res.locals`**; los demás archivos la esperan. Si el envío no trae archivos,
   `autenticar` corre al terminar el análisis. En ambos casos el **trabajo es el mismo** que en la consulta
   (relleno si la forma es inválida, Argon2id siempre, contadores reservados antes de verificar).
5. **Respuestas.** `DENEGADO` → `401 CONSULTA_NO_AUTORIZADA`; `BLOQUEADO` → `429 CONSULTA_BLOQUEADA`; mismos
   cuerpo y cabeceras que la consulta (sin `Retry-After`). El evento de denegación o bloqueo es el que ya
   escribe `AutenticadorConsulta` (`SEGUIMIENTO_DENEGADO`, `SEGUIMIENTO_BLOQUEADO`).
6. **Contadores.** Con `ACIERTO`, `autenticar` **ya devolvió las reservas** de código y origen. Por eso todo
   lo posterior (archivo inválido, reemplazo inválido, sin observación vigente, archivado, fallo del
   registro) **no cuenta como intento de clave** (FR-035) y no hay lógica adicional. **No se usa
   `comprobacionAdicional`**: el reemplazo inválido ocurre ya autenticado y se informa con mensaje claro
   (el administrado conoce sus documentos; FR-017).
7. **Límites de tamaño.** 10 MB por archivo (`ADJUNTO_MAXIMO_MB`) y 30 MB por envío (`ENVIO_MAXIMO_MB`), más
   un máximo de **10 archivos** por envío, `SUBSANACION_MAX_ARCHIVOS` **[DECISIÓN]** (2026-12-13): es un
   **límite técnico configurable, no una regla institucional** (FR-038 de la spec). El total se controla (a) con `Content-Length` antes de
   leer el cuerpo y (b) con un acumulador en el almacenamiento, que aborta al pasar de 30 MB; en ambos casos
   `413 ENVIO_MUY_GRANDE`.
8. **Un archivo por declaración.** `declaraciones` es un arreglo con una entrada por archivo y en el mismo
   orden: `{ accion: 'AGREGA' | 'REEMPLAZA', reemplazaDocumentoId? }`. Un archivo repetido (misma huella)
   dentro del envío se rechaza (`400 ARCHIVO_REPETIDO`): descartarlo en silencio, como hace la recepción,
   descuadraría las declaraciones.
9. **Repetición.** Cabecera `Idempotency-Key` (UUID, como el resto del sistema); la repetición con la misma
   clave **después de autenticar** devuelve la subsanación ya registrada (`UNIQUE (expediente_id,
   clave_idempotencia)`).
10. **Límite por IP del formulario** (`express-rate-limit`, ADR-014) **no se aplica**: los contadores de
    ADR-017 ya limitan por origen y por código; sumar un tercero cambiaría el comportamiento observable
    frente a la consulta (SC-007).

## Consecuencias

- **Positivas**: una petición; sin token ni sesión; ningún archivo toca el disco antes de autenticar; los
  contadores y la respuesta indistinguible son los de la 005 sin tocar su código; `consulta` sigue siendo hoja.
- **Negativas**: el cliente debe respetar el orden de campos (probado con un caso de contrato); el
  `fileFilter` asíncrono con memoización es poco habitual y exige una prueba que cuente las reservas (una sola
  por petición); un cliente con más de 30 MB recibe 413 después de autenticar o de leer `Content-Length`.
- **Riesgo** (se acepta): autenticar con Argon2id dentro de una petición de hasta 30 MB mantiene la conexión
  abierta; el límite de 10 archivos y de tamaño acota el daño. La prueba k6 mínima (ver plan) lo mide.
- Si el orden de campos resultara frágil en producción, la alternativa B queda como plan de repliegue.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.