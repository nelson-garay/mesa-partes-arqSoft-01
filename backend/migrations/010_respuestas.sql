-- T010 · Esquema del módulo Respuestas (005; data-model.md §1, research D4, D7, D11 y D12).
-- Nada se borra ni se modifica: una respuesta se corrige con otra respuesta (FR-004). Sin claves
-- foráneas hacia otros esquemas (referencias lógicas, como en 003).

-- Up Migration

CREATE SCHEMA respuestas;
GRANT USAGE ON SCHEMA respuestas TO app_mesa_partes;

-- Rechaza cualquier cambio: para las tablas que solo se anexan.
CREATE FUNCTION respuestas.impedir_modificacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'No se permite % sobre respuestas.% (Principio II)', TG_OP, TG_TABLE_NAME;
END;
$$;

-- data-model.md › respuesta.*
CREATE TABLE respuestas.respuesta (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  expediente_id      uuid        NOT NULL,
  -- Copia no personal, para listar.
  expediente_codigo  text        NOT NULL,
  area_id            uuid        NOT NULL,
  -- Copia del nombre al registrar: la consulta lo sigue mostrando si el área se desactiva.
  area_nombre        text        NOT NULL,
  -- Nunca se muestra al administrado.
  responsable_id     uuid        NOT NULL,
  responsable_rol    text        NOT NULL,
  texto              text        NOT NULL,
  corrige_id         uuid        NULL REFERENCES respuestas.respuesta (id),
  -- Referencia lógica al envío del aviso en notificaciones; nulo si no hay correo.
  envio_id           uuid        NULL,
  clave_idempotencia uuid        NOT NULL,
  registrada_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT respuesta_texto_valido CHECK (char_length(btrim(texto)) BETWEEN 1 AND 5000),
  CONSTRAINT respuesta_no_se_corrige_sola CHECK (corrige_id IS NULL OR corrige_id <> id),
  CONSTRAINT respuesta_idempotencia UNIQUE (responsable_id, clave_idempotencia)
);

-- Una corrección es del mismo expediente que la respuesta que corrige (FR-004).
CREATE FUNCTION respuestas.validar_correccion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.corrige_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM respuestas.respuesta r
       WHERE r.id = NEW.corrige_id AND r.expediente_id = NEW.expediente_id) THEN
    RAISE EXCEPTION 'Una respuesta solo corrige otra del mismo expediente (FR-004)';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER respuesta_correccion_coherente
  BEFORE INSERT ON respuestas.respuesta
  FOR EACH ROW EXECUTE FUNCTION respuestas.validar_correccion();
CREATE TRIGGER respuesta_inalterable
  BEFORE UPDATE OR DELETE ON respuestas.respuesta
  FOR EACH ROW EXECUTE FUNCTION respuestas.impedir_modificacion();
CREATE TRIGGER respuesta_no_se_vacia
  BEFORE TRUNCATE ON respuestas.respuesta
  FOR EACH STATEMENT EXECUTE FUNCTION respuestas.impedir_modificacion();

CREATE INDEX respuesta_por_expediente ON respuestas.respuesta (expediente_id, registrada_en);

-- data-model.md › documento_respuesta.*
CREATE TABLE respuestas.documento_respuesta (
  id              uuid        PRIMARY KEY DEFAULT uuidv7(),
  respuesta_id    uuid        NOT NULL REFERENCES respuestas.respuesta (id),
  -- Duplicado a propósito: la descarga pública comprueba id y expediente_id en una condición.
  expediente_id   uuid        NOT NULL,
  nombre_original text        NOT NULL,
  tipo_mime       text        NOT NULL,
  tamano_bytes    bigint      NOT NULL,
  sha256          bytea       NOT NULL,
  -- Relativa al volumen de ADR-012: documentos/AAAA/MM/<id>.
  ruta            text        NOT NULL,
  incorporado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documento_respuesta_ruta_unica UNIQUE (ruta),
  CONSTRAINT documento_respuesta_nombre_valido
    CHECK (char_length(nombre_original) BETWEEN 1 AND 255),
  CONSTRAINT documento_respuesta_tipo_valido
    CHECK (tipo_mime IN ('application/pdf', 'application/zip')),
  CONSTRAINT documento_respuesta_tamano_valido CHECK (tamano_bytes > 0),
  CONSTRAINT documento_respuesta_huella_valida CHECK (octet_length(sha256) = 32),
  CONSTRAINT documento_respuesta_ruta_valida
    CHECK (ruta ~ '^documentos/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}$' AND right(ruta, 36) = id::text)
);

CREATE TRIGGER documento_respuesta_inalterable
  BEFORE UPDATE OR DELETE ON respuestas.documento_respuesta
  FOR EACH ROW EXECUTE FUNCTION respuestas.impedir_modificacion();
CREATE TRIGGER documento_respuesta_no_se_vacia
  BEFORE TRUNCATE ON respuestas.documento_respuesta
  FOR EACH STATEMENT EXECUTE FUNCTION respuestas.impedir_modificacion();

CREATE INDEX documento_respuesta_por_respuesta ON respuestas.documento_respuesta (respuesta_id);
CREATE INDEX documento_respuesta_por_expediente
  ON respuestas.documento_respuesta (expediente_id, id);

-- Permisos: sin UPDATE ni DELETE (Principio II).
REVOKE ALL ON ALL TABLES IN SCHEMA respuestas FROM PUBLIC;
GRANT SELECT, INSERT ON respuestas.respuesta, respuestas.documento_respuesta TO app_mesa_partes;

-- data-model.md §1.3 · Notificaciones admite la plantilla del aviso de respuesta (FR-006).
ALTER TABLE notificaciones.envio DROP CONSTRAINT envio_plantilla_valida;
ALTER TABLE notificaciones.envio ADD CONSTRAINT envio_plantilla_valida
  CHECK (plantilla IN ('CODIGO_VERIFICACION', 'CARGO_RECEPCION', 'AVISO_RESPUESTA'));

-- Down Migration

ALTER TABLE notificaciones.envio DROP CONSTRAINT envio_plantilla_valida;
ALTER TABLE notificaciones.envio ADD CONSTRAINT envio_plantilla_valida
  CHECK (plantilla IN ('CODIGO_VERIFICACION', 'CARGO_RECEPCION'));

DROP SCHEMA respuestas CASCADE;
