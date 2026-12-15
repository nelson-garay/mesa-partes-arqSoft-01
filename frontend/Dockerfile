# syntax=docker/dockerfile:1
# Imagen del frontend: compila la SPA con Vite y la sirve como archivos estáticos con Caddy
# en la red interna (puerto 80). El Caddy de entrada (Caddyfile de la raíz) le reenvía "/"
# y es el único que publica puertos (T010, ADR-007).

FROM node:26-bookworm-slim AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY public ./public
RUN npx vite build

FROM caddy:2-alpine AS produccion
ENV TZ=America/Lima
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=compilacion /app/dist /srv
EXPOSE 80
