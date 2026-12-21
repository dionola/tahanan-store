# ADR 0008: Model-chosen tools, signed chat identity and an internal agent API

**Status:** accepted (2026-12-06). Supersedes ADR 0005.

## Context
The v1 agent ran a keyword router and template answers. The build prompt
asks for a LangGraph loop where **the model chooses the tools**, 10 tools with strict
arguments, identity injected server-side, per-user memory in Postgres, budgets, and real
token streaming with citations first. The router may survive only as a test double.

Two security questions follow once a model can call tools that read carts and orders:
1. **Whose cart and orders?** The model must never be able to pick a customer or cart id.
2. **Who may call those CMS endpoints?** Not the public internet.

## Decision
**Graph.** `start_turn → model ⇄ tools → END`, plus an `over_budget` node.
- The model gets all 10 tool specs on every call and decides which, if any, to call.
- Tool arguments are Pydantic models with `extra="forbid"`. Bad arguments become a tool error the
  model can read and recover from; they never crash the turn.
- Budgets come from config: model calls per turn, tokens per turn, turns per thread, and a
  history window.
  - When a turn runs out, dangling tool calls get a "skipped" result before the turn stops.
    Providers reject a history with unanswered tool calls.

**Identity.**
- When chat starts, the storefront calls `POST /api/store/chat/session` with its cookies.
- The CMS ensures the shopper has a cart and signs an HS256 JWT with `CHAT_IDENTITY_SECRET`. Claims:
  - `sid`: session;
  - `ch`: channel;
  - `cid`: customer, if signed in;
  - `cart`;
  - `ext`: Meta id;
  - expiry: 2 h.
- The browser sends this token to the agent. The agent verifies it, uses it to pick the
  memory thread, and forwards it unchanged to the CMS.
- **The model never sees the token or chooses identity.**

**Internal API.**
- `/api/agent/*` covers product detail with live availability, the cart, add to cart, checkout
  link, delivery quote, the shopper's own orders and handoff.
- It requires both the service token (`AGENT_SERVICE_TOKEN`, compared in constant time) **and**
  a valid identity, then acts only for that identity.
- Search and FAQ use the existing public `/api/store/search` and `/api/store/rag`.

**Memory.**
- LangGraph's `AsyncPostgresSaver` in schema `agent` of the app database.
- Thread = channel + (Meta id | customer id | session id).
- Pool: `min_size=0`, `max_size=2`, idle 30 s, so a scale-to-zero database can pause.
- Without `DATABASE_URL` (unit tests) it uses `InMemorySaver`.

**Streaming.**
- Nodes write events through LangGraph's custom stream writer.
- `/chat` sends SSE `citations` before any answer text, plus `delta`, `tool` (progress) and
  `done` events. `done` carries `cartChanged`, `handoff`, `tools` and `stop`.
- `/chat/sync` returns the same turn as JSON; the Meta worker and the evals use it.

## Alternatives considered
- **Session id from the browser (v1):** anyone could reuse another session's memory; there's no tie to a cart.
- **Agent reads Payload's DB directly:** duplicates commerce rules (stock reservations,
  centavos); a second writer to carts.
- **Customer cookie forwarded to the agent:** leaks a full-power session cookie to another service
  and to a different origin.
- **LangChain `create_react_agent`:** works, but our provider layer (ADR 0007) isn't a
  LangChain chat model; a 4-node graph is small and fully visible.

## Consequences
- Two new shared secrets (CMS + agent); both must be in each target's secret store.
- Messenger/IG carts are guest carts keyed by a hash of channel + Meta id; checkout uses a
  30-minute signed claim link that sets the cart cookie in the shopper's browser.
- Mock runs use a keyword-router *fake model* (`app/agent/mock_model.py`). The wiring is real,
  but mock eval numbers say nothing about model quality.
