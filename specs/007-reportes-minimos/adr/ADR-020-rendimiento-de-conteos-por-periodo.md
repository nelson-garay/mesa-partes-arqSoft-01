# ADR-020 · Conteos por periodo con rango sobre `recibido_en`; el índice solo si la medición lo exige

**Estado**: **Aceptada** (2026-12-12) · **aprobada con cambio de numeración** (índice = 013; fase 5 de la 005 = 014) · **Funcionalidad**: 007 · **Atributos**: DA10
Rendimiento; DA05 Mantenibilidad · **Relacionada con**: ADR-018

## Contexto

El reporte cuenta expedientes por día, mes o año **de Lima** (SC-005: un ingreso a las 23:30 cuenta en
ese día) y por estado, hasta con 180 000 expedientes (AC06). Meta de la spec: menos de 5 s (SC-008);
meta interna del plan: p95 ≤ 2 s.

**No se pudo obtener un plan de ejecución real**: este plan no corre Docker ni `EXPLAIN`. Lo que sigue es
**razonamiento sobre las migraciones existentes**, marcado **[SUPUESTO sin verificar]**.

**Índices existentes** (tras la 012):

- `recepcion.expediente`: PK `id`; `(canal, revisado_en, recibido_en)`; `(tipo_tramite_id, recibido_en)`;
  parcial `(recibido_en) WHERE derivado_en IS NULL`. Ninguno sirve a un rango sobre `recibido_en` solo.
- `derivacion.derivacion`: `(expediente_id, creada_en)`; `(area_destino_id, estado, finalidad, creada_en)`
  (completo); parciales `(area_origen_id, creada_en DESC) WHERE archivada_en IS NULL` y
  `(area_origen_id, archivada_en DESC) WHERE archivada_en IS NOT NULL`.
- `derivacion.archivo_expediente`: `UNIQUE (expediente_id)`. `respuestas.respuesta`:
  `(expediente_id, registrada_en)`.

## Alternativas

**Cómo expresar el periodo**

| | Alternativa | Veredicto |
|---|---|---|
| **A** | **Rango `recibido_en >= desde AND recibido_en < hasta`**, con los extremos convertidos a instantes de Lima | **Propuesta**: sargable y con la misma semántica |
| B | `(recibido_en AT TIME ZONE 'America/Lima')::date` (el patrón de la lista de Recepción, `postgres-expediente.repository.ts:257`) | Descartada: aplica una función a la columna; ningún índice sobre `recibido_en` sirve, ni siquiera uno nuevo |
| C | Un índice por expresión sobre la fecha de Lima | Sirve al día, a mes y año a medias; hay que repetir la expresión exacta; descartada |

**Qué índices**

| | Alternativa | Veredicto |
|---|---|---|
| **A** | **Sin índice por adelantado; medir; crear `expediente_por_ingreso (recibido_en)` en la migración 013 solo si la medición lo exige** | **Propuesta** (Principio VI) |
| B | Crear el índice ya, en la 013 | Sencillo, pero una migración y una coordinación con la 013 que quizá no hacen falta |
| C | Tabla de conteos precalculados por día | Descartada: contradice «estado actual» y añade un trabajo de mantenimiento |

## Decisión propuesta

1. **Periodo como rango** sobre `recibido_en`, sin zona en el cálculo de fechas y con `AT TIME ZONE
   'America/Lima'` en la consulta (Lima es UTC−5 fijo).
2. **Hechos por búsqueda de índice**: `archivo_expediente` (único), `respuesta_por_expediente` y
   `derivacion_por_expediente` ya cubren las tres comprobaciones de existencia. No hace falta ningún
   índice para ellas.
3. **Alcance por área como semiunión** (no JOIN): un expediente con varias derivaciones se cuenta una vez
   y la suma sigue igualando al total.
4. **Predicado del área escrito para usar los parciales.** Para el origen, la consulta enuncia las dos
   ramas (`area_origen_id = a AND archivada_en IS NULL` **o** `... AND archivada_en IS NOT NULL`), de modo
   que cada rama implica el predicado de uno de los índices parciales y el planificador puede combinarlos.
   Para el destino sirve `derivacion_bandeja`. **[SUPUESTO sin verificar]** que lo combine así.
5. **Lo que probablemente falta**: sin un índice con `recibido_en` primero, un día o un mes recorre toda la
   tabla de expedientes para devolver pocas filas. Con 180 000 expedientes y la columna `condiciones`
   (jsonb) en la fila, **[SUPUESTO sin verificar]** del orden de cientos de milisegundos en caliente;
   con las bases de prueba de 002 a 005, indiferente. PostgreSQL 18 podría usar
   `(tipo_tramite_id, recibido_en)` con un «salto» sobre la primera columna **[SUPUESTO sin verificar]**:
   no se cuenta con eso.
6. **Puerta de decisión (fase 4).** Con la base de rendimiento: si el plan de un **día** muestra `Seq Scan`
   sobre `recepcion.expediente` **y** el p95 de k6 supera 2 s, se escribe `013_reportes-indices.sql`
   (`CREATE INDEX expediente_por_ingreso ON recepcion.expediente (recibido_en)`) y se repite la medición.
   Si no, se anota en `validacion.md` que no hizo falta.
7. **Pruebas**:
   - *Plan de consulta* (integración, **sin ejecutar** en este plan): `EXPLAIN (FORMAT JSON)` de día, mes,
     año y área; falla si hay `Seq Scan` sobre `derivacion.derivacion` o `respuestas.respuesta`; sobre
     `recepcion.expediente` solo informa.
   - *k6 acotada* (`perf/reportes.k6.js`, **sin ejecutar**): 2 minutos, 20 usuarios (5 operadores, 10 de
     área, 3 de Dirección, 2 administradores; un PDF cada 20 s en total); p95 ≤ 2 s, máximo < 5 s, 0 %
     de errores. Requiere precarga con ingresos repartidos en varios meses (hoy las precargas no los
     reparten): tarea de la fase 4.

## Consecuencias

- **Positivas**: correcta en todos los husos desde el primer día; sin migración si la base es chica;
  decisión basada en una medición y no en una suposición.
- **Negativas**: si la medición pide el índice, se usa la **013** y la reserva de la fase 5 de la 005 pasa a la
  **014** (cambio aprobado el 2026-12-12; tarea T049). **No se usa la 014 antes que la 013** (`checkOrder` está
  activo). Hasta que se mida, un reporte de un día sobre una tabla grande puede ser lento.
- **Se revisa** al crecer el volumen o al agregar hechos al reporte.

## Coordinación con la fase 5 de la 005

**La fase 5 de la 005 (conformidad del voucher; T118 y T124 de su `tasks.md`) no se empieza hasta que la 007 cierre la tarea T047** (la puerta de decisión del índice). Los artefactos de la 005 **no se renumeran todavía**: la tarea T049 lo hace solo si se escribe la 013.

**Regla de numeración (decisión aprobada por el responsable el 2026-12-12):** la primera migración que se escriba toma la **013** y la segunda la **014**, **sin huecos**. Si T047 decide que no hace falta el índice, la 007 **no escribe migración** y la Fase 5 de la 005 **conserva la 013**. Si hace falta, el índice de la 007 es la **013** y la Fase 5 de la 005 pasa a la **014**. No hay huecos ni una 014 antes de la 013 (`checkOrder`). Con esto queda resuelto el punto que estaba pendiente sobre la 005.

## Aprobación

Aprobada el 2026-12-12 con un cambio: el índice se numera **013** y la reserva de la fase 5 de la 005 pasa a **014**. Sigue **[PENDIENTE]** la medición misma: nadie ha ejecutado esto.
