-- T014 · Esquema del módulo Recepción (data-model.md, research D2, D4, D5, D6, D8, D10).
-- Nada de negocio se modifica ni se borra (Principio II, FR-031): expediente, administrado y
-- documento solo se leen y se insertan; la única excepción es la revisión del expediente
-- virtual. Las tablas efímeras (adjunto_temporal, verificacion_correo) sí se borran.

-- Up Migration

CREATE SCHEMA recepcion;
GRANT USAGE ON SCHEMA recepcion TO app_mesa_partes;

-- Rechaza cualquier cambio: para las tablas que solo se anexan.
CREATE FUNCTION recepcion.impedir_modificacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'No se permite % sobre recepcion.% (Principio II)', TG_OP, TG_TABLE_NAME;
END;
$$;

-- data-model.md › expediente.*
CREATE TABLE recepcion.expediente (
  id                        uuid        PRIMARY KEY DEFAULT uuidv7(),
  codigo                    text        NOT NULL,
  anio                      integer     NOT NULL,
  correlativo               integer     NOT NULL,
  canal                     text        NOT NULL,
  recibido_en               timestamptz NOT NULL,
  fecha_presentacion        date        NOT NULL,
  regla_fecha_presentacion  text        NOT NULL,
  -- Referencias lógicas a Administración (sin FK entre esquemas, C4 nivel 3, regla 3).
  tipo_tramite_id           uuid        NULL,
  condicion_tipo_tramite_id uuid        NULL,
  condiciones               jsonb       NULL,
  clase_documento           text        NULL,
  asunto                    text        NULL,
  sin_voucher               boolean     NOT NULL DEFAULT false,
  clave_consulta_hash       text        NOT NULL,
  clave_idempotencia        uuid        NOT NULL,
  registrado_por            uuid        NULL,
  revisado_en               timestamptz NULL,
  revisado_por              uuid        NULL,
  creado_en                 timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expediente_codigo_unico UNIQUE (codigo),
  CONSTRAINT expediente_correlativo_unico UNIQUE (anio, correlativo),
  CONSTRAINT expediente_idempotencia_unica UNIQUE (clave_idempotencia),
  CONSTRAINT expediente_codigo_no_vacio CHECK (btrim(codigo) <> ''),
  CONSTRAINT expediente_anio_valido CHECK (anio BETWEEN 2000 AND 9999),
  CONSTRAINT expediente_correlativo_positivo CHECK (correlativo >= 1),
  CONSTRAINT expediente_canal_valido CHECK (canal IN ('VIRTUAL', 'PRESENCIAL')),
  CONSTRAINT expediente_regla_valida
    CHECK (regla_fecha_presentacion IN ('MISMA_FECHA', 'SIGUIENTE_DIA_HABIL')),
  CONSTRAINT expediente_clase_valida
    CHECK (clase_documento IN ('OFICIO', 'DOCUMENTO_EXTERNO', 'DENUNCIA', 'OTRO')),
  CONSTRAINT expediente_asunto_valido
    CHECK (asunto IS NULL OR (char_length(asunto) BETWEEN 3 AND 300 AND asunto = btrim(asunto))),
  CONSTRAINT expediente_condiciones_objeto
    CHECK (condiciones IS NULL OR jsonb_typeof(condiciones) = 'object'),
  CONSTRAINT expediente_clave_argon2id CHECK (clave_consulta_hash LIKE '$argon2id$%'),
  -- O es del catálogo (con su condición congelada) o está fuera de él (FR-011, FR-018).
  CONSTRAINT expediente_catalogo_o_fuera CHECK (
    (tipo_tramite_id IS NOT NULL AND condicion_tipo_tramite_id IS NOT NULL
      AND condiciones IS NOT NULL AND clase_documento IS NULL)
    OR (tipo_tramite_id IS NULL AND condicion_tipo_tramite_id IS NULL AND condiciones IS NULL
      AND clase_documento IS NOT NULL AND asunto IS NOT NULL)
  ),
  -- El operador que registró solo existe en el canal presencial.
  CONSTRAINT expediente_registrador_presencial
    CHECK ((canal = 'PRESENCIAL') = (registrado_por IS NOT NULL)),
  -- La revisión solo existe en el canal virtual, con fecha y revisor juntos (FR-026).
  CONSTRAINT expediente_revision_completa CHECK ((revisado_en IS NULL) = (revisado_por IS NULL)),
  CONSTRAINT expediente_revision_solo_virtual CHECK (canal = 'VIRTUAL' OR revisado_en IS NULL),
  -- Un ingreso virtual con costo siempre trae voucher (FR-005, FR-012).
  CONSTRAINT expediente_sin_voucher_presencial CHECK (NOT sin_voucher OR canal = 'PRESENCIAL')
);
-- Bandeja de ingresos virtuales (FR-025): canal, revisión y fecha de recepción.
CREATE INDEX expediente_bandeja ON recepcion.expediente (canal, revisado_en, recibido_en);
CREATE INDEX expediente_por_tipo ON recepcion.expediente (tipo_tramite_id, recibido_en);

