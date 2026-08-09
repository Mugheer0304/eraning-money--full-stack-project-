# ─────────────────────────────────────────────────────────────
# CreatorPulse client — Vite build served by nginx
# nginx proxies /api and /socket.io to the `server` service.
# ─────────────────────────────────────────────────────────────

# ── Build stage ──────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /repo

COPY package.json ./
COPY shared ./shared
COPY client ./client

WORKDIR /repo/client
RUN npm install --no-audit --no-fund --loglevel=error
RUN npm run build

# ── Runtime stage ────────────────────────────────────────────
FROM nginx:1.27-alpine AS runtime
COPY --from=build /repo/client/dist /usr/share/nginx/html
COPY client/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
