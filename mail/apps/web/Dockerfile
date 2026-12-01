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
RUN pnpm --filter @redakt/web build
RUN pnpm --filter @redakt/core exec esbuild scripts/migrate.mjs --bundle --platform=node --format=esm --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" --outfile=/app/migrate.mjs

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/web/.output ./.output
COPY --from=build /app/apps/web/fixtures ./fixtures
COPY --from=build /app/packages/core/src/db/migrations ./src/db/migrations
COPY --from=build /app/migrate.mjs ./scripts/migrate.mjs
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
