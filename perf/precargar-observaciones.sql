-- T091 — Precarga de volumen para medir SC-012 de la 004 (perf/consulta.k6.js y perf/subsanacion.k6.js):
-- expedientes observados, subsanados y con versiones reemplazadas, para que la consulta pública, las
-- bandejas y el detalle del área trabajen con un volumen realista de observaciones y no con una base sin
-- ellas. `perf/consulta.k6.js` NO se edita: se corre igual que en la 005, sobre esta base (D7).
--
-- SOLO PARA LA BASE DE RENDIMIENTO. Igual que `precargar-respuestas.sql`: se carga por SQL con el rol
-- `postgres` y SIN eventos de historial ni archivos en `documentos/`; las huellas y rutas son sintéticas.
-- Por eso en esta base NO se evalúan la cadena de huellas del historial ni `verificar-documentos`, y la
-- descarga de estas versiones no sirve (no hay archivo). Nunca en producción ni en la base de las demás
-- pruebas.
--
-- Uso (con el sistema levantado con perf/.env.k6, DESPUÉS de `sembrar-perf` y de
-- `perf/precargar-derivacion.sql`, de la que toma los expedientes PERF-2000-*):
--   docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 \
--     < perf/precargar-observaciones.sql
--
-- Qué hace, sobre los expedientes «sueltos» recibidos por el área de atención de prueba y no archivados
-- (PERF-2000-005001 en adelante), repartidos en tres grupos de hasta 300:
--   V (vigentes):   una observación sin subsanar;
--   S (subsanados): una observación subsanada, con un documento que AGREGA;
--   R (cadena):     una observación subsanada con un documento que AGREGA, una segunda subsanada con un
--                   documento que REEMPLAZA al anterior y una tercera vigente.
-- Si ya está cargada, no hace nada. NO fue ejecutada al escribirla: la primera corrida es parte de T095
-- y debe revisarse el aviso final.

DO $perf$
DECLARE
  usr_area      uuid;
  area_atencion uuid;
  nombre_area   text;
