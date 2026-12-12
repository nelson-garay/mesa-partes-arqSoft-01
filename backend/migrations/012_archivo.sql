-- T085 · Archivo del expediente (005; data-model.md §3, research D5, ADR-016).
-- Un acto inmutable (`derivacion.archivo_expediente`) y dos marcas de UNA sola escritura:
-- `derivacion.derivacion.archivada_en` (en todas las derivaciones del expediente) y
-- `recepcion.expediente.archivado_en/archivado_por`. Es la única escritura permitida sobre una
-- derivación ya registrada además de su estado: ni el estado ni los datos de negocio cambian.

-- Up Migration

-- 3.1 El acto (solo inserción).
CREATE TABLE derivacion.archivo_expediente (
  id                uuid        PRIMARY KEY DEFAULT uuidv7(),
  expediente_id     uuid        NOT NULL,
  -- Copia no personal, para buscar y mostrar.
  expediente_codigo text        NOT NULL,
  titulo            text        NOT NULL,
  area_id           uuid        NOT NULL,
  archivado_por     uuid        NOT NULL,
  archivador_rol    text        NOT NULL,
  motivo            text        NOT NULL,
  archivado_en      timestamptz NOT NULL DEFAULT now(),
  -- Un expediente se archiva una sola vez: no hay reapertura.
  CONSTRAINT archivo_expediente_unico UNIQUE (expediente_id),
  CONSTRAINT archivo_titulo_valido CHECK (titulo IN ('AREA', 'MESA_DE_PARTES')),
  CONSTRAINT archivo_motivo_valido CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 2000)
);

CREATE TRIGGER archivo_expediente_inalterable
  BEFORE UPDATE OR DELETE ON derivacion.archivo_expediente
  FOR EACH ROW EXECUTE FUNCTION derivacion.impedir_modificacion();
CREATE TRIGGER archivo_expediente_no_se_vacia
  BEFORE TRUNCATE ON derivacion.archivo_expediente
  FOR EACH STATEMENT EXECUTE FUNCTION derivacion.impedir_modificacion();

CREATE INDEX archivo_por_fecha ON derivacion.archivo_expediente (archivado_en DESC);
CREATE INDEX archivo_por_area ON derivacion.archivo_expediente (area_id, archivado_en DESC);

-- 3.2 Marca en las derivaciones.
ALTER TABLE derivacion.derivacion ADD COLUMN archivada_en timestamptz NULL;