-- Solo cambia la revisión, y una sola vez; nada se borra (incluso para el dueño).
CREATE FUNCTION recepcion.proteger_expediente() RETURNS trigger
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

CREATE TRIGGER expediente_protegido
  BEFORE UPDATE OR DELETE ON recepcion.expediente
  FOR EACH ROW EXECUTE FUNCTION recepcion.proteger_expediente();
CREATE TRIGGER expediente_no_se_vacia
  BEFORE TRUNCATE ON recepcion.expediente
  FOR EACH STATEMENT EXECUTE FUNCTION recepcion.impedir_modificacion();

-- data-model.md › administrado.*
CREATE TABLE recepcion.administrado (
  id                uuid        PRIMARY KEY DEFAULT uuidv7(),
  expediente_id     uuid        NOT NULL REFERENCES recepcion.expediente (id),
  tipo_documento    text        NOT NULL,
  numero_documento  text        NOT NULL,
  nombres           text        NOT NULL,
  apellidos         text        NOT NULL,
  correo            text        NULL,
  correo_verificado boolean     NOT NULL,
  telefono          text        NULL,
  razon_social      text        NULL,
  ruc               text        NULL,
  creado_en         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT administrado_uno_por_expediente UNIQUE (expediente_id),
  CONSTRAINT administrado_tipo_documento_valido
    CHECK (tipo_documento IN ('DNI', 'CE', 'PASAPORTE')),
  CONSTRAINT administrado_numero_documento_valido CHECK (
    (tipo_documento = 'DNI' AND numero_documento ~ '^[0-9]{8}$')
    OR (tipo_documento = 'CE' AND numero_documento ~ '^[A-Za-z0-9]{9,12}$')
    OR (tipo_documento = 'PASAPORTE' AND numero_documento ~ '^[A-Za-z0-9]{6,15}$')
  ),
  CONSTRAINT administrado_nombres_validos
    CHECK (char_length(nombres) BETWEEN 1 AND 100 AND nombres = btrim(nombres)),
  CONSTRAINT administrado_apellidos_validos
    CHECK (char_length(apellidos) BETWEEN 1 AND 100 AND apellidos = btrim(apellidos)),
  CONSTRAINT administrado_correo_valido
    CHECK (correo IS NULL OR (correo = lower(correo) AND correo ~ '^[^@[:space:]]+@[^@[:space:]]+$')),
  -- En el canal virtual el correo está verificado y es obligatorio (FR-004).
  CONSTRAINT administrado_correo_verificado CHECK (NOT correo_verificado OR correo IS NOT NULL),
  CONSTRAINT administrado_telefono_valido CHECK (telefono IS NULL OR telefono ~ '^\+?[0-9]{6,15}$'),
  -- Razón social y RUC juntos o ninguno (FR-019).
  CONSTRAINT administrado_entidad_completa CHECK ((razon_social IS NULL) = (ruc IS NULL)),
  CONSTRAINT administrado_ruc_valido CHECK (ruc IS NULL OR ruc ~ '^[0-9]{11}$'),
  CONSTRAINT administrado_razon_social_valida
    CHECK (razon_social IS NULL OR (btrim(razon_social) <> '' AND razon_social = btrim(razon_social)))
);

