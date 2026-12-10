-- T155 — Precarga de datos para la prueba de rendimiento de la 003 (perf/derivacion.k6.js, SC-008):
-- 6 000 expedientes y 11 000 derivaciones, para que las bandejas, el índice de derivaciones
-- vigentes y los conteos trabajen con un volumen realista y no con una base vacía.
--
-- SOLO PARA LA BASE DE RENDIMIENTO. Se carga por SQL con el rol `postgres` y SIN eventos de
-- historial: la verificación de integridad del historial (cadena de huellas) y SC-005 NO se
-- evalúan en esta base, porque estas filas no tienen su evento. Nunca se ejecuta en producción
-- ni en la base de las demás pruebas.
--
-- Uso (con el sistema levantado con perf/.env.k6 y DESPUÉS de `sembrar-perf`, que crea los
-- usuarios `perf.op.*`, `perf.area.*` y `perf.dir.*` y sus áreas):
--   docker compose exec -T postgres psql -U postgres -d mesa_partes -v ON_ERROR_STOP=1 \
--     < perf/precargar-derivacion.sql
--
-- Qué crea (todo con código PERF-2000-NNNNNN: el año 2000 no choca con el correlativo real):
--   2 500 expedientes "cadena":      Mesa de Partes → atención (DERIVADA) → Dirección
--                                    (1 250 pendientes y 1 250 recibidas)
--   2 500 expedientes "devolución":  Mesa de Partes → atención (DEVUELTA) → devolución a Mesa de
--                                    Partes (1 250 pendientes y 1 250 recibidas)
--   1 000 expedientes "sueltos":     Mesa de Partes → atención (600 pendientes, 400 recibidas)
-- Respeta los disparadores: cada derivación nace PENDIENTE_RECEPCION y pasa a su estado por
-- transiciones válidas. Si ya está cargada, no hace nada.

DO $perf$
DECLARE
  area_mp        uuid;
  area_atencion  uuid;
  area_direccion uuid;
  usr_op         uuid;
  usr_area       uuid;
  usr_dir        uuid;
  pares CONSTANT integer := 5000;   -- 2 500 cadenas + 2 500 devoluciones
  sueltos CONSTANT integer := 1000;
