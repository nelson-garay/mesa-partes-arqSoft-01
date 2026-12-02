-- T030 · Historial inalterable (data-model.md, FR-026 a FR-031, research D3).

-- Up Migration

-- data-model.md › evento.* (solo anexar). El id y la fecha_hora los asigna el repositorio
-- bajo el bloqueo consultivo (uuidv7() y clock_timestamp() de este servidor), porque forman
-- parte de la huella.
CREATE TABLE historial.evento (
  secuencia            bigint      PRIMARY KEY,
  id                   uuid        NOT NULL,
  fecha_hora           timestamptz NOT NULL,
  actor_tipo           text        NOT NULL,
  -- Sin FK: el Historial no conoce las tablas de Administración (C4 nivel 3, regla 3).
  actor_id             uuid        NULL,
  actor_nombre_usuario text        NULL,
  actor_rol            text        NULL,
  actor_area_id        uuid        NULL,
  actor_area_nombre    text        NULL,
  accion               text        NOT NULL,
  entidad_tipo         text        NOT NULL,
  entidad_id           text        NULL,
  entidad_etiqueta     text        NULL,
  detalle              jsonb       NOT NULL DEFAULT '{}',
  evento_corregido_id  uuid        NULL,
  hash_anterior        bytea       NOT NULL,
  hash                 bytea       NOT NULL,
  CONSTRAINT evento_secuencia_positiva CHECK (secuencia >= 1),
  CONSTRAINT evento_id_unico UNIQUE (id),
  CONSTRAINT evento_actor_tipo_valido CHECK (actor_tipo IN ('USUARIO', 'SISTEMA', 'ANONIMO')),
  CONSTRAINT evento_detalle_objeto CHECK (jsonb_typeof(detalle) = 'object'),
  CONSTRAINT evento_hash_anterior_sha256 CHECK (octet_length(hash_anterior) = 32),
  CONSTRAINT evento_hash_sha256 CHECK (octet_length(hash) = 32)
);
CREATE INDEX evento_por_entidad ON historial.evento (entidad_tipo, entidad_id);

-- Inalterable (FR-028): un disparador rechaza UPDATE, DELETE y TRUNCATE, incluso al dueño.
CREATE FUNCTION historial.impedir_modificacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial es inalterable: no se permite % sobre historial.evento', TG_OP
    USING HINT = 'Las correcciones se registran como eventos nuevos (evento_corregido_id).';
END;
$$;

CREATE TRIGGER evento_inalterable
  BEFORE UPDATE OR DELETE ON historial.evento
  FOR EACH ROW EXECUTE FUNCTION historial.impedir_modificacion();

CREATE TRIGGER evento_no_se_vacia
  BEFORE TRUNCATE ON historial.evento
  FOR EACH STATEMENT EXECUTE FUNCTION historial.impedir_modificacion();

-- data-model.md › verificacion_integridad.*
CREATE TABLE historial.verificacion_integridad (
  id                         uuid        PRIMARY KEY DEFAULT uuidv7(),
  origen                     text        NOT NULL,
  solicitada_por             uuid        NULL,
  estado                     text        NOT NULL DEFAULT 'PENDIENTE',
  iniciada_en                timestamptz NULL,
  finalizada_en              timestamptz NULL,
  eventos_verificados        bigint      NOT NULL DEFAULT 0,
  ultima_secuencia           bigint      NULL,
  primera_secuencia_afectada bigint      NULL,
  detalle                    jsonb       NOT NULL DEFAULT '{}',
  CONSTRAINT verificacion_origen_valido CHECK (origen IN ('PROGRAMADA', 'MANUAL')),
  CONSTRAINT verificacion_manual_con_solicitante CHECK (origen <> 'MANUAL' OR solicitada_por IS NOT NULL),
  CONSTRAINT verificacion_estado_valido CHECK (
    estado IN ('PENDIENTE', 'EN_CURSO', 'CORRECTA', 'ALTERADA', 'ERROR')
  ),
  CONSTRAINT verificacion_eventos_no_negativos CHECK (eventos_verificados >= 0),
  CONSTRAINT verificacion_detalle_objeto CHECK (jsonb_typeof(detalle) = 'object')
);
-- Una sola verificación pendiente o en curso a la vez (409 a pedido, research D3).
CREATE UNIQUE INDEX verificacion_una_en_curso ON historial.verificacion_integridad ((true))
  WHERE estado IN ('PENDIENTE', 'EN_CURSO');

-- data-model.md › alerta_integridad.*
CREATE TABLE historial.alerta_integridad (
  id              uuid        PRIMARY KEY DEFAULT uuidv7(),
  verificacion_id uuid        NOT NULL REFERENCES historial.verificacion_integridad (id),
  creada_en       timestamptz NOT NULL DEFAULT now(),
  revisada_por    uuid        NULL,
  revisada_en     timestamptz NULL,
  CONSTRAINT alerta_revision_completa CHECK ((revisada_por IS NULL) = (revisada_en IS NULL))
);
CREATE INDEX alerta_sin_revisar ON historial.alerta_integridad (creada_en) WHERE revisada_en IS NULL;

-- Permisos: el historial solo se lee y se anexa (FR-028); verificaciones y alertas cambian
-- de estado. Nunca DELETE ni TRUNCATE.
REVOKE ALL ON historial.evento, historial.verificacion_integridad, historial.alerta_integridad FROM PUBLIC;
GRANT SELECT, INSERT ON historial.evento TO app_mesa_partes;
GRANT SELECT, INSERT, UPDATE ON historial.verificacion_integridad, historial.alerta_integridad TO app_mesa_partes;

-- Down Migration

DROP TABLE historial.alerta_integridad;
DROP TABLE historial.verificacion_integridad;
DROP TABLE historial.evento;
DROP FUNCTION historial.impedir_modificacion();
