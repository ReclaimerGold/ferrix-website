# Ferrix — Minecraft hosting on Astro

Astro SSR site for selling Minecraft hosting: accounts, paid plans, automated server provisioning, and a game panel integration for power and files. Auth and app data are stored with Astro DB.

## Stack

- **Astro 6** (`output: 'server'`, `@astrojs/node` standalone)
- **Better Auth** (email + password, role on `user`, session cookies)
- **Astro DB** (`astro:db`, SQLite/libSQL-compatible)
- **Checkout + webhooks** (see `src/lib/stripe-*.ts`, `src/pages/api/stripe/`)
- **Game panel API** client (`src/lib/pterodactyl.ts`)
- **Docker / Compose** (Portainer-ready stack) for parity and deploy

## Prerequisites

- Node **22.12+** (pinned via `.nvmrc`, `.node-version`, and `mise.toml`)
- Docker + Docker Compose
- A game panel (optional for local dev; provisioning no-ops without it)
- **Test-mode billing keys** in `.env` (`STRIPE_MODE=test` and `STRIPE_TEST_*`; see below)

## First-time setup

```bash
# 1. Install deps
npm install

# 2. Configure env
cp .env.example .env
# edit .env — at minimum set BETTER_AUTH_SECRET (>=32 chars), STRIPE_MODE=test,
# and your STRIPE_TEST_* keys and price IDs (see "Testing billing")

# 3. Create tables
npm run db:migrate

# 4. Run dev server
npm run dev   # http://localhost:4321 (runs a quick permissions check first; see below)
```

If `astro dev` fails with `EACCES` on `.astro` or cache dirs (often after `sudo` or Docker wrote files as root), run `npm run permissions:fix` or `sudo chown -R "$(id -un):$(id -gn)" .astro dist node_modules/.cache node_modules/.vite`.

To skip the pre-dev check (for example in automation), set `SKIP_PERMISSIONS_FIX=1` when running `npm run dev`.

On first boot, Ferrix runs a setup wizard at `/setup`. The first account created there is promoted to `admin` and redirected to `/admin`.

## Running everything in Docker

[`compose.yaml`](compose.yaml) runs **`web`** from a **registry image** (`WEB_IMAGE`, default `ferrix-web:local`). Set **`WEB_IMAGE`** to your GHCR image (for example `ghcr.io/your-org/ferrix-website:1.2.3`) in the stack environment or a `.env` file next to the compose file. Map the app with **`WEB_HOST_PORT`** (default `4321`) or put a reverse proxy in front.

**Portainer:** create a stack, paste `compose.yaml`, then add environment variables in the UI (or upload an env file). Use the same keys as [`.env.example`](.env.example); for production set **`BETTER_AUTH_URL`**, **`PUBLIC_SITE_URL`**, and **`BETTER_AUTH_TRUSTED_ORIGINS`** to your public HTTPS origin.

