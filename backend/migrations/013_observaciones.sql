-- T012 · Esquema del módulo Observaciones (004; data-model.md §1 a §5; ADR-024, ADR-029).
-- Nada se actualiza ni se borra: la observación está vigente mientras no exista su subsanación, y
-- las versiones de un documento forman una cadena por referencia lógica (reemplaza_documento_id).
-- Sin claves foráneas hacia otros esquemas (referencias lógicas, C4 nivel 3, regla 3).
-- `recepcion.documento` NO se toca.

-- Up Migration

CREATE SCHEMA observaciones;
GRANT USAGE ON SCHEMA observaciones TO app_mesa_partes;

-- Rechaza cualquier cambio: para las tablas que solo se anexan.
CREATE FUNCTION observaciones.impedir_modificacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'No se permite % sobre observaciones.% (Principio II)', TG_OP, TG_TABLE_NAME;
END;
$$;

-- data-model.md › observacion.*
CREATE TABLE observaciones.observacion (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  -- Referencia lógica a recepcion.expediente.
  expediente_id      uuid        NOT NULL,
  -- Copia no personal, para listar.
  expediente_codigo  text        NOT NULL,
  -- 1, 2, 3… por expediente.
  numero             integer     NOT NULL,
  -- Se guarda sin los espacios sobrantes de los extremos (FR-002).
  motivo             text        NOT NULL,
  area_id            uuid        NOT NULL,
  -- Copia del nombre al registrar: el administrado la sigue viendo si el área se desactiva.
  area_nombre        text        NOT NULL,
  -- Nunca se muestra al administrado.
  responsable_id     uuid        NOT NULL,
  responsable_rol    text        NOT NULL,
  -- Envío del aviso en notificaciones; nulo si el expediente no tiene correo (ADR-029).
  envio_id           uuid        NULL,
  clave_idempotencia uuid        NOT NULL,
  registrada_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT observacion_numero_valido CHECK (numero >= 1),
  CONSTRAINT observacion_motivo_valido CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 2000),
  CONSTRAINT observacion_rol_valido
    CHECK (responsable_rol IN ('USUARIO_AREA', 'DIRECCION_GENERAL')),
  -- Dos inserciones simultáneas con el mismo número no coexisten.
  CONSTRAINT observacion_expediente_numero UNIQUE (expediente_id, numero),
  CONSTRAINT observacion_idempotencia UNIQUE (responsable_id, clave_idempotencia)
);

-- Una sola vigente por expediente, también si falla el bloqueo de la aplicación (ADR-027): la
-- observación n - 1 debe existir y tener su subsanación.
CREATE FUNCTION observaciones.validar_observacion_anterior() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.numero > 1 AND NOT EXISTS (
       SELECT 1
         FROM observaciones.observacion o
         JOIN observaciones.subsanacion s ON s.observacion_id = o.id
        WHERE o.expediente_id = NEW.expediente_id AND o.numero = NEW.numero - 1) THEN
    RAISE EXCEPTION 'OBSERVACION_YA_VIGENTE: ya hay una observación vigente en el expediente (FR-005)';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER observacion_anterior_subsanada
  BEFORE INSERT ON observaciones.observacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.validar_observacion_anterior();
CREATE TRIGGER observacion_inalterable
  BEFORE UPDATE OR DELETE ON observaciones.observacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.impedir_modificacion();
CREATE TRIGGER observacion_no_se_vacia
  BEFORE TRUNCATE ON observaciones.observacion
  FOR EACH STATEMENT EXECUTE FUNCTION observaciones.impedir_modificacion();

-- data-model.md › subsanacion.* · su existencia cierra la observación.
CREATE TABLE observaciones.subsanacion (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  -- UNIQUE: una observación se cierra una sola vez.
  observacion_id     uuid        NOT NULL UNIQUE REFERENCES observaciones.observacion (id),
  -- Duplicado a propósito, para las lecturas por expediente.
  expediente_id      uuid        NOT NULL,
  clave_idempotencia uuid        NOT NULL,
  recibida_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subsanacion_idempotencia UNIQUE (expediente_id, clave_idempotencia)
);

