# ADR-030 · Historial de la 004: cinco acciones nuevas sobre el expediente, actor ADMINISTRADO y registro antes de entregar

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA01 Trazabilidad e
integridad; DA04 Seguridad · **Relacionada con**: ADR-003, ADR-011, ADR-022, ADR-024

## Contexto

Toda observación, subsanación y documento incorporado o reemplazado debe generar un evento con actor, área,
fecha y hora, tipo de actuación y motivo (constitución, Principio I; spec 004, FR-031 a FR-033). Las
operaciones sensibles registran su evento **antes** de entregar o confirmar el resultado (ADR-022 como patrón),
y una consulta denegada no revela contenido.

**Lo que ya hay** (verificado en `historial/domain/evento.ts` y las migraciones 004 y 005):

- `ACCIONES` y `TIPOS_ENTIDAD` son listas **en código**; `historial.evento.accion` y `entidad_tipo` **no
  tienen CHECK**, así que agregar acciones no necesita migración (ADR-022 lo comprobó para
  `REPORTE_EXPEDIENTES_GENERADO`). `actor_tipo` sí tiene CHECK: `USUARIO`, `SISTEMA`, `ANONIMO`,
  `ADMINISTRADO`.
- El detalle rechaza claves que coinciden con `contraseña|password|hash|clave.?consulta|codigo.?verificacion|
  token` a cualquier profundidad.
- 003 y 005 usan `entidad = EXPEDIENTE` (id y código) y ponen lo demás en `detalle` (por ejemplo
  `RESPUESTA_REGISTRADA`). Cada módulo declara su `RegistroHistorial` y un `HistorialAdapter`.
- Una denegación se registra en **su propia transacción** (`registrarDenegado`), para que quede aunque la
  operación se revierta (`RegistrarRespuestaUseCase`).
- La consulta registra con actor `ANONIMO` «administrado (sin cuenta)» porque no conoce un documento de
  identidad. Recepción registra al administrado como `ADMINISTRADO` con `<tipo de documento> <número>`.
- `Notificaciones` ya registra `NOTIFICACION_PROGRAMADA`, `NOTIFICACION_ENVIADA`, `NOTIFICACION_FALLIDA` y
  `NOTIFICACION_REENVIO_SOLICITADO` por sí misma.

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Cinco acciones nuevas en `ACCIONES`, entidad `EXPEDIENTE`, `RegistroHistorial` propio de `observaciones`; el evento va en la misma transacción que el acto; la entrega de una versión anterior registra antes de responder; el actor de la subsanación es `ADMINISTRADO`** | Sin migración; mismo patrón que 003 y 005; cumple FR-031 a FR-033 | Hay que añadir las acciones y sus pruebas de catálogo |
| B | Tipo de entidad nuevo `OBSERVACION` | Filtro más fino | Cambia `TIPOS_ENTIDAD`, el contrato del historial y su pantalla; el expediente ya es el hilo común de lo que le ocurre |
| C | Reutilizar `DOCUMENTO_INCORPORADO` y `RESPUESTA_REGISTRADA` | Sin acciones nuevas | Confunde los documentos de subsanación con los de ingreso en la ficha y en la verificación |
| D | Actor `ANONIMO` como la consulta | Sin datos personales en el evento | Incumple FR-032 (el administrado identificado por el expediente) |

## Decisión

**Alternativa A.**

1. **Acciones nuevas** (en `ACCIONES`; sin migración):

   | Acción | Cuándo | Detalle (sin claves prohibidas) |
   |---|---|---|
   | `OBSERVACION_REGISTRADA` | Al observar | `observacionId`, `numero`, `areaId`, `motivo`, `aviso: boolean` |
   | `SUBSANACION_RECIBIDA` | Al subsanar | `subsanacionId`, `observacionId`, `documentos` (cantidad), `agregados`, `reemplazados` |
   | `DOCUMENTO_SUBSANACION_INCORPORADO` | Un evento por documento que AGREGA | `subsanacionId`, `documentoId`, `nombre`, `tipoMime`, `tamanoBytes`, `huella` |
   | `DOCUMENTO_SUBSANACION_REEMPLAZADO` | Un evento por documento que REEMPLAZA | lo anterior + `reemplazaDocumentoId` y `reemplazaOrigen` |
   | `DOCUMENTO_SUBSANACION_DESCARGADO` | Al entregar una versión de subsanación al personal | `documentoId`, `derivacionIds`, `huella` |

   Lo de ingreso sigue en `DOCUMENTO_DESCARGADO` (descarga de documentos de Recepción por la ruta de
   Derivación, sin cambios). El aviso usa los eventos de Notificaciones y su reenvío, los de siempre.