BEGIN
  IF EXISTS (SELECT 1 FROM recepcion.expediente WHERE codigo LIKE 'PERF-%') THEN
    RAISE NOTICE 'La precarga ya está hecha (hay expedientes PERF-*): no se repite.';
    RETURN;
  END IF;

  -- El área inicial es la de Mesa de Partes; las otras dos las creó sembrar-perf.
  SELECT id INTO area_mp FROM administracion.area ORDER BY creada_en, id LIMIT 1;
  SELECT u.id INTO usr_op FROM administracion.usuario u
    WHERE u.nombre_usuario LIKE 'perf.op.%' ORDER BY u.id DESC LIMIT 1;
  SELECT u.id, a.area_id INTO usr_area, area_atencion
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    WHERE u.nombre_usuario LIKE 'perf.area.%' ORDER BY u.id DESC LIMIT 1;
  SELECT u.id, a.area_id INTO usr_dir, area_direccion
    FROM administracion.usuario u
    JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
    WHERE u.nombre_usuario LIKE 'perf.dir.%' ORDER BY u.id DESC LIMIT 1;
  IF area_mp IS NULL OR usr_op IS NULL OR usr_area IS NULL OR usr_dir IS NULL THEN
    RAISE EXCEPTION 'Faltan los usuarios de prueba: ejecute antes `sembrar-perf` (T154).';
  END IF;

  CREATE TEMP TABLE perf_exp ON COMMIT DROP AS
  SELECT g AS n,
         uuidv7() AS expediente_id, uuidv7() AS d1, uuidv7() AS d2,
         uuidv7() AS op1, uuidv7() AS op2,
         CASE WHEN g <= pares / 2 THEN 'CADENA'
              WHEN g <= pares THEN 'DEVOLUCION'
              ELSE 'SUELTO' END AS tipo,
         now() - random() * interval '30 days' AS en
    FROM generate_series(1, pares + sueltos) AS g;

  INSERT INTO recepcion.expediente
    (id, codigo, anio, correlativo, canal, recibido_en, fecha_presentacion,
     regla_fecha_presentacion, clase_documento, asunto, clave_consulta_hash, clave_idempotencia,
     registrado_por, derivado_en, derivado_por)
  SELECT expediente_id, 'PERF-2000-' || lpad(n::text, 6, '0'), 2000, n, 'PRESENCIAL', en,
         en::date, 'MISMA_FECHA', 'OFICIO', 'Expediente de carga ' || n,
         '$argon2id$precarga-de-rendimiento-sin-uso', gen_random_uuid(),
         usr_op, en + interval '5 minutes', usr_op
    FROM perf_exp;

  INSERT INTO recepcion.administrado
    (expediente_id, tipo_documento, numero_documento, nombres, apellidos, correo_verificado)
  SELECT expediente_id, 'DNI', lpad(n::text, 8, '0'), 'Persona', 'Carga ' || n, false
    FROM perf_exp;

  -- Operaciones: la derivación de ingreso (todas) y la de segundo paso (cadenas y devoluciones).
  INSERT INTO derivacion.operacion (id, tipo, usuario_id, clave_idempotencia, creada_en)
  SELECT op1, 'DERIVACION', usr_op, gen_random_uuid(), en + interval '5 minutes' FROM perf_exp;
  INSERT INTO derivacion.operacion (id, tipo, usuario_id, clave_idempotencia, creada_en)
  SELECT op2, CASE tipo WHEN 'CADENA' THEN 'DERIVACION' ELSE 'DEVOLUCION' END,
         usr_area, gen_random_uuid(), en + interval '1 hour'
    FROM perf_exp WHERE tipo <> 'SUELTO';

  -- Primera derivación: Mesa de Partes → atención, para atención.
  INSERT INTO derivacion.derivacion
    (id, operacion_id, expediente_id, expediente_codigo, area_origen_id, area_destino_id,
     responsable_id, responsable_rol, responsable_area_id, creada_en, indicaciones, finalidad,
     es_devolucion)
  SELECT d1, op1, expediente_id, 'PERF-2000-' || lpad(n::text, 6, '0'), area_mp, area_atencion,
         usr_op, 'OPERADOR_MESA_PARTES', area_mp, en + interval '5 minutes',
         'Para su atención (precarga de rendimiento).', 'ATENCION', false
    FROM perf_exp;

  -- Segunda: la cadena deriva a Dirección; la devolución vuelve a Mesa de Partes.
  INSERT INTO derivacion.derivacion
    (id, operacion_id, expediente_id, expediente_codigo, area_origen_id, area_destino_id,
     responsable_id, responsable_rol, responsable_area_id, creada_en, indicaciones, finalidad,
     es_devolucion, devuelve_id, deriva_desde_id)
  SELECT d2, op2, expediente_id, 'PERF-2000-' || lpad(n::text, 6, '0'), area_atencion,
         CASE tipo WHEN 'CADENA' THEN area_direccion ELSE area_mp END,
         usr_area, 'USUARIO_AREA', area_atencion, en + interval '1 hour',
         CASE tipo WHEN 'CADENA' THEN 'Para su atención (precarga de rendimiento).'
              ELSE 'No corresponde a esta área (precarga de rendimiento).' END,
         'ATENCION', tipo = 'DEVOLUCION',
         CASE tipo WHEN 'DEVOLUCION' THEN d1 END,
         CASE tipo WHEN 'CADENA' THEN d1 END
    FROM perf_exp WHERE tipo <> 'SUELTO';

  -- Estados, por las transiciones que permite el disparador.
  -- Cadenas: la primera se recibe y se cierra como DERIVADA por la segunda.
  UPDATE derivacion.derivacion d
     SET estado = 'RECIBIDA', recibida_en = d.creada_en + interval '10 minutes',
         recibida_por = usr_area
    FROM perf_exp e WHERE d.id = e.d1 AND e.tipo = 'CADENA';
  UPDATE derivacion.derivacion d
     SET estado = 'DERIVADA', cerrada_en = e.en + interval '1 hour', cerrada_por = usr_area,
         cerrada_por_derivacion_id = e.d2
    FROM perf_exp e WHERE d.id = e.d1 AND e.tipo = 'CADENA';
  -- Devoluciones: la primera se devuelve sin confirmar, cerrada por la inversa.
  UPDATE derivacion.derivacion d
     SET estado = 'DEVUELTA', cerrada_en = e.en + interval '1 hour', cerrada_por = usr_area,
         cerrada_por_derivacion_id = e.d2
    FROM perf_exp e WHERE d.id = e.d1 AND e.tipo = 'DEVOLUCION';
  -- La mitad de las segundas (las pares) ya fue recibida: en Dirección o en Mesa de Partes.
  UPDATE derivacion.derivacion d
     SET estado = 'RECIBIDA', recibida_en = d.creada_en + interval '10 minutes',
         recibida_por = CASE e.tipo WHEN 'CADENA' THEN usr_dir ELSE usr_op END
    FROM perf_exp e WHERE d.id = e.d2 AND e.tipo <> 'SUELTO' AND e.n % 2 = 0;
  -- Sueltos: 400 de 1 000 recibidas (n % 5 en 0 y 1); 600 pendientes.
  UPDATE derivacion.derivacion d
     SET estado = 'RECIBIDA', recibida_en = d.creada_en + interval '10 minutes',
         recibida_por = usr_area
    FROM perf_exp e WHERE d.id = e.d1 AND e.tipo = 'SUELTO' AND e.n % 5 < 2;

  RAISE NOTICE 'Precarga hecha: % expedientes y % derivaciones.',
    (SELECT count(*) FROM recepcion.expediente WHERE codigo LIKE 'PERF-%'),
    (SELECT count(*) FROM derivacion.derivacion WHERE expediente_codigo LIKE 'PERF-%');
END
$perf$;

-- Estadísticas al día: el planificador elige los índices como lo haría con datos reales.
ANALYZE recepcion.expediente;
ANALYZE recepcion.administrado;
ANALYZE derivacion.derivacion;
