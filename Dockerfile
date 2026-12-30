# syntax=docker/dockerfile:1.7
# ZPay — one Dockerfile, two images:
#   docker build --target web    -t zpay-web .
#   docker build --target worker -t zpay-worker .

ARG NODE_VERSION=22.20.0

# ── Base: Node + pnpm (Debian slim: Prisma engines need OpenSSL) ────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# ── Dependencies (cached on lockfile + manifests only) ──────────────────────
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/contracts/package.json packages/contracts/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ── Build: Prisma client + Next.js standalone server ────────────────────────
FROM deps AS build
COPY . .
RUN pnpm --filter @zpay/db generate \
  && pnpm --filter @zpay/web exec next build

# ── Web: minimal standalone Next.js server ──────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini curl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system zpay && useradd --system --gid zpay --home /app zpay
COPY --from=build --chown=zpay:zpay /app/apps/web/.next/standalone ./
COPY --from=build --chown=zpay:zpay /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=zpay:zpay /app/apps/web/public ./apps/web/public
RUN mkdir -p /data/uploads && chown zpay:zpay /data/uploads
USER zpay
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "apps/web/server.js"]

# ── Worker: chain scanners, webhooks, emails, subscriptions; runs migrations ─
FROM base AS worker
ENV NODE_ENV=production HOME=/tmp
COPY --from=build /app /app
RUN groupadd --system zpay && useradd --system --gid zpay --home /app zpay && chown -R zpay:zpay /app/apps/worker
USER zpay
WORKDIR /app
ENTRYPOINT ["/usr/bin/tini", "--"]
# Prisma migrate deploy takes an advisory lock: safe with several worker replicas.
# Binaries are called directly: no package manager needed at runtime.
CMD ["sh", "-c", "cd /app/packages/db && ./node_modules/.bin/prisma migrate deploy && cd /app/apps/worker && exec ./node_modules/.bin/tsx src/main.ts"]
