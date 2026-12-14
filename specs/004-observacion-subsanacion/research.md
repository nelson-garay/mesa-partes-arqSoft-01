# Investigación: Observación y subsanación (004)

**Plan**: [plan.md](plan.md) · **Spec**: [spec.md](spec.md) · **ADR**: [adr/](adr/) (ADR-024 a ADR-031)

Cada entrada: **Decisión**, **Justificación**, **Alternativas**. Las decisiones grandes tienen su ADR y aquí solo
se resumen. Marcas: **[DECISIÓN]** ya tomada por el responsable (en la spec o en el encargo del plan),
**[PROPUESTA]** mía y a la espera de aprobación, **[SUPUESTO]** dato que no comprobé, **[PENDIENTE]** depende
del docente o del instituto. Fecha de verificación del código: 2026-12-13, rama `004-observacion-subsanacion`.

## Hallazgos que cambian la spec o el plan

| # | Hallazgo | Efecto |
|---|---|---|
| H1 | **El reenvío por el personal existente solo reenvía el cargo.** `ReenviarCargoUseCase` (`recepcion/application/reenviar-cargo.use-case.ts`) arma siempre `plantilla: 'CARGO_RECEPCION'`, sea cual sea el envío fallido. La 005 no ofrece reenvío del aviso de respuesta. | **[DECISIÓN]** (2026-12-13): el reenvío manual queda **fuera de la primera entrega**; FR-013 corregido (reintentos automáticos y estado PENDIENTE, ENVIADO, FALLIDO o SIN_CORREO). El reenvío propio (ADR-029) es un recorte opcional. |
| H2 | **`adjunto_temporal` exige un dueño** (token o usuario) y el administrado que subsana no tiene ninguno. | ADR-026: dueño efímero de 32 bytes por petición, sin migración en `recepcion`. |
| H3 | **La prueba de lista blanca de la consulta compara las claves exactas** del cuerpo (`consulta-lista-blanca.contract.test.ts:82`). | `observacion` es **opcional y ausente** sin observación vigente (ADR-028): la prueba existente sigue pasando sin editarse. |
| H4 | **`reportes.contract.test.ts` no prueba `OBSERVADO`**, solo `ATENDIDO` (línea 160); `OBSERVADO` solo está en `filtros-esquema.test.ts:102`. | ADR-031: una prueba **nueva** cubre `OBSERVADO` por la API, sin editar archivos de 007. |
| H5 | **La compuerta de Derivación exige un área** (`adquirir(expedienteId, areaId)`); la subsanación no tiene área. | ADR-027: método aditivo `bloquear(expedienteId)` en `crearCompuertaExpediente`. |
| H6 | **El reporte nunca vería un expediente «Recibido» observado**: observar exige una derivación de atención recibida, que ya hace al expediente «En trámite» como mínimo. | Los casos de la prueba de equivalencia (ADR-031) son En trámite, Respondido y Archivado con observación vigente. |
| H7 | **`Respuestas` no impide responder con una observación vigente** (spec [PENDIENTE] 3) y archivar tampoco. Un expediente puede quedar archivado con la observación vigente y entonces **no se puede subsanar** (archivado = solo lectura). | Se documenta como limitación; la consulta le dice al administrado que el expediente está archivado ([PENDIENTE] 5). No se toca 005. |

## D1. Esquema de datos de solo anexado (ADR-024)

- **Decisión**: esquema `observaciones` con `observacion`, `subsanacion` y `documento_subsanacion`; la
  observación está vigente mientras no exista su subsanación; las versiones forman una cadena por
  `reemplaza_documento_id`; migración `013_observaciones.sql`, que también amplía `envio_plantilla_valida`.
- **Justificación**: cumple «sin UPDATE ni DELETE» sin excepciones, no toca `recepcion.documento` y sigue el
  patrón de 010. «Una sola vigente» y «un solo reemplazo» las garantiza la base con `UNIQUE` y disparadores,
  además del bloqueo.
- **Alternativas**: columna `estado` en la observación (exige `UPDATE`); versiones en `recepcion.documento`
  (cambia una tabla inmutable y su `UNIQUE`); guardar la observación como evento del historial (no es un
  almacén de lectura).
- **Verificado**: la 013 está libre (último archivo `012_archivo.sql`); la reserva `013_conformidad.sql` de la
  fase 5 de la 005 no está implementada y pasaría a la 014.

