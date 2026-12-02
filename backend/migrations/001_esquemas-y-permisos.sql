-- T027 · Esquemas, extensiones y permisos (research D4).
-- Corre como `migrador`; los roles ya existen (postgres/initdb/01-roles.sh, T134).

-- Up Migration

-- Las extensiones van en su propio esquema: el migrador no tiene CREATE en `public`.
-- btree_gist y unaccent son extensiones "de confianza": no requieren superusuario.
CREATE SCHEMA extensiones;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA extensiones;
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA extensiones;

-- Un esquema por módulo (C4 nivel 3, regla 3).
CREATE SCHEMA administracion;
CREATE SCHEMA historial;

GRANT USAGE ON SCHEMA extensiones, administracion, historial TO app_mesa_partes;

-- Nada se borra (FR-031): en `administracion` la aplicación solo lee, inserta y actualiza.
-- Los permisos de `historial` se dan tabla por tabla en 004_historial.sql.
ALTER DEFAULT PRIVILEGES IN SCHEMA administracion
  GRANT SELECT, INSERT, UPDATE ON TABLES TO app_mesa_partes;

-- Normalización de nombres para la unicidad (FR-018, FR-022, caso "nombres parecidos"):
-- lower(unaccent(trim(nombre))). unaccent() es STABLE; esta envoltura fija el diccionario y
-- se declara IMMUTABLE para poder usarla en columnas generadas e índices únicos.
CREATE FUNCTION administracion.normalizar_nombre(texto text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN lower(extensiones.unaccent('extensiones.unaccent'::regdictionary, btrim(texto)));

-- Down Migration

DROP SCHEMA historial CASCADE;
DROP SCHEMA administracion CASCADE;
DROP SCHEMA extensiones CASCADE;
