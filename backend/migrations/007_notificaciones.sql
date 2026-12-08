-- T015 · Esquema del módulo Notificaciones (data-model.md › envio.*, research D7 y D13).

-- Up Migration

CREATE SCHEMA notificaciones;
GRANT USAGE ON SCHEMA notificaciones TO app_mesa_partes;

CREATE TABLE notificaciones.envio (
  id                  uuid        PRIMARY KEY DEFAULT uuidv7(),
  plantilla           text        NOT NULL,
  destinatario        text        NOT NULL,
  -- Referencia lógica: Notificaciones no conoce a quién notifica (research D13).
  referencia_tipo     text        NOT NULL,
  referencia_id       uuid        NOT NULL,
  referencia_etiqueta text        NOT NULL,
  estado              text        NOT NULL DEFAULT 'PENDIENTE',
  intentos            integer     NOT NULL DEFAULT 0,
  ultimo_error        text        NULL,
  -- AES-256-GCM: IV ‖ etiqueta ‖ texto cifrado, con el id del envío como AAD (research D13).
  contenido_cifrado   bytea       NULL,
  ultima_causa        text        NULL,
  incluye_clave       boolean     NOT NULL DEFAULT false,
  reenvio_de          uuid        NULL REFERENCES notificaciones.envio (id),
  creado_en           timestamptz NOT NULL DEFAULT now(),
  enviado_en          timestamptz NULL,
  fallido_en          timestamptz NULL,
  CONSTRAINT envio_plantilla_valida CHECK (plantilla IN ('CODIGO_VERIFICACION', 'CARGO_RECEPCION')),
  CONSTRAINT envio_destinatario_valido
    CHECK (destinatario = lower(destinatario) AND destinatario ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  CONSTRAINT envio_referencia_valida CHECK (referencia_tipo IN ('EXPEDIENTE', 'VERIFICACION_CORREO')),
  CONSTRAINT envio_estado_valido CHECK (estado IN ('PENDIENTE', 'ENVIADO', 'FALLIDO')),
  CONSTRAINT envio_intentos_no_negativos CHECK (intentos >= 0),
  CONSTRAINT envio_error_acotado CHECK (ultimo_error IS NULL OR char_length(ultimo_error) <= 500),
  CONSTRAINT envio_causa_valida
    CHECK (ultima_causa IN ('DESTINATARIO', 'CONFIGURACION', 'TEMPORAL', 'CONTENIDO_INVALIDO')),
  -- El contenido no sobrevive al envío (research D13).
  CONSTRAINT envio_contenido_solo_pendiente CHECK (estado = 'PENDIENTE' OR contenido_cifrado IS NULL),
  CONSTRAINT envio_enviado_con_fecha CHECK (estado <> 'ENVIADO' OR enviado_en IS NOT NULL),
  CONSTRAINT envio_fallido_con_fecha CHECK (estado <> 'FALLIDO' OR fallido_en IS NOT NULL)
);
CREATE INDEX envio_por_referencia ON notificaciones.envio (referencia_tipo, referencia_id, creado_en);

-- La aplicación lee, inserta y actualiza solo el avance del envío; nunca borra.
REVOKE ALL ON notificaciones.envio FROM PUBLIC;
GRANT SELECT, INSERT ON notificaciones.envio TO app_mesa_partes;
GRANT UPDATE (estado, intentos, ultimo_error, ultima_causa, contenido_cifrado, enviado_en, fallido_en)
  ON notificaciones.envio TO app_mesa_partes;

-- Down Migration

DROP SCHEMA notificaciones CASCADE;
