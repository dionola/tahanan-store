# Local setup

## Prerequisites

- Node 22 (`nvm use` reads `.nvmrc`)
- pnpm 10 (`corepack enable && corepack prepare pnpm@10.27.0 --activate`)
- PostgreSQL 18 with pgvector (`brew install postgresql@18 pgvector`)
- A Google OAuth web client if you want to test sign-in

## 1. Database

```bash
brew services start postgresql@18
createdb phcommerce_dev
psql -d phcommerce_dev -c 'CREATE EXTENSION IF NOT EXISTS vector;'
```

Payload uses `DATABASE_URL`; the default in `cms/.env.example` points at
`postgresql://user:password@localhost:5432/phcommerce_dev`. On macOS with Homebrew the
current user is usually a superuser, so `postgresql://$USER@localhost:5432/phcommerce_dev`
works.

## 2. Environment

```bash
cp cms/.env.example cms/.env
cp client/.env.example client/.env
```

Generate two independent secrets:

```bash
openssl rand -hex 32   # PAYLOAD_SECRET
openssl rand -hex 32   # CUSTOMER_SESSION_SECRET
```

Set `GOOGLE_CLIENT_ID` in both apps to the same OAuth client ID. Add
`http://localhost:5173` as an authorised JavaScript origin in Google Cloud Console.
Sign-in is optional; the catalog, cart and admin work without it.

## 3. Schema and seed

The first `next dev` starts Payload with schema push enabled in non-production. It creates
the tables from `cms/src/payload.config.ts`.

```bash
pnpm --dir cms dev
# in another terminal
pnpm seed
```

`pnpm seed` is idempotent. On an empty database it creates a 12-product demo catalog.
If an imported catalog already exists (`sourceId` set), it skips the demo products, banner
and settings.

CI and fresh environments use the committed catalog fixture instead of the demo products:

```bash
pnpm --dir cms migrate
pnpm --dir cms import:fixture
pnpm seed
pnpm --dir cms search:index
```

The fixture contains the 897-row v1 catalog, imported as 300 products with their colors as variants
(`cms/src/seed/fixtures/catalog-groups.json`), with its external image URLs and no
customer data. It is the same catalog the search eval is scored against.

To populate the admin dashboard with the v1 order history, run the order importer after
the catalog import. It keeps order totals, dates, items and statuses, but replaces names,
emails, phone numbers and street addresses with anonymized values:

```bash
V1_DATABASE_URL="postgresql://..." pnpm --dir cms import:v1-orders
```

Some v1 image URLs have expired at H&M. Check them with:

```bash
pnpm --dir cms images:check              # report only
pnpm --dir cms images:check --prune --fixture
```

`--prune` removes broken rows from the local database and `--fixture` updates the committed
catalog fixture. Products with no remaining image render the local placeholder.

The seeded owner comes from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Defaults are
`owner@tindahan.ph` / `ChangeMe123!`. Change them before any shared deployment.

## 4. Run

```bash
pnpm dev:cms      # http://localhost:3000/admin
pnpm dev:client   # http://localhost:5173
```

If port 3000 is busy, Next uses another port and prints it. Update
`NEXT_PUBLIC_SERVER_URL` in `cms/.env` and `VITE_CMS_URL` in `client/.env` to match, then
reload both dev servers.

## 5. Tests and builds

```bash
pnpm lint
pnpm typecheck
pnpm --filter client test:coverage
pnpm --filter cms test:coverage
pnpm build:client
pnpm build:cms
```

## 6. Production migrations

Local development uses Payload push mode. Production must use the committed migrations:

```bash
pnpm --dir cms migrate
```

`cms/src/migrations/` contains the initial schema. Generate a new migration after every
schema change and commit both the `.ts` and `.json` files.

## Troubleshooting

- **`Could not find the Next.js package` with Turbopack**: the monorepo root is outside
  `cms/`; `next.config.ts` sets `turbopack.root` to the repo root. Re-run `pnpm install`
  if a previous install was interrupted.
- **Cart cookie is not stored**: the browser must call the CMS with
  `credentials: "include"`; `client/src/lib/cms.ts` does this.
- **Images return 404**: local uploads live in `cms/media/` and are served by
  `/api/media/file/...`. In production the Vercel Blob adapter takes over when
  `BLOB_READ_WRITE_TOKEN` is set.
- **Google button says not configured**: `VITE_GOOGLE_CLIENT_ID` is empty in
  `client/.env` (and the CMS equivalent is empty).
