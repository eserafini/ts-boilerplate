# syntax=docker/dockerfile:1.7
# Multi-stage build: install → compile → prune dev deps → slim runtime.

FROM node:22-slim AS base
WORKDIR /app
ENV NODE_ENV=production

# Full dependency install (incl. dev) for the build.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# Compile TypeScript to dist/.
FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Production-only dependencies for the runtime image.
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000

# tini reaps zombies and — crucially — forwards SIGTERM to Node so the graceful
# shutdown hook actually runs. ca-certificates for outbound TLS.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tini ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build     --chown=node:node /app/dist          ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node migrations ./migrations

USER node
EXPOSE 3000

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
