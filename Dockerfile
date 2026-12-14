# Pinch in Docker (optional; the Mac mini runs it from LaunchAgents).
# Build: docker compose build. Run: docker compose up -d.

# 1. Build the app and the precompiled scripts.
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Run with production dependencies only: no TypeScript, tsx, vitest or esbuild in the image.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PINCH_DB_PATH=/data/pinch.db \
    PINCH_ANDAR_ROOT=/brands/andar \
    PINCH_NEST_ROOT=/brands/nest \
    PINCH_PAPRIKA_ROOT=/brands/paprika
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/.next ./.next
COPY --from=build /app/dist ./dist
COPY public ./public
COPY config ./config
COPY db ./db
COPY scripts/selftest.png ./scripts/selftest.png
COPY next.config.ts ./
EXPOSE 3000
# Importer and publisher: `docker compose exec pinch node dist/import.mjs` / `node dist/publish.mjs`.
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
