-- T017 · Esquema del módulo Derivación (003; data-model.md, research D2, D3, D4, D7 y D9).
-- Nada se borra y los datos de una derivación no cambian (FR-006, FR-029): solo se registran su
-- recepción y su cierre. Sin claves foráneas hacia otros esquemas (research D1).

-- Up Migration

CREATE SCHEMA derivacion;
GRANT USAGE ON SCHEMA derivacion TO app_mesa_partes;

-- Rechaza cualquier cambio: para las tablas que solo se anexan.
CREATE FUNCTION derivacion.impedir_modificacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'No se permite % sobre derivacion.% (Principio II)', TG_OP, TG_TABLE_NAME;
END;
$$;

-- data-model.md › operacion.*
CREATE TABLE derivacion.operacion (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  tipo               text        NOT NULL,
  usuario_id         uuid        NOT NULL,
  clave_idempotencia uuid        NOT NULL,
  creada_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT operacion_tipo_valido CHECK (tipo IN ('DERIVACION', 'DEVOLUCION')),
  CONSTRAINT operacion_idempotencia UNIQUE (usuario_id, clave_idempotencia)
);

CREATE TRIGGER operacion_inalterable
  BEFORE UPDATE OR DELETE ON derivacion.operacion
  FOR EACH ROW EXECUTE FUNCTION derivacion.impedir_modificacion();
CREATE TRIGGER operacion_no_se_vacia
  BEFORE TRUNCATE ON derivacion.operacion
  FOR EACH STATEMENT EXECUTE FUNCTION derivacion.impedir_modificacion();

