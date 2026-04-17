# syntax=docker/dockerfile:1
FROM node:22.12-alpine AS base
WORKDIR /app
RUN corepack enable

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
ARG DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV DATABASE_URL=$DATABASE_URL
ARG BETTER_AUTH_SECRET=01234567890123456789012345678901
ENV BETTER_AUTH_SECRET=$BETTER_AUTH_SECRET
ARG BETTER_AUTH_URL=http://localhost:4321
ENV BETTER_AUTH_URL=$BETTER_AUTH_URL
# `astro build` evaluates pages; billing mode must be valid if any code path reads Stripe config.
ARG STRIPE_MODE=test
ENV STRIPE_MODE=$STRIPE_MODE
ARG STRIPE_TEST_SECRET_KEY=sk_test_build00000000000000000000000000000000000000000000000000
ENV STRIPE_TEST_SECRET_KEY=$STRIPE_TEST_SECRET_KEY
COPY . .
RUN npm run build

# Prune devDependencies from the same tree as `deps` (avoids `npm ci --omit=dev` + drizzle-kit/esbuild install bugs).
FROM deps AS pruned
RUN npm prune --omit=dev

FROM base AS runner
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4321
RUN apk add --no-cache curl \
	&& addgroup --system --gid 1001 nodejs \
	&& adduser --system --uid 1001 astro
COPY --from=pruned /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
COPY --from=build /app/package-lock.json ./
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=build /app/scripts/migrate.mjs ./scripts/migrate.mjs
USER astro
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
	CMD curl -fsS http://127.0.0.1:4321/api/health > /dev/null || exit 1
CMD ["sh", "-c", "node scripts/migrate.mjs && node ./dist/server/entry.mjs"]
