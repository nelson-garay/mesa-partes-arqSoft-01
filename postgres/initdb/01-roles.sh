#!/bin/sh
# Inicialización de PostgreSQL (T134, research D4). La imagen oficial lo ejecuta como
# superusuario SOLO cuando el volumen `pg-datos` está vacío (primera instalación).
#
# Crea:
#   - `migrador`: dueño de los esquemas; corre las migraciones (CREATE sobre la base).
#   - `app_mesa_partes`: rol con el que se conecta la API; sus permisos sobre las tablas los
#     dan las migraciones (sin DELETE ni TRUNCATE, FR-031).
#   - el esquema `pgboss`, con `app_mesa_partes` como dueño, para que pg-boss gestione sus tablas.
#
# Si el archivo no es ejecutable, la imagen lo carga con `source` en su propio proceso; por eso
# no se usa `set -u` (cambiaría el comportamiento del resto del arranque de la imagen).
set -e

if [ -z "${DB_MIGRADOR_PASSWORD:-}" ] || [ -z "${DB_APP_PASSWORD:-}" ]; then
  echo "Faltan DB_MIGRADOR_PASSWORD o DB_APP_PASSWORD en el entorno de postgres." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=base="$POSTGRES_DB" \
  --set=clave_migrador="$DB_MIGRADOR_PASSWORD" \
  --set=clave_app="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE migrador LOGIN PASSWORD :'clave_migrador';
CREATE ROLE app_mesa_partes LOGIN PASSWORD :'clave_app';

-- Nadie más que los dueños crea objetos en `public` (PostgreSQL 15+ ya lo restringe).
REVOKE ALL ON DATABASE :"base" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"base" TO migrador, app_mesa_partes;
GRANT CREATE ON DATABASE :"base" TO migrador;

-- pg-boss crea y actualiza sus propias tablas en su esquema.
CREATE SCHEMA pgboss AUTHORIZATION app_mesa_partes;
SQL

echo "Roles migrador y app_mesa_partes y esquema pgboss creados."