CREATE TRIGGER administrado_inalterable
  BEFORE UPDATE OR DELETE ON recepcion.administrado
  FOR EACH ROW EXECUTE FUNCTION recepcion.impedir_modificacion();
CREATE TRIGGER administrado_no_se_vacia
  BEFORE TRUNCATE ON recepcion.administrado
  FOR EACH STATEMENT EXECUTE FUNCTION recepcion.impedir_modificacion();

-- data-model.md › documento.*
CREATE TABLE recepcion.documento (
  id                   uuid        PRIMARY KEY DEFAULT uuidv7(),
  expediente_id        uuid        NOT NULL REFERENCES recepcion.expediente (id),
  clase                text        NOT NULL,
  nombre_original      text        NOT NULL,
  tipo_mime            text        NOT NULL,
  tamano_bytes         integer     NOT NULL,
  sha256               bytea       NOT NULL,
  ruta                 text        NOT NULL,
  incorporado_en       timestamptz NOT NULL DEFAULT now(),
  incorporado_por_tipo text        NOT NULL,
  incorporado_por_id   uuid        NULL,
  CONSTRAINT documento_huella_unica_por_expediente UNIQUE (expediente_id, sha256),
  CONSTRAINT documento_ruta_unica UNIQUE (ruta),
  CONSTRAINT documento_clase_valida
    CHECK (clase IN ('SOLICITUD', 'DOCUMENTO', 'VOUCHER', 'DIGITALIZADO')),
  CONSTRAINT documento_nombre_valido CHECK (char_length(nombre_original) BETWEEN 1 AND 255),
  CONSTRAINT documento_tipo_valido CHECK (tipo_mime IN ('application/pdf', 'application/zip')),
  CONSTRAINT documento_tamano_positivo CHECK (tamano_bytes > 0),
  CONSTRAINT documento_sha256 CHECK (octet_length(sha256) = 32),
  -- documentos/AAAA/MM/<id>: nunca una ruta elegida por el cliente (research D2).
  CONSTRAINT documento_ruta_valida
    CHECK (ruta ~ '^documentos/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}$' AND right(ruta, 36) = id::text),
  CONSTRAINT documento_incorporado_por_valido
    CHECK (incorporado_por_tipo IN ('ADMINISTRADO', 'USUARIO')),
  CONSTRAINT documento_incorporado_por_coherente
    CHECK ((incorporado_por_tipo = 'USUARIO') = (incorporado_por_id IS NOT NULL))
);
CREATE INDEX documento_por_expediente ON recepcion.documento (expediente_id);

CREATE TRIGGER documento_inalterable
  BEFORE UPDATE OR DELETE ON recepcion.documento
  FOR EACH ROW EXECUTE FUNCTION recepcion.impedir_modificacion();
CREATE TRIGGER documento_no_se_vacia
  BEFORE TRUNCATE ON recepcion.documento
  FOR EACH STATEMENT EXECUTE FUNCTION recepcion.impedir_modificacion();

-- data-model.md › correlativo.* (research D4)
CREATE TABLE recepcion.correlativo (
  anio   integer PRIMARY KEY,
  ultimo integer NOT NULL,
  CONSTRAINT correlativo_positivo CHECK (ultimo >= 1)
);