## D2. Subida de la subsanación (ADR-025, ADR-026)

- **Decisión**: una petición `multipart/form-data` en `consulta`; `codigo`, `clave` y `declaraciones` antes de
  los `archivos`; autenticación en el `fileFilter` del primer archivo (memoizada) o al terminar si no hay
  archivos; los contadores se devuelven al acertar, así que lo posterior no cuenta; archivos con el almacenamiento,
  el validador y el volumen de Recepción mediante un dueño efímero.
- **Prototipo** (multer 2.5.0, local, sin Docker; `scratchpad/spike.cjs` no se versiona): los campos previos
  llegan al `fileFilter`; el filtro asíncrono se espera; un archivo antes de los campos se rechaza con **0
  bytes escritos**; sin archivos el filtro no se llama; el límite `files` aborta sin escribir.
- **Alternativas**: token de subida previo (la spec lo descarta), escribir y autenticar al final (escribe sin
  autenticar), clave en cabecera (se filtra a registros), importar `AutenticadorConsulta` desde `observaciones`
  (ciclo).
- **Límites**: 10 MB por archivo y 30 MB por envío ya existen en la configuración (`ADJUNTO_MAXIMO_MB`,
  `ENVIO_MAXIMO_MB`); el máximo de archivos por envío (`SUBSANACION_MAX_ARCHIVOS`, 10, **[DECISIÓN]**, FR-038) es un
  límite técnico configurable, no una regla institucional.

## D3. Competencia de observar (ADR-027)

- **Decisión**: `PoliticaObservacion` copiada de `PoliticaRespuesta`, puerto de compuerta propio, bloqueo
  `derivacion:<id>` compartido, decisión después del bloqueo. D-03 sigue **[PENDIENTE]**.
- **Justificación**: el mismo bloqueo serializa observar, responder, archivar y subsanar.
- **Alternativas**: importar la política de Respuestas (par), subirla a `shared/` (edita 005), bloqueo propio
  (no serializa con archivar).

## D4. «Observado» como condición (ADR-028)

- **Decisión**: puertos de lectura en Consulta, Derivación y Recepción; `calcularEstado` y `estado-reporte.ts`
  no cambian; `observacion` es un campo opcional de la consulta pública (ausente si no hay vigente).
- **Alternativas**: estado nuevo (contradice 007 y ADR-018), columna en el expediente (UPDATE), llamar aparte
  desde el frontend (N+1).

## D5. Aviso por correo (ADR-029)

- **Decisión**: plantilla `AVISO_OBSERVACION` (migración 013), adaptador copiado de Respuestas, `envioId`
  generado antes de guardar, sin motivo ni clave, sin reenvío manual en la primera entrega (**[DECISIÓN]**; el reenvío propio queda como recorte opcional).
- **Alternativas**: reutilizar `AVISO_RESPUESTA`, reutilizar el reenvío de Recepción (envía el cargo, H1),
  no ofrecer reenvío.
- **[PENDIENTE] con el docente**: que un aviso sin motivo sea suficiente (spec 1).

## D6. Historial (ADR-030)

- **Decisión**: cinco acciones nuevas en código (sin migración), entidad `EXPEDIENTE`, `RegistroHistorial`
  propio, actor `ADMINISTRADO` para la subsanación, registro antes de entregar una versión anterior.
- **Alternativas**: tipo de entidad nuevo, reutilizar acciones de ingreso, actor `ANONIMO`.

## D7. Reportes (ADR-031)

- **Decisión**: sin cambios; prueba nueva de equivalencia con casos observados, caso de contrato `OBSERVADO`
  → 400 y prueba de que `reportes/` no menciona `observaciones`; el diff de los archivos de 007 debe ser vacío.

## D8. Frontend

