# syntax=docker/dockerfile:1.7

# Build context is the repository root: the workspace lockfile lives there.
FROM node:22-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY delta-gim-backend/package.json delta-gim-backend/package.json
RUN npm ci
COPY tsconfig.base.json ./
COPY delta-gim-backend/tsconfig.json delta-gim-backend/tsconfig.build.json delta-gim-backend/
COPY delta-gim-backend/src delta-gim-backend/src
RUN npm run build --workspace delta-gim-backend

# Gate: `docker build --target test` runs the whole backend suite. The deploy
# script builds this target before it touches the running stack.
FROM builder AS test
# mongodb-memory-server runs a real mongod, which needs libcurl at runtime.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libcurl4 \
  && rm -rf /var/lib/apt/lists/*
COPY delta-gim-backend/vitest.config.ts delta-gim-backend/vitest.config.ts
COPY delta-gim-backend/tests delta-gim-backend/tests
RUN npm test --workspace delta-gim-backend

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY delta-gim-backend/package.json delta-gim-backend/package.json
RUN npm ci --omit=dev --workspace delta-gim-backend

FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node --from=deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/delta-gim-backend/dist ./dist
COPY --chown=node:node delta-gim-backend/package.json ./package.json
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