BEGIN
  IF EXISTS (SELECT 1 FROM observaciones.observacion WHERE expediente_codigo LIKE 'PERF-%') THEN
    RAISE NOTICE 'La precarga de observaciones ya está hecha: no se repite.';
    RETURN;
  END IF;

  SELECT u.id, a.area_id INTO usr_area, area_atencion
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    WHERE u.nombre_usuario LIKE 'perf.area.%' ORDER BY u.id DESC LIMIT 1;
  IF usr_area IS NULL THEN
    RAISE EXCEPTION 'Faltan los usuarios de prueba: ejecute antes `sembrar-perf`.';
  END IF;
  SELECT nombre INTO nombre_area FROM administracion.area WHERE id = area_atencion;

  -- Grupo por expediente: 0 = V, 1 = S, 2 = R (hasta 300 de cada uno).
  CREATE TEMP TABLE perf_obs ON COMMIT DROP AS
  SELECT x.expediente_id, x.expediente_codigo, x.recibida_en, (x.n - 1) / 300 AS grupo,
         gen_random_uuid() AS obs1, gen_random_uuid() AS sub1, gen_random_uuid() AS doc1,
         gen_random_uuid() AS obs2, gen_random_uuid() AS sub2, gen_random_uuid() AS doc2,
         gen_random_uuid() AS obs3
    FROM (
      SELECT d.expediente_id, d.expediente_codigo, d.recibida_en,
             row_number() OVER (ORDER BY d.expediente_codigo) AS n
        FROM derivacion.derivacion d
       WHERE d.expediente_codigo LIKE 'PERF-2000-%'
         AND d.area_destino_id = area_atencion
         AND d.estado = 'RECIBIDA'
         AND d.finalidad = 'ATENCION'
         AND NOT d.es_devolucion
         AND d.archivada_en IS NULL
         AND substring(d.expediente_codigo FROM 11)::integer > 5000
    ) x
   WHERE x.n <= 900;

  IF NOT EXISTS (SELECT 1 FROM perf_obs) THEN
    RAISE EXCEPTION 'No hay expedientes sueltos recibidos: ejecute antes precargar-derivacion.sql.';
  END IF;

  -- Observación 1 de los tres grupos.
  INSERT INTO observaciones.observacion
    (id, expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre, responsable_id,
     responsable_rol, clave_idempotencia, registrada_en)
  SELECT obs1, expediente_id, expediente_codigo, 1, 'Falta la copia del documento (precarga de rendimiento).',
         area_atencion, nombre_area, usr_area, 'USUARIO_AREA', gen_random_uuid(),
         recibida_en + interval '1 day'
    FROM perf_obs;

  -- Subsanación 1 de los grupos S y R, con su documento que AGREGA.
  INSERT INTO observaciones.subsanacion (id, observacion_id, expediente_id, clave_idempotencia, recibida_en)
  SELECT sub1, obs1, expediente_id, gen_random_uuid(), recibida_en + interval '2 days'
    FROM perf_obs WHERE grupo IN (1, 2);

  INSERT INTO observaciones.documento_subsanacion
    (id, subsanacion_id, expediente_id, orden, declaracion, clase, nombre_original, tipo_mime,
     tamano_bytes, sha256, ruta, incorporado_en)
  SELECT doc1, sub1, expediente_id, 1, 'AGREGA', 'DOCUMENTO', 'subsanacion-' || expediente_codigo || '.pdf',
         'application/pdf', 200000, sha256(doc1::text::bytea),
         'documentos/2000/01/' || doc1::text, recibida_en + interval '2 days'
    FROM perf_obs WHERE grupo IN (1, 2);

  -- Grupo R: segunda observación subsanada con un REEMPLAZA de la versión anterior, y una tercera vigente.
  INSERT INTO observaciones.observacion
    (id, expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre, responsable_id,
     responsable_rol, clave_idempotencia, registrada_en)
  SELECT obs2, expediente_id, expediente_codigo, 2, 'El documento presentado no se lee (precarga de rendimiento).',
         area_atencion, nombre_area, usr_area, 'USUARIO_AREA', gen_random_uuid(),
         recibida_en + interval '3 days'
    FROM perf_obs WHERE grupo = 2;

  INSERT INTO observaciones.subsanacion (id, observacion_id, expediente_id, clave_idempotencia, recibida_en)
  SELECT sub2, obs2, expediente_id, gen_random_uuid(), recibida_en + interval '4 days'
    FROM perf_obs WHERE grupo = 2;

  INSERT INTO observaciones.documento_subsanacion
    (id, subsanacion_id, expediente_id, orden, declaracion, clase, reemplaza_documento_id,
     reemplaza_origen, nombre_original, tipo_mime, tamano_bytes, sha256, ruta, incorporado_en)
  SELECT doc2, sub2, expediente_id, 1, 'REEMPLAZA', 'DOCUMENTO', doc1, 'SUBSANACION',
         'corregido-' || expediente_codigo || '.pdf', 'application/pdf', 200000, sha256(doc2::text::bytea),
         'documentos/2000/01/' || doc2::text, recibida_en + interval '4 days'
    FROM perf_obs WHERE grupo = 2;

  INSERT INTO observaciones.observacion
    (id, expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre, responsable_id,
     responsable_rol, clave_idempotencia, registrada_en)
  SELECT obs3, expediente_id, expediente_codigo, 3, 'Falta la firma (precarga de rendimiento).',
         area_atencion, nombre_area, usr_area, 'USUARIO_AREA', gen_random_uuid(),
         recibida_en + interval '5 days'
    FROM perf_obs WHERE grupo = 2;

  RAISE NOTICE 'Precarga hecha: % observaciones (% vigentes), % subsanaciones y % documentos.',
    (SELECT count(*) FROM observaciones.observacion WHERE expediente_codigo LIKE 'PERF-%'),
    (SELECT count(*) FROM observaciones.observacion o WHERE o.expediente_codigo LIKE 'PERF-%'
      AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id)),
    (SELECT count(*) FROM observaciones.subsanacion s
      JOIN observaciones.observacion o ON o.id = s.observacion_id WHERE o.expediente_codigo LIKE 'PERF-%'),
    (SELECT count(*) FROM observaciones.documento_subsanacion d
      WHERE d.expediente_id IN (SELECT expediente_id FROM perf_obs));
END
$perf$;

ANALYZE observaciones.observacion;
ANALYZE observaciones.subsanacion;
ANALYZE observaciones.documento_subsanacion;
