# Storefront (client)

React 19 + TypeScript + Vite single-page storefront for Tahanan. It talks to the CMS REST API
(`VITE_CMS_URL`) and the agent's streaming chat endpoint (`VITE_AGENT_URL`).

- Pages: home, catalog and search, product detail, cart, checkout, order tracking, wishlist, FAQ, shipping, returns, about, contact.
- Chat widget with product cards, order cards and confirmation prompts (`src/components/chat`).
- Tailwind CSS 4 and Radix UI. Money is integer centavos, formatted in `src/lib/currency.ts`.

## Run

```bash
cp .env.example .env     # set VITE_CMS_URL (and optionally VITE_AGENT_URL)
pnpm dev                 # from the repo root: pnpm dev:client
pnpm test && pnpm typecheck && pnpm lint
```

`VITE_DEMO_MODE=true` enables the demo sign-in button when Google sign-in is not configured.
It is for the public demo build only.
