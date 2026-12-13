-- T043 — Precarga de volumen para la prueba de rendimiento de la 007 (perf/reportes.k6.js y
-- backend/tests/integration/reportes/reportes-plan-consulta.test.ts; SC-001, SC-006; research D6,
-- ADR-020): 12 000 expedientes con `recibido_en` REPARTIDO EN 24 MESES, para que los reportes por
-- día, por mes y por año trabajen con un volumen realista y se pueda medir si hace falta un índice
-- sobre `recibido_en` (decisión T047).
--
-- Por qué una precarga propia: las de la 003 y la 005 (`precargar-derivacion.sql` y
-- `precargar-respuestas.sql`) concentran los ingresos en los últimos 30 días, así que no sirven para
-- probar un mes ni un año. Esas dos NO se modifican.
--
-- SOLO PARA LA BASE DE RENDIMIENTO. Igual que las otras: se carga por SQL con el rol `postgres` y SIN
-- eventos de historial (la verificación de la cadena de huellas y SC-005 no se evalúan en esta base).
-- Nunca se ejecuta en producción ni en la base de las demás pruebas.
--
-- La fecha final de `recibido_en` se inserta ya repartida: el disparador `expediente_protegido`
-- rechaza cualquier UPDATE posterior de esa columna. (Sí permite las marcas de una sola escritura
-- de archivo, que es lo único que se actualiza después, igual que `precargar-respuestas.sql`.)
--
-- Uso (con el sistema levantado con perf/.env.k6 y DESPUÉS de `sembrar-perf`, que crea los usuarios
-- `perf.op.*`, `perf.area.*` y `perf.dir.*` y sus áreas):
--   docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 \
--     < perf/precargar-reportes.sql
--
-- Qué crea (todo con código PERF-2001-NNNNNN: el año 2001 no choca con PERF-2000 ni con el correlativo
-- real):
--   12 000 expedientes, el 1/24 de cada uno de los 24 meses anteriores al actual (500 por mes), en
--   28 días distintos de cada mes y a distintas horas;
--   las 8 combinaciones de hechos de la matriz del reporte, por igual (n módulo 8): archivo,
--   respuesta y derivación presentes o ausentes;
--   las derivaciones (Mesa de Partes → atención o Dirección, a partes iguales) para las combinaciones
--   que las tienen; las de un expediente archivado quedan con la marca `archivada_en`.
-- Volver a ejecutarla NO duplica datos: si ya hay expedientes PERF-2001-*, avisa y no hace nada. Todo el
-- bloque es una sola transacción: si algo falla, no queda nada insertado (se puede corregir y repetir).
-- Para repetirla desde cero hay que recrear la base de rendimiento: los expedientes no se pueden borrar.
-- La primera corrida es parte de T046 y debe revisarse el aviso final.

DO $perf$
DECLARE
  area_mp        uuid;
  area_atencion  uuid;
  area_direccion uuid;
  usr_op         uuid;
  usr_area       uuid;
  nombre_area    text;
  total CONSTANT integer := 12000;
  inicio_mes timestamp;
