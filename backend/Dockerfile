# syntax=docker/dockerfile:1
# Imagen del backend (API REST /api/v1 + worker de pg-boss en el mismo proceso).
# Al arrancar aplica las migraciones con el rol `migrador` y luego inicia la API (T009).

FROM node:26-bookworm-slim AS base
ENV TZ=America/Lima
WORKDIR /app

# --- Dependencias completas (para compilar) ---
FROM base AS dependencias
COPY package.json package-lock.json ./
RUN npm ci

# --- Compilación de TypeScript ---
FROM dependencias AS compilacion
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

# --- Imagen final: solo dependencias de producción y código compilado ---
FROM base AS produccion
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=compilacion /app/dist ./dist
COPY migrations ./migrations
COPY config ./config
COPY openapi ./openapi
# Volumen `archivos`: ancla del historial (HISTORIAL_ANCLA_RUTA) y, más adelante, adjuntos.
RUN mkdir -p /datos/historial && chown -R node:node /datos
USER node
EXPOSE 3000
CMD ["sh", "-c", "node dist/scripts/migrar.js && exec node dist/src/main.js"]
