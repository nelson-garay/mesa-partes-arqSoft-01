# ADR-024 · Esquema `observaciones` de solo anexado: el cierre es la existencia de la subsanación y las versiones son una cadena

**Estado**: **[DECISIÓN]** aprobada por el responsable (2026-12-13) · **Funcionalidad**: 004 · **Atributos**: DA01 Trazabilidad e
integridad; DA05 Mantenibilidad · **Relacionada con**: ADR-003, ADR-012, ADR-015, ADR-011

## Contexto

La 004 necesita guardar tres hechos: una observación, la subsanación que la cierra y los documentos de esa
subsanación con su declaración (AGREGA o REEMPLAZA). La constitución (Principio II) exige que los documentos
se versionen y nunca se sobrescriban, y que de cada uno pueda saberse si fue agregado o reemplazado, cuándo,
por quién y cuál era la versión previa. El FR-029 de la 003 prohíbe que una observación toque derivaciones.

**Lo que ya hay** (verificado en `backend/migrations/`):

- `recepcion.documento` no tiene versiones, tiene `UNIQUE (expediente_id, sha256)` y un trigger que rechaza
  `UPDATE` y `DELETE` (006). Sus CHECK de clase solo admiten SOLICITUD, DOCUMENTO, VOUCHER y DIGITALIZADO.
- Cada módulo con datos propios tiene su esquema, un trigger `impedir_modificacion` en `UPDATE`, `DELETE` y
  `TRUNCATE`, y `GRANT SELECT, INSERT` sin más (010 para `respuestas`). Las referencias entre esquemas son
  lógicas, sin clave foránea (C4 nivel 3, regla 3).
- Una respuesta guarda los metadatos de sus documentos en su propio esquema y usa el volumen de Recepción
  (`respuestas.documento_respuesta`, 010; ADR-012).
- **La migración 013 está libre**: la última es `012_archivo.sql`; 007 decidió no escribir índice
  (`specs/007-reportes-minimos/validacion.md`, ADR-020) y la única reserva es `013_conformidad.sql` de la
  fase 5 de la 005 (`specs/005-respuesta-consulta-archivo/plan.md:68`), que no está implementada.
  `checkOrder: true` (`src/shared/db/migraciones.ts:33`) impide usar la 014 sin la 013.

## Alternativas

| | Alternativa | A favor | En contra |
|---|---|---|---|
| **A** | **Esquema propio `observaciones` con tres tablas de solo anexado; la observación está vigente mientras no exista su subsanación; los documentos de la subsanación guardan su propio metadato y una referencia lógica al documento que reemplazan** | Cumple «sin UPDATE ni DELETE» sin excepciones; no toca `recepcion.documento`; igual que 010 | El «vigente» se calcula (un `NOT EXISTS`), no se lee de una columna |
| B | Añadir `estado` o `cerrada_en` a la observación y actualizarlo al subsanar | Lectura simple | Exige `UPDATE`: rompe la inmutabilidad y obliga a una excepción en el trigger como la de `recepcion.proteger_expediente` |
| C | Añadir `version` y `reemplaza_id` a `recepcion.documento` | Una sola cadena de versiones en un lugar | Cambia una tabla inmutable de 002, su `UNIQUE (expediente_id, sha256)` y sus CHECK; mezcla en Recepción un acto que es de Observaciones |
| D | Guardar la observación como un evento del historial | Sin tablas nuevas | El historial no es un almacén de lectura (no se consulta por expediente en la bandeja) y su detalle no se usa para decidir reglas |

## Decisión

**Alternativa A**, en la migración **`013_observaciones.sql`**.

1. **`observaciones.observacion`**: `id`, `expediente_id`, `expediente_codigo`, `numero` (1, 2, 3… por
   expediente), `motivo`, `area_id`, `area_nombre`, `responsable_id`, `responsable_rol`, `envio_id` (nulo sin
   correo), `clave_idempotencia`, `registrada_en`. `UNIQUE (expediente_id, numero)` y
   `UNIQUE (responsable_id, clave_idempotencia)`. Un trigger `BEFORE INSERT` exige que, si `numero > 1`, la
   observación `numero - 1` del mismo expediente **ya tenga su subsanación**. Así «una sola vigente» lo
   garantiza la base aunque falle el bloqueo de la aplicación (defensa en profundidad de ADR-027).
