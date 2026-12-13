# ADR-026 · Archivos de la subsanación: mismo volumen y mismas reglas de Recepción, con un dueño efímero del adjunto temporal

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA01 Trazabilidad e
integridad; DA04 Seguridad; DA05 Mantenibilidad · **Relacionada con**: ADR-012, ADR-025, ADR-024, ADR-015

## Contexto

Los documentos de una subsanación deben validarse (tipo, tamaño y contenido) antes de guardarse
(constitución, Principio IV) y escribirse una sola vez en el volumen de ADR-012, con huella verificable.

**Lo que ya hay** (verificado):

- `crearSubida` escribe un archivo en `temporal/<uuid>` mientras calcula su SHA-256 y lo deja en `res.locals`.
  Es de **un** archivo.
- `SubirAdjuntoUseCase` valida el contenido (`ValidadorDocumento`: PDF dañado, protegido o con contenido
  activo; ZIP cifrado, anidado o con contenido que no sea PDF) y crea la fila de `recepcion.adjunto_temporal`.
  `ConfirmarAdjuntoUseCase` la pasa a `documentos/AAAA/MM/<id>` con `link` y la marca usada; si la
  transacción se revierte, quien llama quita el enlace (`archivos.descartar`).
- `recepcion.adjunto_temporal` exige **un dueño**: `token_envio_hash` (32 bytes) **o** `usuario_id`
  (`adjunto_un_dueno`, 006:208). El administrado que subsana no tiene ninguno.
- Los documentos de derivación y de respuesta guardan su metadato en su esquema y entran en la verificación
  semanal por `documentosExternos` (`aplicacion.ts`).

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Reutilizar `adjunto_temporal` con un dueño efímero: 32 bytes aleatorios por petición, guardados como `token_envio_hash`, que nunca salen del servidor** | Sin migración en `recepcion`; la validación, la limpieza de temporales vencidos y el `link` son los de siempre | Se usa una columna con un nombre pensado para otro dueño (se documenta en el código y en data-model.md) |
| B | Ampliar `adjunto_temporal` con `expediente_id` como tercer dueño | Semántica limpia | Migración sobre una tabla de otro módulo (013 tocaría `recepcion`) para una columna efímera; el CHECK `adjunto_un_dueno` cambia |
| C | Validar y enlazar sin pasar por `adjunto_temporal` | Menos filas | Un archivo escrito en `temporal/` que no se confirma ni se borra queda huérfano: nadie lo limpia (la limpieza parte de la tabla) |
| D | Duplicar el validador en `observaciones` | Sin tocar Recepción | Dos copias de la regla de contenido (Principio IV) que divergen; ADR-018 aceptó una copia solo para una fórmula de tres líneas |

## Decisión

**Alternativa A.** **[DECISIÓN]** El responsable aprobó el 2026-12-13 usar `token_envio_hash` como **dueño
efímero** del adjunto temporal: guarda el SHA-256 de 32 bytes aleatorios generados por petición, que nunca salen
del servidor, sin tocar el esquema `recepcion`. El uso queda documentado en el código y en `data-model.md`.

1. **Recepción amplía su API pública** (`recepcion/index.ts`, aditivo, sin cambiar lo existente):
   - `archivos.crearSubidaMultiple({ maximoArchivos, envioMaximoMb, antesDelPrimerArchivo })`: variante de
     `crearSubida` con `.array('archivos')`, `files: maximoArchivos`, `fileSize: ADJUNTO_MAXIMO_MB`, un
     acumulador de bytes (aborta con `ENVIO_MUY_GRANDE` al pasar de `envioMaximoMb`) y el gancho asíncrono de
     ADR-025. Es el mismo almacenamiento con huella (`AlmacenamientoConHuella`).
   - `archivos.subirTemporalDeEnvio(archivo, duenoEfimero)` y `archivos.confirmarDeEnvio(temporalId,
     duenoEfimero)`: las mismas operaciones que `subirTemporal` y `confirmar`, con un dueño que no es un
     usuario. Internamente es `{ tipo: 'TOKEN', tokenHash: sha256(duenoEfimero) }`.
   - `expedientes.documentosPresentados(expedienteId)`: lista de solo lectura (`id`, `clase`,
     `nombreOriginal`, `tipoMime`, `tamanoBytes`, `incorporadoEn`, `sha256`) **sin** registrar
     `EXPEDIENTE_CONSULTADO` (la lista de FR-017 no es una consulta de datos personales del administrado).
   - `expedientes.identidadParaHistorial(expedienteId)`: el texto `<tipo de documento> <número>` del actor
     ADMINISTRADO (002, FR-028), sin entregar más datos (ADR-030).
2. **Dos fases** en `SubsanarExpedienteUseCase` de `observaciones`:
   - **Fase 1, fuera de la transacción** y ya autenticado: por cada archivo, `subirTemporalDeEnvio` (valida el
     contenido). Si alguno se rechaza, se borran **todos** los temporales del envío y se responde el motivo
     (todo o nada, FR-021, SC-006). La validación (CPU y lectura de disco) no mantiene el bloqueo del expediente.
   - **Fase 2, una unidad de trabajo** (ADR-011): bloqueo del expediente (ADR-027), reglas, `confirmarDeEnvio`
     de cada archivo, `INSERT` de subsanación y documentos, eventos de historial. Si algo falla, rollback y
     `archivos.descartar(ruta)` de cada enlace creado, como `RegistrarRespuestaUseCase`.
3. **Metadato propio**: `observaciones.documento_subsanacion` (ADR-024) con la ruta
   `documentos/AAAA/MM/<id>`; **no** se escribe en `recepcion.documento`.
4. **Verificación semanal** (FR-027): `observaciones` exporta `crearDocumentosSubsanacion(pool)`
   (`{ ruta, sha256 }`) y `aplicacion.ts` lo suma a `documentosExternos` junto a derivación y respuestas. Sin
   esto, la tarea semanal informaría los archivos de subsanación como huérfanos.
5. **Entrega** de una versión anterior al personal: `archivos.leerVerificado(ruta, sha256)` (la huella se
   comprueba antes de entregar; si no coincide, `DocumentoAlteradoError`), con el evento previo de ADR-030.
6. **Limpieza**: un envío rechazado deja `temporal/` limpio; lo que escape lo recoge la limpieza de temporales
   vencidos (2 h, cada 30 min), porque toda fila de `adjunto_temporal` tiene `expira_en`.
7. **Duplicados con la recepción**: `UNIQUE (expediente_id, sha256)` de `recepcion.documento` **no aplica** a
   `documento_subsanacion`; subir otra vez el mismo archivo declarándolo REEMPLAZA es válido y queda como una
   versión nueva idéntica. [PROPUESTA] No se rechaza: el administrado puede estar reenviando el mismo PDF por
   error de selección, pero no se inventa una regla que la spec no pide.

## Consecuencias

- **Positivas**: una sola regla de validación y un solo volumen; ningún archivo huérfano; las pruebas de
  contenido de 002 (fixtures de `backend/tests/fixtures/archivos`) cubren también la subsanación.
- **Negativas**: cuatro métodos nuevos en la API pública de Recepción (cambio aditivo en un módulo entregado;
  sus pruebas existentes no cambian); el significado de `token_envio_hash` se amplía a «dueño efímero» y debe
  quedar escrito donde se usa.
- **Riesgo**: dos transacciones por envío (validar y registrar) pueden dejar archivos válidos en `temporal/`
  si el proceso cae entre ambas; los recoge la limpieza (punto 6). No es una pérdida de datos.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.