# ─────────────────────────────────────────────────────────────
# CreatorPulse API — multi-stage build
# Runtime runs prisma migrations on boot, then starts the API.
# ─────────────────────────────────────────────────────────────

# ── Build stage ──────────────────────────────────────────────
# node:22-slim (Debian) — Prisma's engine binaries require glibc/OpenSSL
# and fail to load on Alpine ("Could not parse schema engine response").
FROM node:22-slim AS build

# Prisma needs the OpenSSL CLI/bins to detect the engine flavor.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /repo

# Manifests first for better layer caching
COPY package.json ./
COPY shared ./shared
COPY server/package.json ./server/package.json
COPY server/prisma ./server/prisma

WORKDIR /repo/server
RUN npm install --no-audit --no-fund --loglevel=error

# Source code (shared/ already copied above as a tsc input)
COPY server/ .
RUN npm run build

# ── Runtime stage ────────────────────────────────────────────
FROM node:22-slim AS runtime

# Prisma engine (migrate deploy + client) needs OpenSSL at runtime.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY --from=build /repo/server/node_modules ./node_modules
COPY --from=build /repo/server/package.json ./package.json
COPY --from=build /repo/server/prisma ./prisma
COPY --from=build /repo/server/dist ./dist

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

# Migrate then start. Keep the container alive on migration failure so logs are inspectable.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server/src/index.js"]
