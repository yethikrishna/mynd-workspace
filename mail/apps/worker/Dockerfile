# Build context is the repository root.
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Bundles the worker and @redakt/core, and fails if the bundle imports a
# package the worker does not declare.
RUN pnpm --filter @redakt/worker build
RUN pnpm --filter @redakt/worker deploy --prod --legacy /prod/worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /prod/worker/package.json ./package.json
COPY --from=build /prod/worker/node_modules ./node_modules
COPY --from=build /app/apps/worker/dist ./dist
# Proves every external import resolves in the final image.
RUN node dist/index.mjs --self-check
USER node
EXPOSE 8080
CMD ["node", "--enable-source-maps", "dist/index.mjs"]
