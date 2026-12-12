-- T059 · Esquema del módulo Consulta (005; data-model.md §2, research D2, ADR-017).
-- Contadores de intentos de la consulta pública: solo guardan HMAC (nunca la IP, el código en claro
-- ni la clave). Es la única tabla de esta funcionalidad con UPDATE y DELETE libres.

-- Up Migration

CREATE SCHEMA consulta;
GRANT USAGE ON SCHEMA consulta TO app_mesa_partes;

CREATE TABLE consulta.contador_intento (
  tipo            text        NOT NULL,
  clave           bytea       NOT NULL,
  ventana_desde   timestamptz NOT NULL,
  intentos        integer     NOT NULL,
  bloqueado_hasta timestamptz NULL,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tipo, clave),
  CONSTRAINT contador_intento_tipo_valido CHECK (tipo IN ('CODIGO', 'ORIGEN')),
  CONSTRAINT contador_intento_clave_hmac CHECK (octet_length(clave) = 32),
  CONSTRAINT contador_intento_intentos_no_negativos CHECK (intentos >= 0)
);

-- Para la limpieza periódica (borra lo vencido).
CREATE INDEX contador_intento_vencimiento ON consulta.contador_intento (actualizado_en);

GRANT SELECT, INSERT, UPDATE, DELETE ON consulta.contador_intento TO app_mesa_partes;

-- Down Migration

DROP SCHEMA consulta CASCADE;