**Local build** (no registry):

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build
```

The `web` container runs `scripts/migrate.mjs` (`astro db push`) on boot before starting Astro, so schema changes are applied automatically.

## CI (GitHub Actions)

On push and pull requests to `main` / `master`, [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs:

1. **`npm ci` + `npm run build`** on Node 22 with test billing env vars (same idea as the Docker build stage).
2. **`docker build`** (no push) with Buildx cache — verifies the `Dockerfile` including `npm prune --omit=dev` for production dependencies.

Pushing a **semver tag** whose name starts with `v` (for example `v1.2.3`) runs [`.github/workflows/release-ghcr.yml`](.github/workflows/release-ghcr.yml), which builds the same image and pushes it to **GHCR** as `ghcr.io/<owner>/<repo>` with tags `1.2.3`, `1.2`, `1`, and `latest`. Pull with `docker pull ghcr.io/<owner>/<repo>:1.2.3` (use your repo’s lowercase path).

## Testing billing

Billing uses **test** or **live** credentials selected by `STRIPE_MODE=test` or `STRIPE_MODE=live`. Each mode has its own secret key, webhook signing secret, and per-plan price IDs (`STRIPE_TEST_*` vs `STRIPE_LIVE_*`). There is no fallback for legacy unprefixed `STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID*` variables.

1. In your payment provider dashboard, create products and recurring prices for Starter, Pro, and Elite. Copy each **price id** (`price_...`).
2. Set `STRIPE_MODE=test`, paste your test secret key into `STRIPE_TEST_SECRET_KEY`, and set `STRIPE_TEST_PRICE_ID_STARTER`, `STRIPE_TEST_PRICE_ID_PRO`, and `STRIPE_TEST_PRICE_ID_ELITE`.
3. Forward webhooks to your local app and capture the signing secret (example with the common CLI):

```bash
stripe listen --forward-to localhost:4321/api/stripe/webhook
# Paste the whsec_... value into STRIPE_TEST_WEBHOOK_SECRET and restart the dev server.
```

4. Open **Admin → Payments** setup (`/admin/billing/stripe`) and confirm each price row shows OK.
5. Sign in, go to **Pricing**, start checkout, and use your provider’s test card numbers (e.g. `4242 4242 4242 4242` where supported).
6. Confirm rows appear in **Admin → Billing** and recent events show on the payment setup page.

To go live, set `STRIPE_MODE=live`, fill `STRIPE_LIVE_*`, configure the production webhook endpoint in the provider dashboard, and deploy with the live signing secret in `STRIPE_LIVE_WEBHOOK_SECRET`.

**Migrating from older env:** remove `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_PRICE_ID*` (the app refuses to start if any are still set). Copy values into `STRIPE_TEST_*` or `STRIPE_LIVE_*` as appropriate, set `STRIPE_MODE`, and restart.

## Useful scripts

| Command                    | What it does                                                         |
| :------------------------- | :------------------------------------------------------------------- |
| `npm run dev`              | Ensures cache dirs are writable, then Astro dev server on 4321       |
| `npm run permissions:fix` | Fix/create `.astro`, `dist`, and Vite cache dirs; prints `chown` if needed |
| `npm run build`            | Production SSR build into `./dist/`                                  |
| `npm run db:generate`      | Push Astro DB schema from `db/config.ts`                              |
| `npm run db:migrate`       | Apply Astro DB schema changes                                         |
| `npm run db:studio`        | Open Astro DB Studio                                                  |
| `npm run stripe:simulate -- --email <addr> [--plan <slug>] [--panel-id <num>]` | Dev-only: writes DB rows as if checkout succeeded—no billing API calls. Use sandbox mode + test cards to exercise the real checkout flow. |

## Project map

```
src/
  db/              Drizzle schema, pool config, client
  lib/             auth, panel API, billing, plans, audit helpers
  services/       provision.ts  (subscription status → game server lifecycle)
  pages/
    api/
      auth/[...all].ts     Better Auth handler
      checkout.ts          Creates hosted checkout session
      stripe/webhook.ts    Fulfils checkout, syncs on sub updates
      admin/game-server/   suspend + unsuspend (role-gated)
      health.ts            Docker healthcheck
    admin/       Admin dashboard (users + servers)
    dashboard/   Customer dashboard
    pricing.astro, login.astro, register.astro, index.astro
scripts/          migrate.mjs (schema push), stripe simulation + cutover helpers
db/               Astro DB schema (`config.ts`)
```

## Known gaps / next steps

- Email verification is disabled (`emailAndPassword.requireEmailVerification` off). Add an email provider when you're ready.
- Game panel allocation picking uses `PTERODACTYL_DEFAULT_ALLOCATION_ID` when set; for multi-node, add an allocation picker in `src/lib/pterodactyl.ts`.
- Webhook handler is idempotent (`stripe_event` table) but does not yet retry failed provisioning on its own. A cron/queue worker sweeping `game_server` rows where `status='pending'` and `subscriptionId IS NOT NULL` would close that loop.
- No tests yet. `vitest` plus a deterministic Astro DB fixture/seed flow is the natural next addition, and the HTTP probe used during bring-up is ready to be lifted into a real test suite.
