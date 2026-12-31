# Build from the repository root: docker build -f deploy/Dockerfile .
FROM node:22-bookworm-slim AS base
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS workspace
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CHECKPOINT_DISABLE=1
RUN corepack enable
COPY . .

FROM workspace AS build
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
  pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm-store \
  && pnpm rebuild esbuild @prisma/engines prisma \
  && pnpm db:generate \
  && pnpm build

FROM workspace AS dependencies
RUN --mount=type=cache,id=pnpm,target=/pnpm-store \
  pnpm install --prod --frozen-lockfile --ignore-scripts --store-dir /pnpm-store \
    --filter "@gemeinde/api..." \
  && pnpm rebuild argon2 @prisma/engines prisma \
  && pnpm --filter @gemeinde/api db:generate

FROM base
# ffmpeg renders the announcement videos.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
# A new volume for the uploaded images takes over this owner.
RUN mkdir /files && chown node:node /files
ENV NODE_ENV=production CHECKPOINT_DISABLE=1 FILES_DIR=/files
COPY --from=dependencies /app/node_modules node_modules
COPY --from=dependencies /app/packages packages
COPY --from=dependencies /app/apps/api apps/api
COPY --from=build /app/packages/foundation/dist packages/foundation/dist
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/backend/dist packages/backend/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
