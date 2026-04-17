# Ferrix — Minecraft hosting on Astro + Pterodactyl + Stripe

Astro SSR site that sells Minecraft hosting. Signup and billing run through Stripe; game server provisioning and suspension run through the Pterodactyl Application API. Auth is Better Auth on Postgres via Drizzle.

## Stack

- **Astro 6** (`output: 'server'`, `@astrojs/node` standalone)
- **Better Auth** (email + password, role on `user`, session cookies)
- **Drizzle ORM + Postgres 16**
- **Stripe** Checkout + webhooks
- **Pterodactyl** Application API client (`src/lib/pterodactyl.ts`)
- **Docker / Compose** for parity and deploy

## Prerequisites

- Node **22.12+** (pinned via `.nvmrc`, `.node-version`, and `mise.toml`)
- Docker + Docker Compose
- A running Pterodactyl panel (optional for local dev; provisioning will no-op without it)
- A Stripe test account (optional for local dev; `/api/checkout` will 500 without keys)

## First-time setup

```bash
# 1. Install deps
npm install

# 2. Configure env
cp .env.example .env
# edit .env — at minimum set BETTER_AUTH_SECRET (>=32 chars)

# 3. Start Postgres
docker compose up -d db

# 4. Create tables (waits for Postgres to finish initializing)
npm run db:migrate

# 5. Run dev server
npm run dev   # http://localhost:4321
```

After registering your first account, promote it to admin:

```bash
npm run admin:promote -- you@example.com
```

## Running everything in Docker

```bash
docker compose up --build
```

The `web` container runs `scripts/migrate.mjs` on boot before starting Astro, so migrations are applied automatically.

## Stripe webhook for local dev

```bash
stripe listen --forward-to localhost:4321/api/stripe/webhook
# copy whsec_... into STRIPE_WEBHOOK_SECRET in .env and restart dev
```

## Useful scripts

| Command                    | What it does                                                         |
| :------------------------- | :------------------------------------------------------------------- |
| `npm run dev`              | Astro dev server on 4321                                             |
| `npm run build`            | Production SSR build into `./dist/`                                  |
| `npm run db:generate`      | Generate a new Drizzle migration from `src/db/schema.ts`             |
| `npm run db:migrate`       | Apply migrations (auto-retries until Postgres is ready)              |
| `npm run db:studio`        | Drizzle Studio                                                       |
| `npm run admin:promote -- <email>` | Flip a user's role to `admin`                                |
| `npm run admin:demote -- <email>`  | Flip a user's role back to `customer`                        |
| `npm run admin:list`       | List all admins                                                      |
| `npm run stripe:simulate -- --email <addr> [--plan <slug>] [--panel-id <num>]` | Dev-only: simulate a successful Stripe checkout without real keys |

## Project map

```
src/
  db/              Drizzle schema, pool config, client
  lib/             auth, pterodactyl, stripe, plans, audit helpers
  services/       provision.ts  (Stripe status → Pterodactyl server lifecycle)
  pages/
    api/
      auth/[...all].ts     Better Auth handler
      checkout.ts          Creates Stripe Checkout session
      stripe/webhook.ts    Fulfils checkout, syncs on sub updates
      admin/game-server/   suspend + unsuspend (role-gated)
      health.ts            Docker healthcheck
    admin/       Admin dashboard (users + servers)
    dashboard/   Customer dashboard
    pricing.astro, login.astro, register.astro, index.astro
scripts/          migrate.mjs (with retry), promote-admin.mjs
drizzle/          Generated SQL migrations
```

## Known gaps / next steps

- Email verification is disabled (`emailAndPassword.requireEmailVerification` off). Add an email provider when you're ready.
- Pterodactyl allocation picking uses `PTERODACTYL_DEFAULT_ALLOCATION_ID` when set; for multi-node, add an allocation picker in `src/lib/pterodactyl.ts`.
- Webhook handler is idempotent (`stripe_event` table) but does not yet retry failed provisioning on its own. A cron/queue worker sweeping `game_server` rows where `status='pending'` and `subscriptionId IS NOT NULL` would close that loop.
- No tests yet. `vitest` + a Postgres testcontainer is the natural next addition, and the HTTP probe used during bring-up is ready to be lifted into a real test suite.
