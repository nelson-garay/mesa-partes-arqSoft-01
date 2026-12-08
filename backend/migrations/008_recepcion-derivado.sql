-- T016 · Marca de derivado del expediente (003; data-model.md › expediente.derivado_en y
-- expediente.derivado_por, research D1). Se fija una sola vez; los datos existentes quedan por
-- derivar.

-- Up Migration

ALTER TABLE recepcion.expediente
  ADD COLUMN derivado_en  timestamptz NULL,
  ADD COLUMN derivado_por uuid        NULL,
  ADD CONSTRAINT expediente_derivado_completo
    CHECK ((derivado_en IS NULL) = (derivado_por IS NULL));

-- Lista "por derivar" de Mesa de Partes (FR-012).
CREATE INDEX expediente_por_derivar ON recepcion.expediente (recibido_en)
  WHERE derivado_en IS NULL;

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

GRANT UPDATE (derivado_en, derivado_por) ON recepcion.expediente TO app_mesa_partes;

-- Down Migration

-- El disparador vuelve a ser el de la 006.
CREATE OR REPLACE FUNCTION recepcion.proteger_expediente() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'No se permite % sobre recepcion.expediente (FR-012, Principio II)', TG_OP;
  END IF;
  IF (to_jsonb(NEW) - 'revisado_en' - 'revisado_por')
     IS DISTINCT FROM (to_jsonb(OLD) - 'revisado_en' - 'revisado_por') THEN
    RAISE EXCEPTION 'Un expediente es inmutable: solo se registra su revisión (FR-013, FR-014)';
  END IF;
  IF OLD.revisado_en IS NOT NULL
     AND (NEW.revisado_en IS DISTINCT FROM OLD.revisado_en
          OR NEW.revisado_por IS DISTINCT FROM OLD.revisado_por) THEN
    RAISE EXCEPTION 'La revisión del expediente % ya está registrada', OLD.codigo;
  END IF;
  RETURN NEW;
END;
$$;

DROP INDEX recepcion.expediente_por_derivar;
ALTER TABLE recepcion.expediente
  DROP CONSTRAINT expediente_derivado_completo,
  DROP COLUMN derivado_en,
  DROP COLUMN derivado_por;