-- data-model.md › derivacion.*
CREATE TABLE derivacion.derivacion (
  id                        uuid        PRIMARY KEY DEFAULT uuidv7(),
  operacion_id              uuid        NOT NULL REFERENCES derivacion.operacion (id),
  expediente_id             uuid        NOT NULL,
  -- Copia no personal, para buscar y mostrar.
  expediente_codigo         text        NOT NULL,
  area_origen_id            uuid        NOT NULL,
  area_destino_id           uuid        NOT NULL,
  area_sugerida_id          uuid        NULL,
  responsable_id            uuid        NOT NULL,
  responsable_rol           text        NOT NULL,
  responsable_area_id       uuid        NOT NULL,
  creada_en                 timestamptz NOT NULL DEFAULT now(),
  -- En una devolución guarda el motivo (FR-020).
  indicaciones              text        NOT NULL,
  finalidad                 text        NOT NULL,
  es_devolucion             boolean     NOT NULL DEFAULT false,
  devuelve_id               uuid        NULL REFERENCES derivacion.derivacion (id),
  deriva_desde_id           uuid        NULL REFERENCES derivacion.derivacion (id),
  estado                    text        NOT NULL DEFAULT 'PENDIENTE_RECEPCION',
  recibida_en               timestamptz NULL,
  recibida_por              uuid        NULL,
  cerrada_en                timestamptz NULL,
  cerrada_por               uuid        NULL,
  cerrada_por_derivacion_id uuid        NULL REFERENCES derivacion.derivacion (id),
  CONSTRAINT derivacion_destino_distinto CHECK (area_destino_id <> area_origen_id),
  CONSTRAINT derivacion_responsable_del_origen CHECK (responsable_area_id = area_origen_id),
  CONSTRAINT derivacion_indicaciones_validas
    CHECK (char_length(btrim(indicaciones)) BETWEEN 1 AND 2000),
  CONSTRAINT derivacion_finalidad_valida CHECK (finalidad IN ('ATENCION', 'CONOCIMIENTO')),
  CONSTRAINT derivacion_devolucion_coherente CHECK (es_devolucion = (devuelve_id IS NOT NULL)),
  CONSTRAINT derivacion_devuelta_una_vez UNIQUE (devuelve_id),
  CONSTRAINT derivacion_destino_por_operacion UNIQUE (operacion_id, area_destino_id),
  CONSTRAINT derivacion_estado_valido
    CHECK (estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA', 'DEVUELTA', 'DERIVADA')),
  CONSTRAINT derivacion_recepcion_completa CHECK ((recibida_en IS NULL) = (recibida_por IS NULL)),
  CONSTRAINT derivacion_cierre_completo CHECK ((cerrada_en IS NULL) = (cerrada_por IS NULL)),
  CONSTRAINT derivacion_estado_coherente CHECK (
    CASE estado
      WHEN 'PENDIENTE_RECEPCION' THEN
        recibida_en IS NULL AND cerrada_en IS NULL AND cerrada_por_derivacion_id IS NULL
      WHEN 'RECIBIDA' THEN
        recibida_en IS NOT NULL AND cerrada_en IS NULL AND cerrada_por_derivacion_id IS NULL
      WHEN 'DEVUELTA' THEN
        cerrada_en IS NOT NULL AND cerrada_por_derivacion_id IS NOT NULL
      WHEN 'DERIVADA' THEN
        recibida_en IS NOT NULL AND cerrada_en IS NOT NULL
        AND cerrada_por_derivacion_id IS NOT NULL
    END
  )
);

-- Inmutabilidad y transiciones válidas, incluso para el dueño (research D4).
CREATE FUNCTION derivacion.proteger_derivacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  de_estado CONSTANT text[] := ARRAY['estado', 'recibida_en', 'recibida_por', 'cerrada_en',
    'cerrada_por', 'cerrada_por_derivacion_id'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'PENDIENTE_RECEPCION' THEN
      RAISE EXCEPTION 'Una derivación nace PENDIENTE_RECEPCION, no %', NEW.estado;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'No se permite DELETE sobre derivacion.derivacion (Principio II)';
  END IF;
  IF (to_jsonb(NEW) - de_estado) IS DISTINCT FROM (to_jsonb(OLD) - de_estado) THEN
    RAISE EXCEPTION 'Los datos de una derivación son inmutables (FR-006)';
  END IF;
  IF (OLD.estado, NEW.estado) NOT IN (
       ('PENDIENTE_RECEPCION', 'RECIBIDA'),
       ('PENDIENTE_RECEPCION', 'DEVUELTA'),
       ('RECIBIDA', 'DEVUELTA'),
       ('RECIBIDA', 'DERIVADA')) THEN
    RAISE EXCEPTION 'Transición de derivación no válida: % a %', OLD.estado, NEW.estado;
  END IF;
  -- La recepción solo se registra al confirmarla, y una sola vez.
  IF NEW.estado <> 'RECIBIDA'
     AND (NEW.recibida_en IS DISTINCT FROM OLD.recibida_en
          OR NEW.recibida_por IS DISTINCT FROM OLD.recibida_por) THEN
    RAISE EXCEPTION 'La recepción de una derivación solo se registra al confirmarla';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER derivacion_protegida
  BEFORE INSERT OR UPDATE OR DELETE ON derivacion.derivacion
  FOR EACH ROW EXECUTE FUNCTION derivacion.proteger_derivacion();
CREATE TRIGGER derivacion_no_se_vacia
  BEFORE TRUNCATE ON derivacion.derivacion
  FOR EACH STATEMENT EXECUTE FUNCTION derivacion.impedir_modificacion();

-- Índices (research D7).
CREATE INDEX derivacion_bandeja_vigente ON derivacion.derivacion (area_destino_id, creada_en)
  WHERE estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA');
CREATE INDEX derivacion_bandeja
  ON derivacion.derivacion (area_destino_id, estado, finalidad, creada_en);
CREATE INDEX derivacion_enviados ON derivacion.derivacion (area_origen_id, creada_en DESC);
CREATE INDEX derivacion_por_expediente ON derivacion.derivacion (expediente_id, creada_en);
CREATE INDEX derivacion_vigente_por_area ON derivacion.derivacion (expediente_id, area_destino_id)
  WHERE estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA');
CREATE INDEX derivacion_por_codigo ON derivacion.derivacion (expediente_codigo);

-- data-model.md › documento_derivacion.*
CREATE TABLE derivacion.documento_derivacion (
  id              uuid        PRIMARY KEY DEFAULT uuidv7(),
  operacion_id    uuid        NOT NULL REFERENCES derivacion.operacion (id),
  nombre_original text        NOT NULL,
  tipo_mime       text        NOT NULL,
  tamano_bytes    bigint      NOT NULL,
  sha256          bytea       NOT NULL,
  -- Relativa al volumen de ADR-012: documentos/AAAA/MM/<uuid>.
  ruta            text        NOT NULL,
  incorporado_en  timestamptz NOT NULL DEFAULT now(),
  incorporado_por uuid        NOT NULL,
  CONSTRAINT documento_derivacion_uno_por_operacion UNIQUE (operacion_id),
  CONSTRAINT documento_derivacion_ruta_unica UNIQUE (ruta),
  CONSTRAINT documento_derivacion_tipo_valido
    CHECK (tipo_mime IN ('application/pdf', 'application/zip')),
  CONSTRAINT documento_derivacion_tamano_valido CHECK (tamano_bytes > 0),
  CONSTRAINT documento_derivacion_huella_valida CHECK (octet_length(sha256) = 32)
);

CREATE TRIGGER documento_derivacion_inalterable
  BEFORE UPDATE OR DELETE ON derivacion.documento_derivacion
  FOR EACH ROW EXECUTE FUNCTION derivacion.impedir_modificacion();
CREATE TRIGGER documento_derivacion_no_se_vacia
  BEFORE TRUNCATE ON derivacion.documento_derivacion
  FOR EACH STATEMENT EXECUTE FUNCTION derivacion.impedir_modificacion();

-- Permisos (data-model.md): sin DELETE; solo las columnas de estado cambian.
REVOKE ALL ON ALL TABLES IN SCHEMA derivacion FROM PUBLIC;
GRANT SELECT, INSERT
  ON derivacion.operacion, derivacion.derivacion, derivacion.documento_derivacion
  TO app_mesa_partes;
GRANT UPDATE (estado, recibida_en, recibida_por, cerrada_en, cerrada_por,
  cerrada_por_derivacion_id) ON derivacion.derivacion TO app_mesa_partes;

-- Down Migration

DROP SCHEMA derivacion CASCADE;