CREATE FUNCTION observaciones.validar_subsanacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM observaciones.observacion o
        WHERE o.id = NEW.observacion_id AND o.expediente_id = NEW.expediente_id) THEN
    RAISE EXCEPTION 'La subsanación debe ser del mismo expediente que la observación que cierra';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER subsanacion_expediente_coherente
  BEFORE INSERT ON observaciones.subsanacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.validar_subsanacion();
CREATE TRIGGER subsanacion_inalterable
  BEFORE UPDATE OR DELETE ON observaciones.subsanacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.impedir_modificacion();
CREATE TRIGGER subsanacion_no_se_vacia
  BEFORE TRUNCATE ON observaciones.subsanacion
  FOR EACH STATEMENT EXECUTE FUNCTION observaciones.impedir_modificacion();

-- data-model.md › documento_subsanacion.* · cada fila es una versión de un documento.
CREATE TABLE observaciones.documento_subsanacion (
  -- También es el nombre del archivo: `ruta` termina en `id`.
  id                     uuid        PRIMARY KEY DEFAULT uuidv7(),
  subsanacion_id         uuid        NOT NULL REFERENCES observaciones.subsanacion (id),
  -- Duplicado a propósito: la comprobación pública mira id y expediente_id en una condición.
  expediente_id          uuid        NOT NULL,
  -- Posición del archivo en el envío, desde 1.
  orden                  smallint    NOT NULL,
  -- Lo que el administrado declara de este documento: AGREGA o REEMPLAZA.
  declaracion            text        NOT NULL,
  -- La del documento reemplazado, o DOCUMENTO si agrega.
  clase                  text        NOT NULL,
  -- Versión que reemplaza (referencia lógica: Recepción o esta misma tabla).
  reemplaza_documento_id uuid        NULL,
  reemplaza_origen       text        NULL,
  nombre_original        text        NOT NULL,
  tipo_mime              text        NOT NULL,
  tamano_bytes           bigint      NOT NULL,
  sha256                 bytea       NOT NULL,
  -- Relativa al volumen de ADR-012: documentos/AAAA/MM/<id>.
  ruta                   text        NOT NULL,
  incorporado_en         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documento_subsanacion_orden_valido CHECK (orden >= 1),
  CONSTRAINT documento_subsanacion_orden_unico UNIQUE (subsanacion_id, orden),
  CONSTRAINT documento_subsanacion_declaracion_valida CHECK (declaracion IN ('AGREGA', 'REEMPLAZA')),
  CONSTRAINT documento_subsanacion_clase_valida
    CHECK (clase IN ('SOLICITUD', 'DOCUMENTO', 'VOUCHER', 'DIGITALIZADO')),
  CONSTRAINT documento_subsanacion_origen_valido
    CHECK (reemplaza_origen IN ('RECEPCION', 'SUBSANACION')),
  CONSTRAINT documento_subsanacion_declaracion_coherente CHECK (
    (declaracion = 'AGREGA' AND reemplaza_documento_id IS NULL AND reemplaza_origen IS NULL)
    OR (declaracion = 'REEMPLAZA' AND reemplaza_documento_id IS NOT NULL AND reemplaza_origen IS NOT NULL)),
  CONSTRAINT documento_subsanacion_ruta_unica UNIQUE (ruta),
  CONSTRAINT documento_subsanacion_nombre_valido
    CHECK (char_length(nombre_original) BETWEEN 1 AND 255),
  CONSTRAINT documento_subsanacion_tipo_valido
    CHECK (tipo_mime IN ('application/pdf', 'application/zip')),
  CONSTRAINT documento_subsanacion_tamano_valido CHECK (tamano_bytes > 0),
  CONSTRAINT documento_subsanacion_huella_valida CHECK (octet_length(sha256) = 32),
  CONSTRAINT documento_subsanacion_ruta_valida
    CHECK (ruta ~ '^documentos/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}$' AND right(ruta, 36) = id::text)
);

