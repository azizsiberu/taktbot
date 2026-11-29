# Multi-stage production Dockerfile for Takt (non-root runtime)
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/

RUN npm install

COPY packages ./packages
COPY apps ./apps

RUN npm run build

# Production runtime image
FROM node:22-bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
  && rm -rf /var/lib/apt/lists/*

# Dedicated non-root user for bot workspaces & agy runs
RUN useradd -m -s /bin/bash -u 1001 takt \
  && mkdir -p /srv/takt/data /srv/takt/bots \
  && chown -R takt:takt /srv/takt

WORKDIR /app

COPY --from=builder --chown=takt:takt /app/package.json ./package.json
COPY --from=builder --chown=takt:takt /app/node_modules ./node_modules
COPY --from=builder --chown=takt:takt /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder --chown=takt:takt /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=takt:takt /app/apps/server/package.json ./apps/server/package.json
COPY --from=builder --chown=takt:takt /app/apps/server/dist ./apps/server/dist
COPY --from=builder --chown=takt:takt /app/apps/web/dist ./apps/web/dist

ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
ENV TAKT_DATA_DIR=/srv/takt/data
ENV TAKT_BOTS_DIR=/srv/takt/bots
ENV TAKT_WEB_DIST=/app/apps/web/dist
ENV TAKT_AGY_MODE=cli
ENV TAKT_PRINT_TIMEOUT=300s

USER takt

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "apps/server/dist/index.js"]
