-- T028 · Tablas de Administración: area, usuario, asignacion y sesion (data-model.md).
-- Los permisos de app_mesa_partes (SELECT, INSERT, UPDATE) llegan por los privilegios por
-- defecto de 001; nunca DELETE ni TRUNCATE (FR-031).

-- Up Migration

-- data-model.md › area.*
CREATE TABLE administracion.area (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  nombre             text        NOT NULL,
  nombre_normalizado text        GENERATED ALWAYS AS (administracion.normalizar_nombre(nombre)) STORED,
  estado             text        NOT NULL DEFAULT 'ACTIVA',
  version            integer     NOT NULL DEFAULT 1,
  creada_en          timestamptz NOT NULL DEFAULT now(),
  actualizada_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT area_nombre_longitud CHECK (char_length(nombre) BETWEEN 3 AND 120),
  CONSTRAINT area_nombre_sin_espacios_extremos CHECK (nombre = btrim(nombre)),
  CONSTRAINT area_nombre_unico UNIQUE (nombre_normalizado),
  CONSTRAINT area_estado_valido CHECK (estado IN ('ACTIVA', 'DESACTIVADA')),
  CONSTRAINT area_version_positiva CHECK (version >= 1)
);

-- data-model.md › usuario.*
CREATE TABLE administracion.usuario (
  id                         uuid        PRIMARY KEY DEFAULT uuidv7(),
  nombre_usuario             text        NOT NULL,
  nombre_usuario_normalizado text        GENERATED ALWAYS AS (lower(btrim(nombre_usuario))) STORED,
  nombre_completo            text        NOT NULL,
  hash_contrasena            text        NOT NULL,
  hash_contrasena_asignada   text        NULL,
  debe_cambiar_contrasena    boolean     NOT NULL DEFAULT true,
  estado                     text        NOT NULL DEFAULT 'ACTIVO',
  intentos_fallidos          integer     NOT NULL DEFAULT 0,
  bloqueado_hasta            timestamptz NULL,
  version                    integer     NOT NULL DEFAULT 1,
  creado_en                  timestamptz NOT NULL DEFAULT now(),
  actualizado_en             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usuario_nombre_usuario_formato CHECK (nombre_usuario ~ '^[A-Za-z0-9._-]{3,50}$'),
  -- Único incluso frente a usuarios desactivados (H3-E2).
  CONSTRAINT usuario_nombre_usuario_unico UNIQUE (nombre_usuario_normalizado),
  CONSTRAINT usuario_nombre_completo_longitud CHECK (char_length(btrim(nombre_completo)) BETWEEN 3 AND 150),
  -- Nunca la contraseña legible (FR-005): solo hashes Argon2id en formato PHC.
  CONSTRAINT usuario_hash_argon2id CHECK (hash_contrasena LIKE '$argon2id$%'),
  CONSTRAINT usuario_hash_asignada_argon2id CHECK (
    hash_contrasena_asignada IS NULL OR hash_contrasena_asignada LIKE '$argon2id$%'
  ),
  CONSTRAINT usuario_estado_valido CHECK (estado IN ('ACTIVO', 'DESACTIVADO')),
  CONSTRAINT usuario_intentos_no_negativos CHECK (intentos_fallidos >= 0),
  CONSTRAINT usuario_version_positiva CHECK (version >= 1)
);

-- data-model.md › asignacion.* (encargo de rol y área en el tiempo, FR-010, FR-012)
CREATE TABLE administracion.asignacion (
  id             uuid        PRIMARY KEY DEFAULT uuidv7(),
  usuario_id     uuid        NOT NULL REFERENCES administracion.usuario (id),
  rol            text        NOT NULL,
  area_id        uuid        NOT NULL REFERENCES administracion.area (id),
  vigente_desde  timestamptz NOT NULL,
  vigente_hasta  timestamptz NULL,
  -- Nulo solo para el administrador inicial, creado por el actor SISTEMA.
  registrada_por uuid        NULL REFERENCES administracion.usuario (id),
  CONSTRAINT asignacion_rol_valido CHECK (
    rol IN ('OPERADOR_MESA_PARTES', 'USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA')
  ),
  CONSTRAINT asignacion_periodo_valido CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  -- Una sola asignación por usuario en cada momento: no se superponen.
  CONSTRAINT asignacion_sin_superposicion EXCLUDE USING gist (
    usuario_id WITH =,
    tstzrange(vigente_desde, vigente_hasta) WITH &&
  )
);
CREATE INDEX asignacion_vigente_por_usuario ON administracion.asignacion (usuario_id) WHERE vigente_hasta IS NULL;
CREATE INDEX asignacion_vigente_por_area ON administracion.asignacion (area_id) WHERE vigente_hasta IS NULL;

-- data-model.md › sesion.* (research D2)
CREATE TABLE administracion.sesion (
  id               uuid        PRIMARY KEY DEFAULT uuidv7(),
  token_hash       bytea       NOT NULL,
  usuario_id       uuid        NOT NULL REFERENCES administracion.usuario (id),
  creada_en        timestamptz NOT NULL DEFAULT now(),
  ultima_actividad timestamptz NOT NULL DEFAULT now(),
  expira_absoluta  timestamptz NOT NULL,
  cerrada_en       timestamptz NULL,
  motivo_cierre    text        NULL,
  CONSTRAINT sesion_token_hash_unico UNIQUE (token_hash),
  CONSTRAINT sesion_token_hash_sha256 CHECK (octet_length(token_hash) = 32),
  CONSTRAINT sesion_motivo_valido CHECK (
    motivo_cierre IN ('CIERRE_USUARIO', 'INACTIVIDAD', 'DURACION_MAXIMA', 'USUARIO_DESACTIVADO',
                      'CONTRASENA_REASIGNADA', 'CONTRASENA_CAMBIADA')
  ),
  CONSTRAINT sesion_cierre_con_motivo CHECK ((cerrada_en IS NULL) = (motivo_cierre IS NULL))
);
CREATE INDEX sesion_abiertas_por_usuario ON administracion.sesion (usuario_id) WHERE cerrada_en IS NULL;

-- Down Migration

DROP TABLE administracion.sesion;
DROP TABLE administracion.asignacion;
DROP TABLE administracion.usuario;
DROP TABLE administracion.area;