-- Una versión solo se reemplaza una vez (SC-010): defensa en profundidad de la sección crítica.
CREATE UNIQUE INDEX documento_subsanacion_un_reemplazo
  ON observaciones.documento_subsanacion (reemplaza_documento_id)
  WHERE reemplaza_documento_id IS NOT NULL;
CREATE INDEX documento_subsanacion_por_subsanacion
  ON observaciones.documento_subsanacion (subsanacion_id, orden);
CREATE INDEX documento_subsanacion_por_expediente
  ON observaciones.documento_subsanacion (expediente_id, id);

-- (a) el expediente es el de la subsanación; (b) con origen SUBSANACION el destino es otra fila de
-- esta tabla del mismo expediente; (c) un documento no se reemplaza a sí mismo. Con origen RECEPCION
-- el destino vive en otro esquema: lo comprueba la aplicación contra Recepción (no hay FK).
CREATE FUNCTION observaciones.validar_documento_subsanacion() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM observaciones.subsanacion s
        WHERE s.id = NEW.subsanacion_id AND s.expediente_id = NEW.expediente_id) THEN
    RAISE EXCEPTION 'El documento debe ser del mismo expediente que su subsanación';
  END IF;
  IF NEW.reemplaza_documento_id IS NOT NULL AND NEW.reemplaza_documento_id = NEW.id THEN
    RAISE EXCEPTION 'Un documento no se reemplaza a sí mismo';
  END IF;
  IF NEW.reemplaza_origen = 'SUBSANACION' AND NOT EXISTS (
       SELECT 1 FROM observaciones.documento_subsanacion d
        WHERE d.id = NEW.reemplaza_documento_id AND d.expediente_id = NEW.expediente_id) THEN
    RAISE EXCEPTION 'Solo se reemplaza una versión de subsanación del mismo expediente';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER documento_subsanacion_coherente
  BEFORE INSERT ON observaciones.documento_subsanacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.validar_documento_subsanacion();
CREATE TRIGGER documento_subsanacion_inalterable
  BEFORE UPDATE OR DELETE ON observaciones.documento_subsanacion
  FOR EACH ROW EXECUTE FUNCTION observaciones.impedir_modificacion();
CREATE TRIGGER documento_subsanacion_no_se_vacia
  BEFORE TRUNCATE ON observaciones.documento_subsanacion
  FOR EACH STATEMENT EXECUTE FUNCTION observaciones.impedir_modificacion();

-- Permisos: sin UPDATE ni DELETE (Principio II).
REVOKE ALL ON ALL TABLES IN SCHEMA observaciones FROM PUBLIC;
GRANT SELECT, INSERT ON observaciones.observacion, observaciones.subsanacion,
  observaciones.documento_subsanacion TO app_mesa_partes;

-- data-model.md §5 · Notificaciones admite la plantilla del aviso de observación (FR-011). El CHECK
-- `envio_referencia_valida` no cambia: el aviso se refiere al expediente.
ALTER TABLE notificaciones.envio DROP CONSTRAINT envio_plantilla_valida;
ALTER TABLE notificaciones.envio ADD CONSTRAINT envio_plantilla_valida
  CHECK (plantilla IN ('CODIGO_VERIFICACION', 'CARGO_RECEPCION', 'AVISO_RESPUESTA', 'AVISO_OBSERVACION'));

-- Down Migration

-- Falla si ya hay avisos de observación (como la 010 con los de respuesta): es una restauración
-- deliberada, no se hace con datos.
ALTER TABLE notificaciones.envio DROP CONSTRAINT envio_plantilla_valida;
ALTER TABLE notificaciones.envio ADD CONSTRAINT envio_plantilla_valida
  CHECK (plantilla IN ('CODIGO_VERIFICACION', 'CARGO_RECEPCION', 'AVISO_RESPUESTA'));

DROP SCHEMA observaciones CASCADE;
