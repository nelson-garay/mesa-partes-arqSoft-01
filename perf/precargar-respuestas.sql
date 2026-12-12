-- T105 — Precarga de volumen para las pruebas de rendimiento de la 005 (perf/respuestas.k6.js y
-- perf/consulta.k6.js, SC-011): respuestas y expedientes archivados, para que la vista de
-- archivados, las bandejas con el predicado `archivada_en IS NULL` y las lecturas de la consulta
-- trabajen con un volumen realista y no con una base casi vacía.
--
-- SOLO PARA LA BASE DE RENDIMIENTO. Igual que `precargar-derivacion.sql`: se carga por SQL con el
-- rol `postgres` y SIN eventos de historial (la verificación de la cadena de huellas y SC-005 no
-- se evalúan en esta base). Nunca en producción ni en la base de las demás pruebas.
--
-- Uso (con el sistema levantado con perf/.env.k6, DESPUÉS de `sembrar-perf` y de
-- `perf/precargar-derivacion.sql`, de la que toma los expedientes PERF-2000-*):
--   docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 \
--     < perf/precargar-respuestas.sql
--
-- Qué hace, sobre los expedientes «sueltos» ya recibidos por el área de atención de prueba
-- (PERF-2000-005001 en adelante, derivación RECIBIDA):
--   - una respuesta (sin documento ni aviso) por cada uno;
--   - el archivo de la mitad (acto inmutable más las marcas de una sola escritura), con lo que la
--     vista de archivados tiene volumen y las bandejas dejan de listarlos.
-- Si ya está cargada, no hace nada. NO fue ejecutada al escribirla: la primera corrida es parte
-- de T106 y debe revisarse el aviso final.

DO $perf$
DECLARE
  usr_area     uuid;
  area_atencion uuid;
  nombre_area  text;
BEGIN
  IF EXISTS (SELECT 1 FROM respuestas.respuesta WHERE expediente_codigo LIKE 'PERF-%') THEN
    RAISE NOTICE 'La precarga de respuestas ya está hecha: no se repite.';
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

  CREATE TEMP TABLE perf_resp ON COMMIT DROP AS
  SELECT d.expediente_id, d.expediente_codigo, d.recibida_en,
         row_number() OVER (ORDER BY d.expediente_codigo) AS n
    FROM derivacion.derivacion d
   WHERE d.expediente_codigo LIKE 'PERF-2000-%'
     AND d.area_destino_id = area_atencion
     AND d.estado = 'RECIBIDA'
     AND d.finalidad = 'ATENCION'
     AND NOT d.es_devolucion
     AND d.archivada_en IS NULL
     AND substring(d.expediente_codigo FROM 11)::integer > 5000;

  IF NOT EXISTS (SELECT 1 FROM perf_resp) THEN
    RAISE EXCEPTION 'No hay expedientes sueltos recibidos: ejecute antes precargar-derivacion.sql.';
  END IF;

  INSERT INTO respuestas.respuesta
    (expediente_id, expediente_codigo, area_id, area_nombre, responsable_id, responsable_rol,
     texto, clave_idempotencia, registrada_en)
  SELECT expediente_id, expediente_codigo, area_atencion, nombre_area, usr_area, 'USUARIO_AREA',
         'Respuesta de la precarga de rendimiento ' || n, gen_random_uuid(),
         recibida_en + interval '1 day'
    FROM perf_resp;

  -- Archiva la mitad (las pares): el acto y las marcas de una sola escritura.
  INSERT INTO derivacion.archivo_expediente
    (expediente_id, expediente_codigo, titulo, area_id, archivado_por, archivador_rol, motivo,
     archivado_en)
  SELECT expediente_id, expediente_codigo, 'AREA', area_atencion, usr_area, 'USUARIO_AREA',
         'Trámite concluido (precarga de rendimiento).', recibida_en + interval '2 days'
    FROM perf_resp WHERE n % 2 = 0;

  UPDATE derivacion.derivacion d
     SET archivada_en = a.archivado_en
    FROM derivacion.archivo_expediente a
   WHERE d.expediente_id = a.expediente_id AND a.expediente_codigo LIKE 'PERF-2000-%'
     AND d.archivada_en IS NULL;

  UPDATE recepcion.expediente e
     SET archivado_en = a.archivado_en, archivado_por = a.archivado_por
    FROM derivacion.archivo_expediente a
   WHERE e.id = a.expediente_id AND a.expediente_codigo LIKE 'PERF-2000-%'
     AND e.archivado_en IS NULL;

  RAISE NOTICE 'Precarga hecha: % respuestas y % archivados.',
    (SELECT count(*) FROM respuestas.respuesta WHERE expediente_codigo LIKE 'PERF-%'),
    (SELECT count(*) FROM derivacion.archivo_expediente WHERE expediente_codigo LIKE 'PERF-%');
END
$perf$;

ANALYZE respuestas.respuesta;
ANALYZE derivacion.archivo_expediente;
ANALYZE derivacion.derivacion;
ANALYZE recepcion.expediente;