-- data-model.md › adjunto_temporal.* (efímero, research D10)
CREATE TABLE recepcion.adjunto_temporal (
  id               uuid        PRIMARY KEY DEFAULT uuidv7(),
  token_envio_hash bytea       NULL,
  usuario_id       uuid        NULL,
  clase            text        NOT NULL,
  nombre_original  text        NOT NULL,
  tipo_mime        text        NOT NULL,
  tamano_bytes     integer     NOT NULL,
  sha256           bytea       NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  expira_en        timestamptz NOT NULL,
  usado_en         timestamptz NULL,
  CONSTRAINT adjunto_un_dueno CHECK (num_nonnulls(token_envio_hash, usuario_id) = 1),
  CONSTRAINT adjunto_token_sha256 CHECK (token_envio_hash IS NULL OR octet_length(token_envio_hash) = 32),
  CONSTRAINT adjunto_clase_valida
    CHECK (clase IN ('SOLICITUD', 'DOCUMENTO', 'VOUCHER', 'DIGITALIZADO')),
  CONSTRAINT adjunto_nombre_valido CHECK (char_length(nombre_original) BETWEEN 1 AND 255),
  CONSTRAINT adjunto_tipo_valido CHECK (tipo_mime IN ('application/pdf', 'application/zip')),
  CONSTRAINT adjunto_tamano_positivo CHECK (tamano_bytes > 0),
  CONSTRAINT adjunto_sha256 CHECK (octet_length(sha256) = 32),
  CONSTRAINT adjunto_vence_despues CHECK (expira_en > creado_en)
);
CREATE INDEX adjunto_por_token ON recepcion.adjunto_temporal (token_envio_hash) WHERE token_envio_hash IS NOT NULL;
CREATE INDEX adjunto_por_usuario ON recepcion.adjunto_temporal (usuario_id) WHERE usuario_id IS NOT NULL;
CREATE INDEX adjunto_vencidos ON recepcion.adjunto_temporal (expira_en) WHERE usado_en IS NULL;

-- data-model.md › verificacion_correo.* (efímera, research D6)
CREATE TABLE recepcion.verificacion_correo (
  id               uuid        PRIMARY KEY DEFAULT uuidv7(),
  correo           text        NOT NULL,
  codigo_hmac      bytea       NOT NULL,
  creada_en        timestamptz NOT NULL DEFAULT now(),
  codigo_expira_en timestamptz NOT NULL,
  intentos         integer     NOT NULL DEFAULT 0,
  confirmada_en    timestamptz NULL,
  token_hash       bytea       NULL,
  token_expira_en  timestamptz NULL,
  usada_en         timestamptz NULL,
  -- Referencia lógica: la verificación se borra a las 24 h y el expediente nunca.
  expediente_id    uuid        NULL,
  ip               inet        NOT NULL,
  CONSTRAINT verificacion_token_unico UNIQUE (token_hash),
  CONSTRAINT verificacion_correo_valido
    CHECK (correo = lower(correo) AND correo ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  CONSTRAINT verificacion_hmac_sha256 CHECK (octet_length(codigo_hmac) = 32),
  CONSTRAINT verificacion_intentos_no_negativos CHECK (intentos >= 0),
  CONSTRAINT verificacion_token_sha256 CHECK (token_hash IS NULL OR octet_length(token_hash) = 32),
  CONSTRAINT verificacion_token_completo CHECK ((token_hash IS NULL) = (token_expira_en IS NULL)),
  CONSTRAINT verificacion_token_tras_confirmar CHECK (token_hash IS NULL OR confirmada_en IS NOT NULL),
  CONSTRAINT verificacion_uso_con_token CHECK (usada_en IS NULL OR token_hash IS NOT NULL)
);
-- Límite de 3 códigos por correo cada hora (FR-022).
CREATE INDEX verificacion_por_correo ON recepcion.verificacion_correo (correo, creada_en);

-- Permisos (data-model.md, "Permisos y protección").
REVOKE ALL ON ALL TABLES IN SCHEMA recepcion FROM PUBLIC;
GRANT SELECT, INSERT ON recepcion.expediente, recepcion.administrado, recepcion.documento
  TO app_mesa_partes;
GRANT UPDATE (revisado_en, revisado_por) ON recepcion.expediente TO app_mesa_partes;
GRANT SELECT, INSERT, UPDATE ON recepcion.correlativo TO app_mesa_partes;
GRANT SELECT, INSERT, UPDATE, DELETE ON recepcion.adjunto_temporal, recepcion.verificacion_correo
  TO app_mesa_partes;

-- Down Migration

DROP SCHEMA recepcion CASCADE;
