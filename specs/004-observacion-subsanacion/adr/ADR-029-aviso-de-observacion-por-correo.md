# ADR-029 · Aviso de observación: plantilla `AVISO_OBSERVACION`, adaptador copiado del de Respuestas; reenvío manual como recorte opcional

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA11 Notificación por
correo; DA04 Seguridad; DA03 Disponibilidad · **Relacionada con**: ADR-013, ADR-016, ADR-024

## Contexto

Al observar, si el expediente tiene correo, el administrado recibe un aviso que menciona el código y remite a
la consulta, **sin motivo y sin clave** (spec 004, FR-011, FR-014, FR-036; RC05). Sin correo no hay error: el
área ve `SIN_CORREO` (FR-012). Un fallo de envío no pierde la observación y se aplican los reintentos y el
registro de fallo existentes (FR-013).

**Lo que ya hay** (verificado):

- `NotificacionesAdapter` de Respuestas obtiene `datosParaRespuesta` de Recepción (el correo no sale de ahí),
  arma el mensaje con `plantilla-aviso-respuesta.ts` y llama a `notificaciones.programar(mensaje, { envioId })`
  dentro de la transacción vigente. El `envioId` se genera **antes de guardar** y la respuesta, inmutable, lo
  conserva.
- `notificaciones.envio_plantilla_valida` es un CHECK con `CODIGO_VERIFICACION`, `CARGO_RECEPCION` y
  `AVISO_RESPUESTA` (010 lo amplió así); el tipo `PlantillaCorreo` (`notificaciones/domain/mensaje-correo.ts:5`)
  lo repite en código. `referencia_tipo` admite `EXPEDIENTE`, que sirve.
- Reintentos: 7 con espera creciente desde 360 s, tope de 6 h; contenido cifrado con AES-GCM; causas
  `DESTINATARIO`, `CONFIGURACION`, `TEMPORAL` y `CONTENIDO_INVALIDO`.
- **Hallazgo**: el reenvío existente (`POST /recepcion/expedientes/:id/notificaciones/:envioId/reenvio`,
  `ReenviarCargoUseCase`) **siempre reconstruye el cargo** (`plantilla: 'CARGO_RECEPCION'`) para el envío
  fallido que se le indique. Usarlo con un aviso de observación fallido enviaría un cargo, no el aviso. El
  FR-013 original de la spec decía «el mismo reenvío … que ya existe (002, 005)»: **para el cargo es cierto; para un aviso
  no** (la 005 no ofrece reenvío de avisos). **[DECISIÓN]** (2026-12-13): el reenvío manual queda **fuera de la
  primera entrega** y el FR-013 de la spec se corrigió: el aviso se reintenta automáticamente y el área ve el estado
  PENDIENTE, ENVIADO, FALLIDO o SIN_CORREO.

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Plantilla nueva `AVISO_OBSERVACION` y adaptador copiado; reintentos automáticos y estado visible; el reenvío manual propio (con `notificaciones.reenviar`) queda como recorte opcional** | Cumple el FR-013 corregido; el reenvío, si se hace, no puede mandar un cargo por error | Un correo mal escrito no tiene salida manual en la primera entrega |
| B | Reutilizar la plantilla `AVISO_RESPUESTA` con otro texto | Sin migración de CHECK | Mezcla dos avisos; el estado de aviso de una respuesta y el de una observación serían indistinguibles |
| C | Reutilizar la ruta de reenvío de Recepción | Sin código nuevo | Envía el cargo equivocado (hallazgo) |
| D | Reenvío manual propio obligatorio en la primera entrega | Salida para un correo mal escrito | Un caso de uso y una ruta más; descartada por plazo (queda como recorte opcional dentro de A) |

## Decisión

**Alternativa A.**

1. **Plantilla**: `PlantillaCorreo` gana `'AVISO_OBSERVACION'`; **la migración 013** (ADR-024) reemplaza
   `envio_plantilla_valida` con las cuatro plantillas. No se amplía `referencia_tipo`. El cambio de código en
   Notificaciones es solo el tipo.
2. **Contenido** (`observaciones/infrastructure/plantilla-aviso-observacion.ts`): asunto «Su trámite {código}
   tiene una observación»; texto con el nombre de la institución, el código y la dirección de la consulta
   (`config.respuestas.avisoUrl`, la misma de `RESPUESTA_AVISO_URL`: **no hay variable nueva**). **Sin motivo,
   sin clave, sin nombre de personal ni del área.** Todo valor se escapa en el HTML (FR-014). Se prueba con
   una aserción sobre el contenido final (SC-002): el motivo y la clave no aparecen.
3. **Adaptador** `NotificacionesAdapter` de `observaciones`, copia del de Respuestas: `programarAviso(aviso,
   { envioId })`, `estadosDe(expedienteId)`; sin correo no hace nada ni falla.
4. **`envioId` antes de guardar**: `Observacion.crear` recibe `envioId = tieneCorreo ? uuidv7() : null`; la
   fila lo conserva (ADR-024). `tieneCorreo` sale de `datosParaRespuesta` de Recepción (el correo no sale).
5. **Todo o nada**: la observación, el aviso encolado (pg-boss en la misma transacción, ADR-013) y el evento
   se confirman juntos (FR-009).
6. **Estado del aviso** para el área: `SIN_CORREO | PENDIENTE | ENVIADO | FALLIDO`, con `intentos` y
   `enviadoEn`, copiando `estado-aviso.ts`. En la primera entrega es el estado del envío de la observación (`envio_id`); si luego se
   añade el reenvío, será el del **último envío de la cadena** (los envíos se enlazan por `reenvioDe`).
7. **Reenvío manual: recorte opcional, fuera de la primera entrega** **[DECISIÓN]**. Si más adelante hay
   tiempo, el diseño previsto es `POST /observaciones/expedientes/{expedienteId}/observaciones/{observacionId}/aviso/reenvio`
   (USUARIO_AREA y DIRECCION_GENERAL con derivación vigente, regla de acceso de ADR-015), solo si el último envío
   está `FALLIDO` (si no, 409 `ENVIO_NO_FALLIDO`), reconstruyendo el aviso sin motivo y llamando a
   `notificaciones.reenviar(envioId, mensaje, { actor })`. Está descrito en el contrato como **opcional**; no forma
   parte del plan base ni de los criterios de aceptación de la primera entrega.
8. **No se corrige** el reenvío de Recepción (cargo solo): es una limitación existente de 002/005 que no
   pertenece a esta funcionalidad. Se anota en la entrega.

## Consecuencias

- **Positivas**: el motivo no sale por correo por construcción; el estado, los reintentos y el cifrado son los
  de siempre; no hay forma de enviar por error un cargo en lugar del aviso.
- **Negativas**: una migración que toca una tabla de otro módulo (el CHECK; patrón ya usado por la 010); sin
  reenvío manual en la primera entrega, un aviso `FALLIDO` solo se recupera con los reintentos automáticos.
- **Operación**: sigue pendiente con el instituto la cuenta SMTP real (ADR-013); en pruebas, Mailpit.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.