CREATE OR REPLACE FUNCTION derivacion.proteger_derivacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  de_estado CONSTANT text[] := ARRAY['estado', 'recibida_en', 'recibida_por', 'cerrada_en',
    'cerrada_por', 'cerrada_por_derivacion_id', 'archivada_en'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'PENDIENTE_RECEPCION' THEN
      RAISE EXCEPTION 'Una derivación nace PENDIENTE_RECEPCION, no %', NEW.estado;
    END IF;
    IF NEW.archivada_en IS NOT NULL THEN
      RAISE EXCEPTION 'Una derivación nace sin la marca de archivo';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'No se permite DELETE sobre derivacion.derivacion (Principio II)';
  END IF;
  IF (to_jsonb(NEW) - de_estado) IS DISTINCT FROM (to_jsonb(OLD) - de_estado) THEN
    RAISE EXCEPTION 'Los datos de una derivación son inmutables (FR-006)';
  END IF;
  -- La marca de archivo pasa de nula a un valor, una sola vez, y no cambia nada más (FR-023).
  IF OLD.archivada_en IS NOT NULL THEN
    RAISE EXCEPTION 'La derivación está archivada: es de solo lectura (RN-04)';
  END IF;
  IF NEW.archivada_en IS NOT NULL THEN
    IF (to_jsonb(NEW) - 'archivada_en') IS DISTINCT FROM (to_jsonb(OLD) - 'archivada_en') THEN
      RAISE EXCEPTION 'Archivar no cambia el estado ni los datos de la derivación (FR-023)';
    END IF;
    RETURN NEW;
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

-- Índices con el predicado de archivo (reemplazan a los de 009).
DROP INDEX derivacion.derivacion_bandeja_vigente;
DROP INDEX derivacion.derivacion_enviados;
CREATE INDEX derivacion_bandeja_vigente ON derivacion.derivacion (area_destino_id, creada_en)
  WHERE estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA') AND archivada_en IS NULL;
CREATE INDEX derivacion_enviados ON derivacion.derivacion (area_origen_id, creada_en DESC)
  WHERE archivada_en IS NULL;
-- Vista de archivados: por área de destino y de origen.
CREATE INDEX derivacion_archivadas_destino ON derivacion.derivacion (area_destino_id, archivada_en DESC)
  WHERE archivada_en IS NOT NULL;
CREATE INDEX derivacion_archivadas_origen ON derivacion.derivacion (area_origen_id, archivada_en DESC)
  WHERE archivada_en IS NOT NULL;
-- `derivacion_vigente_por_area`, `derivacion_bandeja` y `derivacion_por_expediente` se conservan:
-- el acceso de lectura de un archivado sigue (FR-025).

GRANT SELECT, INSERT ON derivacion.archivo_expediente TO app_mesa_partes;
GRANT UPDATE (archivada_en) ON derivacion.derivacion TO app_mesa_partes;

-- 3.3 Marca en el expediente (mismo patrón que `derivado_en`, 008).
ALTER TABLE recepcion.expediente
  ADD COLUMN archivado_en  timestamptz NULL,
  ADD COLUMN archivado_por uuid        NULL,
  ADD CONSTRAINT expediente_archivado_completo
    CHECK ((archivado_en IS NULL) = (archivado_por IS NULL));

CREATE OR REPLACE FUNCTION recepcion.proteger_expediente() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  editables CONSTANT text[] := ARRAY['revisado_en', 'revisado_por', 'derivado_en', 'derivado_por',
    'archivado_en', 'archivado_por'];
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'No se permite % sobre recepcion.expediente (FR-012, Principio II)', TG_OP;
  END IF;
  IF (to_jsonb(NEW) - editables) IS DISTINCT FROM (to_jsonb(OLD) - editables) THEN
    RAISE EXCEPTION 'Un expediente es inmutable: solo se registran su revisión, su derivación y su archivo (FR-013, FR-014, FR-024)';
  END IF;
  IF OLD.revisado_en IS NOT NULL
     AND (NEW.revisado_en IS DISTINCT FROM OLD.revisado_en
          OR NEW.revisado_por IS DISTINCT FROM OLD.revisado_por) THEN
    RAISE EXCEPTION 'La revisión del expediente % ya está registrada', OLD.codigo;
  END IF;
  IF OLD.derivado_en IS NOT NULL
     AND (NEW.derivado_en IS DISTINCT FROM OLD.derivado_en
          OR NEW.derivado_por IS DISTINCT FROM OLD.derivado_por) THEN
    RAISE EXCEPTION 'La derivación del expediente % ya está registrada', OLD.codigo;
  END IF;
  IF OLD.archivado_en IS NOT NULL
     AND (NEW.archivado_en IS DISTINCT FROM OLD.archivado_en
          OR NEW.archivado_por IS DISTINCT FROM OLD.archivado_por) THEN
    RAISE EXCEPTION 'El archivo del expediente % ya está registrado', OLD.codigo;
  END IF;
  RETURN NEW;
END;
$$;

GRANT UPDATE (archivado_en, archivado_por) ON recepcion.expediente TO app_mesa_partes;

-- `expediente_por_derivar` (008) se conserva tal cual: el filtro `archivado_en IS NULL` de la lista
-- «por derivar» se aplica sobre ese índice parcial (solo se archivan, antes de derivar, los oficios
-- informativos que Mesa de Partes decide archivar: son pocos).

-- Down Migration

REVOKE UPDATE (archivado_en, archivado_por) ON recepcion.expediente FROM app_mesa_partes;

CREATE OR REPLACE FUNCTION recepcion.proteger_expediente() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  editables CONSTANT text[] := ARRAY['revisado_en', 'revisado_por', 'derivado_en', 'derivado_por'];
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'No se permite % sobre recepcion.expediente (FR-012, Principio II)', TG_OP;
  END IF;
  IF (to_jsonb(NEW) - editables) IS DISTINCT FROM (to_jsonb(OLD) - editables) THEN
    RAISE EXCEPTION 'Un expediente es inmutable: solo se registran su revisión y su derivación (FR-013, FR-014)';
  END IF;
  IF OLD.revisado_en IS NOT NULL
     AND (NEW.revisado_en IS DISTINCT FROM OLD.revisado_en
          OR NEW.revisado_por IS DISTINCT FROM OLD.revisado_por) THEN
    RAISE EXCEPTION 'La revisión del expediente % ya está registrada', OLD.codigo;
  END IF;
  IF OLD.derivado_en IS NOT NULL
     AND (NEW.derivado_en IS DISTINCT FROM OLD.derivado_en
          OR NEW.derivado_por IS DISTINCT FROM OLD.derivado_por) THEN
    RAISE EXCEPTION 'La derivación del expediente % ya está registrada', OLD.codigo;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE recepcion.expediente
  DROP CONSTRAINT expediente_archivado_completo,
  DROP COLUMN archivado_en,
  DROP COLUMN archivado_por;

REVOKE UPDATE (archivada_en) ON derivacion.derivacion FROM app_mesa_partes;

DROP INDEX derivacion.derivacion_archivadas_origen;
DROP INDEX derivacion.derivacion_archivadas_destino;
DROP INDEX derivacion.derivacion_enviados;
DROP INDEX derivacion.derivacion_bandeja_vigente;

CREATE OR REPLACE FUNCTION derivacion.proteger_derivacion() RETURNS trigger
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
  IF NEW.estado <> 'RECIBIDA'
     AND (NEW.recibida_en IS DISTINCT FROM OLD.recibida_en
          OR NEW.recibida_por IS DISTINCT FROM OLD.recibida_por) THEN
    RAISE EXCEPTION 'La recepción de una derivación solo se registra al confirmarla';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE derivacion.derivacion DROP COLUMN archivada_en;

CREATE INDEX derivacion_bandeja_vigente ON derivacion.derivacion (area_destino_id, creada_en)
  WHERE estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA');
CREATE INDEX derivacion_enviados ON derivacion.derivacion (area_origen_id, creada_en DESC);

DROP TABLE derivacion.archivo_expediente;