BEGIN
  IF EXISTS (SELECT 1 FROM recepcion.expediente WHERE codigo LIKE 'PERF-2001-%') THEN
    RAISE NOTICE 'La precarga de reportes ya está hecha (hay expedientes PERF-2001-*): no se repite.';
    RETURN;
  END IF;

  SELECT id INTO area_mp FROM administracion.area ORDER BY creada_en, id LIMIT 1;
  SELECT u.id INTO usr_op FROM administracion.usuario u
    WHERE u.nombre_usuario LIKE 'perf.op.%' ORDER BY u.id DESC LIMIT 1;
  SELECT u.id, a.area_id INTO usr_area, area_atencion
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    WHERE u.nombre_usuario LIKE 'perf.area.%' ORDER BY u.id DESC LIMIT 1;
  SELECT a.area_id INTO area_direccion
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    WHERE u.nombre_usuario LIKE 'perf.dir.%' ORDER BY u.id DESC LIMIT 1;
  IF area_mp IS NULL OR usr_op IS NULL OR usr_area IS NULL OR area_direccion IS NULL THEN
    RAISE EXCEPTION 'Faltan los usuarios de prueba: ejecute antes `sembrar-perf`.';
  END IF;
  SELECT nombre INTO nombre_area FROM administracion.area WHERE id = area_atencion;

  -- Primer día del mes actual en hora de Lima: los 24 meses anteriores son meses completos y pasados.
  inicio_mes := date_trunc('month', now() AT TIME ZONE 'America/Lima');

  CREATE TEMP TABLE perf_rep ON COMMIT DROP AS
  SELECT g AS n,
         uuidv7() AS expediente_id, uuidv7() AS d1, uuidv7() AS op1,
         -- Combinación de hechos: el bit 4 = archivo, el bit 2 = respuesta, el bit 1 = derivación.
         (g % 8) AS combinacion,
         -- Hora de Lima convertida a instante: mes (1 a 24 atrás), día 1 a 28 y hora 8 a 17. El mes sale de
         -- g / 8 para que las 8 combinaciones (g % 8) queden en todos los meses.
         ((inicio_mes
             - ((((g / 8) % 24) + 1) * interval '1 month')
             + (((g / 192) % 28) * interval '1 day')
             + ((8 + (g % 10)) * interval '1 hour')
             + ((g % 60) * interval '1 minute'))
          AT TIME ZONE 'America/Lima') AS en
    FROM generate_series(1, total) AS g;

  INSERT INTO recepcion.expediente
    (id, codigo, anio, correlativo, canal, recibido_en, fecha_presentacion,
     regla_fecha_presentacion, clase_documento, asunto, clave_consulta_hash, clave_idempotencia,
     registrado_por)
  SELECT expediente_id, 'PERF-2001-' || lpad(n::text, 6, '0'), 2001, n, 'PRESENCIAL', en,
         (en AT TIME ZONE 'America/Lima')::date, 'MISMA_FECHA', 'OFICIO',
         'Expediente de reportes ' || n,
         '$argon2id$precarga-de-rendimiento-sin-uso', gen_random_uuid(), usr_op
    FROM perf_rep;

  INSERT INTO recepcion.administrado
    (expediente_id, tipo_documento, numero_documento, nombres, apellidos, correo_verificado)
  SELECT expediente_id, 'DNI', lpad(n::text, 8, '0'), 'Persona', 'Reporte ' || n, false
    FROM perf_rep;

  -- Derivación: las combinaciones con el bit 1 (impares). Mesa de Partes → atención o Dirección.
  INSERT INTO derivacion.operacion (id, tipo, usuario_id, clave_idempotencia, creada_en)
  SELECT op1, 'DERIVACION', usr_op, gen_random_uuid(), en + interval '5 minutes'
    FROM perf_rep WHERE combinacion % 2 = 1;

  INSERT INTO derivacion.derivacion
    (id, operacion_id, expediente_id, expediente_codigo, area_origen_id, area_destino_id,
     responsable_id, responsable_rol, responsable_area_id, creada_en, indicaciones, finalidad,
     es_devolucion)
  SELECT d1, op1, expediente_id, 'PERF-2001-' || lpad(n::text, 6, '0'), area_mp,
         -- (n / 8) % 2 y no n % 2: las derivaciones son las combinaciones impares, que son los n impares.
         CASE WHEN (n / 8) % 2 = 0 THEN area_atencion ELSE area_direccion END,
         usr_op, 'OPERADOR_MESA_PARTES', area_mp, en + interval '5 minutes',
         'Para su atención (precarga de reportes).', 'ATENCION', false
    FROM perf_rep WHERE combinacion % 2 = 1;

  UPDATE recepcion.expediente x
     SET derivado_en = p.en + interval '5 minutes', derivado_por = usr_op
    FROM perf_rep p WHERE x.id = p.expediente_id AND p.combinacion % 2 = 1;

  -- Respuesta: las combinaciones con el bit 2.
  INSERT INTO respuestas.respuesta
    (expediente_id, expediente_codigo, area_id, area_nombre, responsable_id, responsable_rol,
     texto, clave_idempotencia, registrada_en)
  SELECT expediente_id, 'PERF-2001-' || lpad(n::text, 6, '0'), area_atencion, nombre_area,
         usr_area, 'USUARIO_AREA', 'Respuesta de la precarga de reportes ' || n,
         gen_random_uuid(), en + interval '1 day'
    FROM perf_rep WHERE (combinacion / 2) % 2 = 1;

  -- Archivo: las combinaciones con el bit 4 (4 a 7).
  INSERT INTO derivacion.archivo_expediente
    (expediente_id, expediente_codigo, titulo, area_id, archivado_por, archivador_rol, motivo,
     archivado_en)
  SELECT expediente_id, 'PERF-2001-' || lpad(n::text, 6, '0'), 'MESA_DE_PARTES', area_mp, usr_op,
         'OPERADOR_MESA_PARTES', 'Trámite concluido (precarga de reportes).', en + interval '2 days'
    FROM perf_rep WHERE combinacion >= 4;

  -- Marcas de una sola escritura del archivo (como `precargar-respuestas.sql`); `recibido_en` no se toca.
  UPDATE derivacion.derivacion d
     SET archivada_en = a.archivado_en
    FROM derivacion.archivo_expediente a
   WHERE d.expediente_id = a.expediente_id AND a.expediente_codigo LIKE 'PERF-2001-%'
     AND d.archivada_en IS NULL;
  UPDATE recepcion.expediente x
     SET archivado_en = a.archivado_en, archivado_por = a.archivado_por
    FROM derivacion.archivo_expediente a
   WHERE x.id = a.expediente_id AND a.expediente_codigo LIKE 'PERF-2001-%'
     AND x.archivado_en IS NULL;

  RAISE NOTICE 'Precarga hecha: % expedientes PERF-2001 entre % y % (hora de Lima).',
    (SELECT count(*) FROM recepcion.expediente WHERE codigo LIKE 'PERF-2001-%'),
    (SELECT min((en AT TIME ZONE 'America/Lima')::date) FROM perf_rep),
    (SELECT max((en AT TIME ZONE 'America/Lima')::date) FROM perf_rep);
END
$perf$;

-- Estadísticas al día: el planificador elige el plan como lo haría con datos reales.
ANALYZE recepcion.expediente;
ANALYZE recepcion.administrado;
ANALYZE derivacion.operacion;
ANALYZE derivacion.derivacion;
ANALYZE derivacion.archivo_expediente;
ANALYZE respuestas.respuesta;