2. **Entidad**: `EXPEDIENTE`, con `id` y `etiqueta` = código. **No se añade tipo de entidad.**
3. **Mismo acto, misma transacción**: el evento de observar y los de subsanar se registran **dentro** de la
   unidad de trabajo del acto (ADR-011); si el registro falla, no queda la observación ni la subsanación ni
   el aviso (FR-009, FR-026, FR-033). Los eventos de los documentos y el de la subsanación llevan la misma
   `secuencia` ordenada: primero los documentos y al final `SUBSANACION_RECIBIDA`.
4. **Auditoría previa de entrega** (`DOCUMENTO_SUBSANACION_DESCARGADO`, ADR-022 como patrón): se comprueba el
   acceso por derivación vigente, se **lee el archivo con su huella verificada** (si no coincide:
   `DOCUMENTO_ALTERADO`, que el sistema ya responde con 500), se **registra el evento** y solo entonces se responde con los bytes. Si el
   historial no responde: **503 `AUDITORIA_NO_DISPONIBLE`** y ningún archivo (mismo código que ADR-022), con
   una prueba de historial caído.
5. **Actor**:
   - Observar: el usuario en sesión (`usuarioActual()`), con rol, área y nombre de usuario, como Respuestas.
   - Subsanar: **`ADMINISTRADO`** con `nombreUsuario = «<tipo de documento> <número>»`, que Recepción entrega
     ya formateado (`identidadParaHistorial`, ADR-026). No se usa la sesión aunque llegue la cookie del
     personal a `/publico/*` (regla de Recepción). **Nunca** se registra la clave.
6. **`RegistroHistorial` propio** (`observaciones/domain/registro-historial.port.ts`): `registrar(evento)`
   con `actor?` opcional; el `HistorialAdapter` usa el actor explícito si viene y, si no, el usuario en
   sesión (si tampoco hay, lanza un error: una actuación de personal sin sesión es un defecto).
7. **Denegaciones**: sin acceso o sin competencia → `ACCESO_DENEGADO` en su propia transacción, con
   `{ motivo }` y sin contenido de la observación ni de los documentos (FR-032). Credenciales de la
   subsanación incorrectas o bloqueadas → los eventos que ya escribe `AutenticadorConsulta`
   (`SEGUIMIENTO_DENEGADO`, `SEGUIMIENTO_BLOQUEADO`). Un rechazo posterior a la autenticación (sin observación
   vigente, archivo inválido) **no escribe evento**: no hubo actuación ni cambio (misma práctica que Respuestas).
8. **Lo que no se registra**: la lectura de la lista de observaciones por un área con acceso (igual que la
   lista de respuestas de 005); sí se registra la denegación.

## Consecuencias

- **Positivas**: trazabilidad completa sin tocar el esquema del historial; cada documento tiene su evento con
  su huella; la entrega de versiones no puede saltarse la auditoría.
- **Negativas**: un administrado con documento de identidad queda en el detalle de los eventos de subsanación
  (ya ocurre con `EXPEDIENTE_REGISTRADO`; Ley 29733, finalidad de trazabilidad); cinco acciones más en el
  catálogo, que `historial.contract.test.ts` y la pantalla del historial deben aceptar.
- **Pendiente de verificar en la implementación**: que `ACCIONES` se valide solo en código (no en OpenAPI del
  historial); si el contrato de historial enumera las acciones, se actualiza en la misma entrega.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.