- **Decisión** [PROPUESTA]:
  - **Consulta pública**: `Seguimiento.tsx` muestra, solo si `observacion` existe, un apartado «Su trámite
    tiene una observación» (motivo y fecha) y el formulario de subsanación dentro de la misma página (sin
    ruta nueva, para no sacar la clave de la memoria de la página). El formulario lista los documentos
    vigentes (`observacion.documentos`), permite elegir archivos, declarar AGREGA o REEMPLAZA (con una lista
    de los documentos a reemplazar) y envía con `FormData` en el orden obligatorio. Los errores de contenido
    se muestran por archivo y se conservan los archivos elegidos para corregir; un 401 o un 429 usan los mismos
    mensajes que la consulta. **La clave no se guarda** en `localStorage`, `sessionStorage`, cookies ni URL
    (prueba existente de 005 que debe seguir pasando).
  - **Diálogo Observar** en `DetalleDerivacion.tsx`: componente `DialogoObservar.tsx` a imagen de
    `DialogoResponder.tsx` (motivo con contador de 2000 caracteres, aviso de «el motivo lo ve el
    administrado y no viaja por correo», estado del aviso tras registrar). Se muestra solo si
    `observaciones.preparacion` dice `puedeObservar`.
  - **Marca «observado»** en `BandejaArea.tsx`, `Enviados` y el detalle: un texto con etiqueta (`<span
    className="etiqueta">`), **no** un botón ni un cambio de estado o finalidad.
  - **Mesa de Partes** (fase D, recortable): la misma marca en la bandeja y el detalle de Recepción, solo
    texto. `frontend/tests/bandeja.test.tsx:215` busca botones con `/rechaz|devolv|elimin|borrar|observ/i`;
    **no coincide con un texto que no es botón**. Para que la prueba siga pasando sin editarse, la marca no
    puede ser un `button` ni un elemento con `role="button"`, y no debe estar dentro de un enlace con ese rol.
    Se añade una prueba propia que verifica el texto «Observado» y la ausencia de acciones.
  - **Tipos**: `SeguimientoPublico.observacion?` opcional en `frontend/src/api/consulta.ts` (así
    `seguimiento.test.tsx`, que construye el tipo sin el campo, compila sin editarse).
  - **Cliente HTTP**: `solicitar` solo envía JSON; la subsanación usa un `enviarFormulario` nuevo en
    `cliente.ts` (o en `api/consulta.ts`) con `credentials: 'omit'`, sin `Content-Type` manual (el navegador
    pone la frontera) y con `X-Requested-With` y la `Idempotency-Key`.
- **Alternativas**: página de subsanación aparte (obliga a reintroducir código y clave o a guardarlos);
  botón «Observar» en la bandeja (innecesario y colisiona con la prueba de Mesa de Partes).

## D9. Documentación

Ver la lista completa en [plan.md](plan.md#documentación-a-actualizar-en-la-entrega). Lo esencial: C4 nivel 3
(observaciones deja de ser un cuadro vacío; las relaciones nuevas), C4 nivel 4 si aplica, componentes
arquitectónicos, trazabilidad de HU11, HU12 y RF17 a RF20, `openapi.yaml`, specs 002 y 003 donde digan «fuera
de alcance» o «parcial», registro de ADR y estado de las decisiones.

## D10. Pruebas y rendimiento

- **Decisión**: pirámide del proyecto (unitarias → integración → contrato → E2E Playwright) más k6 mínimo
  (consulta con observación y subsanación). Detalle en [plan.md](plan.md#estrategia-de-pruebas).
- **k6 mínimo** [PROPUESTA]: la meta de SC-012 es no degradar la consulta existente; se **reutiliza**
  `perf/consulta.k6.js` con un expediente observado precargado y se añade un escenario corto de subsanación
  (envío de un PDF pequeño). Metas heredadas de 005 y marcadas **[SUPUESTO]** hasta medirlas; no se inventan
  nuevas.

## D11. Configuración y operación

- **Sin variables nuevas obligatorias.** El enlace del aviso usa `RESPUESTA_AVISO_URL` (la misma página de
  consulta). **[DECISIÓN]** `SUBSANACION_MAX_ARCHIVOS` (por defecto 10, entre 1 y 20; límite técnico, FR-038) en `config.ts`.
- **Sin contenedores, dependencias ni tecnologías nuevas.** El único cambio operativo es la migración 013
  (`npm run migrar`): se aplica en la actualización normal.
- **Copias de seguridad**: los documentos de subsanación viven en el mismo volumen `archivos/documentos/` y
  se respaldan con él; el esquema `observaciones` entra en el respaldo de PostgreSQL.

## D12. Dudas que bloquean el diseño

**Ninguna bloquea el diseño.** El responsable resolvió el 2026-12-13 el reenvío manual (fuera de la primera
entrega), el dueño efímero (aprobado), la lista de documentos (se mantiene, **[PENDIENTE]** 7 del docente), el tope
de 10 archivos (límite técnico) y los pasos del recorrido (fuera). Sigue abierta la competencia por tipo de trámite (D-03).
