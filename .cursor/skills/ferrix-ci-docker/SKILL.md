---
name: ferrix-ci-docker
description: Run Docker image build and GitHub Actions CI checks for the Ferrix Astro app (Node 22, STRIPE_MODE for build).
---

# Ferrix — Docker and CI

## When to use

- After changing `Dockerfile`, `compose.yaml`, or CI workflows.
- When `astro build` fails in Docker but works locally (often missing `STRIPE_MODE` / test keys in the build stage).

## Local Docker build

```bash
docker build -t ferrix-web:test .
```

The image uses **`npm ci` in `deps`, then `npm prune --omit=dev` in `pruned`** (not a second `npm ci --omit=dev`), to avoid `drizzle-kit` / `esbuild` install failures on Alpine.

If `npm run build` fails, ensure the Dockerfile `build` stage sets `STRIPE_MODE` and `STRIPE_TEST_SECRET_KEY` (see `Dockerfile` defaults).

## Compose (optional)

```bash
docker compose build web
```

## GitHub Actions

Workflow `.github/workflows/ci.yml` runs `npm ci` and `npm run build` with `STRIPE_MODE=test` and placeholder test keys so SSR/prerender does not throw.

## Node version

Project requires **Node >= 22.12** (see `package.json` `engines`). CI uses Node 22; the Docker image uses `node:22.12-alpine`.
