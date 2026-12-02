-- T029 · Catálogo de tipos de trámite con versiones de sus condiciones (data-model.md, FR-021 a FR-025).

-- Up Migration

-- data-model.md › condicion_tipo_tramite.requisitos: arreglo de textos de 1 a 500 caracteres.
CREATE FUNCTION administracion.requisitos_validos(requisitos jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN jsonb_typeof(requisitos) = 'array'
     AND NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(requisitos) AS r(valor)
       WHERE jsonb_typeof(r.valor) <> 'string'
          OR char_length(r.valor #>> '{}') NOT BETWEEN 1 AND 500
     );

-- data-model.md › tipo_tramite.*
CREATE TABLE administracion.tipo_tramite (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  nombre             text        NOT NULL,
  nombre_normalizado text        GENERATED ALWAYS AS (administracion.normalizar_nombre(nombre)) STORED,
  estado             text        NOT NULL DEFAULT 'ACTIVO',
  version            integer     NOT NULL DEFAULT 1,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tipo_tramite_nombre_longitud CHECK (char_length(nombre) BETWEEN 3 AND 200),
  CONSTRAINT tipo_tramite_nombre_sin_espacios_extremos CHECK (nombre = btrim(nombre)),
  CONSTRAINT tipo_tramite_nombre_unico UNIQUE (nombre_normalizado),
  CONSTRAINT tipo_tramite_estado_valido CHECK (estado IN ('ACTIVO', 'DESACTIVADO')),
  CONSTRAINT tipo_tramite_version_positiva CHECK (version >= 1)
);

-- data-model.md › condicion_tipo_tramite.* (versión inmutable de las condiciones, FR-023)
CREATE TABLE administracion.condicion_tipo_tramite (
  id                 uuid          PRIMARY KEY DEFAULT uuidv7(),
  tipo_tramite_id    uuid          NOT NULL REFERENCES administracion.tipo_tramite (id),
  numero_version     integer       NOT NULL,
  requisitos         jsonb         NOT NULL DEFAULT '[]',
  costo              numeric(10,2) NOT NULL,
  plazo_dias_habiles integer       NOT NULL,
  area_destino_id    uuid          NOT NULL REFERENCES administracion.area (id),
  vigente_desde      timestamptz   NOT NULL,
  vigente_hasta      timestamptz   NULL,
  registrada_por     uuid          NOT NULL REFERENCES administracion.usuario (id),
  CONSTRAINT condicion_numero_version_positivo CHECK (numero_version >= 1),
  CONSTRAINT condicion_numero_version_unico UNIQUE (tipo_tramite_id, numero_version),
  CONSTRAINT condicion_requisitos_validos CHECK (administracion.requisitos_validos(requisitos)),
  -- 0 = gratuito; en soles (PEN).
  CONSTRAINT condicion_costo_no_negativo CHECK (costo >= 0),
  CONSTRAINT condicion_plazo_positivo CHECK (plazo_dias_habiles > 0),
  CONSTRAINT condicion_periodo_valido CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT condicion_sin_superposicion EXCLUDE USING gist (
    tipo_tramite_id WITH =,
    tstzrange(vigente_desde, vigente_hasta) WITH &&
  )
);
CREATE INDEX condicion_vigente_por_area ON administracion.condicion_tipo_tramite (area_destino_id) WHERE vigente_hasta IS NULL;

-- Down Migration

DROP TABLE administracion.condicion_tipo_tramite;
DROP TABLE administracion.tipo_tramite;
DROP FUNCTION administracion.requisitos_validos(jsonb);