2. **`observaciones.subsanacion`**: `id`, `observacion_id` **`UNIQUE`**, `expediente_id`, `recibida_en`,
   `clave_idempotencia`; `UNIQUE (expediente_id, clave_idempotencia)`. Un trigger comprueba que el
   expediente coincide con el de la observación. **La observación está vigente si no existe fila en
   `subsanacion` con su `id`**: no hay columna de estado que actualizar.
3. **`observaciones.documento_subsanacion`**: `id` (es también el nombre del archivo, como en 010),
   `subsanacion_id`, `expediente_id`, `orden`, `declaracion` (`AGREGA` o `REEMPLAZA`; en la API y el dominio, `accion`), `clase` (la del documento
   reemplazado o `DOCUMENTO` si agrega), `reemplaza_documento_id` y `reemplaza_origen` (`RECEPCION` o
   `SUBSANACION`), `nombre_original`, `tipo_mime`, `tamano_bytes`, `sha256`, `ruta`, `incorporado_en`.
   - Un CHECK liga las tres columnas: `AGREGA` ⇒ ambas de reemplazo nulas; `REEMPLAZA` ⇒ ambas informadas.
   - **`UNIQUE (reemplaza_documento_id) WHERE reemplaza_documento_id IS NOT NULL`**: una versión solo se
     reemplaza una vez. Con dos reemplazos simultáneos, la base rechaza el segundo aunque el bloqueo falle.
   - Un trigger comprueba, cuando `reemplaza_origen = 'SUBSANACION'`, que el destino existe y es del mismo
     expediente. Con `RECEPCION` el destino vive en otro esquema: lo comprueba la aplicación contra Recepción
     (no hay clave foránea entre esquemas).
4. **Versión vigente** de un documento = la que ninguna otra fila reemplaza. Se calcula sobre
   `recepcion.documento` (por el puerto de Recepción) y `documento_subsanacion`; no se guarda.
5. **Permisos y triggers**: los tres con `impedir_modificacion` en `UPDATE OR DELETE` y `TRUNCATE`;
   `REVOKE ALL ... FROM PUBLIC`; `GRANT USAGE` del esquema y `GRANT SELECT, INSERT` a `app_mesa_partes`. Sin
   `UPDATE` ni `DELETE`.
6. **Referencia al documento original**: solo por `reemplaza_documento_id` + `reemplaza_origen = 'RECEPCION'`.
   `recepcion.documento` **no cambia**: ni su trigger, ni su `UNIQUE`, ni sus CHECK.
7. **La misma migración** amplía `notificaciones.envio_plantilla_valida` con `AVISO_OBSERVACION` (ADR-029).
   `referencia_tipo` **no hace falta ampliarlo**: el aviso se refiere al expediente (`EXPEDIENTE`).
8. **`Down`**: restaura el CHECK a tres plantillas y borra el esquema (falla si ya hay avisos de observación,
   como la 010; se documenta).

Detalle de columnas, restricciones y consultas en [data-model.md](../data-model.md).

## Consecuencias

- **Positivas**: nada se actualiza ni se borra; el expediente, sus documentos y sus derivaciones no cambian;
  una subsanación es un solo `INSERT` coherente; el volumen y la verificación semanal se reutilizan.
- **Negativas**: «observado» y «versión vigente» se calculan con una subconsulta (con índices, ver
  data-model.md); la integridad de `reemplaza_origen = 'RECEPCION'` depende de la aplicación y de su prueba
  de concurrencia; el `Down` no es reversible con datos.
- **Si se recorta la 004**: no se integra la rama ni la 013, y la reserva de la fase 5 de la 005 sigue
  siendo la 013.

## Aprobación

**[DECISIÓN]** Aprobada por el responsable el 2026-12-13.