---
name: add-tool
description: Add a tool the shopping agent's model can call (Pydantic args, CMS-backed handler, mock double, tests, eval cases). Use when asked to give the agent a new capability such as "let the assistant check X" or "add a tool for Y".
---

# Add an agent tool

The model chooses tools; tools only talk to the CMS. The shopper's identity is **never** a tool
argument: the CMS reads it from the signed `x-chat-identity` header that `CmsClient` sends.

## 1. CMS side (only if the tool needs data the agent API doesn't expose yet)
- Logic in `cms/src/agentApi/service.ts`: take `(payload, identity, input)`, return plain JSON,
  money as integer centavos plus a formatted `price` string, throw `AgentError(message, status)`
  for expected failures.
- Route in `cms/src/agentApi/endpoints.ts` wrapped with `agentEndpoint(...)` (service token +
  identity + error handling come with it), registered in `cms/src/payload.config.ts` under
  `/agent/...`.
- Test in `cms/tests/agentApi.test.ts`: happy path, wrong customer (no data leak), bad input.

## 2. Agent side (`agent/app/agent/tools.py`)
- Args: subclass `Args` (it sets `extra="forbid"`). Bound every field (`min_length`,
  `max_length`, `ge`/`le`, `pattern`), and give each a `description`: the model reads it.
- Handler: `async def my_tool(args: MyArgs, cms: CmsClient) -> ToolOutcome`. Return the CMS
  data, `citations` for anything the answer should link, and `cart_changed`/`handoff` flags.
  Keep it ≤ 5 branches (ruff C901) and well under 100 lines.
- Register in `TOOLS` with a one-line description that says when to use it.
- If shoppers must hear about it, add a rule to `app/agent/prompts.py` and **bump
  `PROMPT_VERSION`** (results are versioned by it).
- Offline double: teach `app/router.py` `classify()` the intent and `app/agent/mock_model.py`
  (`_choose_tool` + a summariser in its table) so CI evals and e2e can exercise it.

## 3. Tests (`agent/tests/agent/`)
- `fake_cms.py`: add the respx route the handler calls.
- `test_tools.py`: args reject unknown fields and out-of-range values; handler returns the
  expected data and citations; a CMS error becomes a tool error, not a crash.
- If the verifier must check new numbers (prices/stock), extend `tests/safety`.

## 4. Evals
Add at least two cases to `evals/tools/dataset.json` (English + Taglish), plus a multi-turn
one if the tool follows another. See the `add-eval-case` skill.

## 5. Gates (all must pass)
```bash
cd agent && uv run ruff check app tests && uv run ruff format --check app tests \
  && uv run mypy --config-file mypy.ini app && uv run pytest --cov=app --cov-fail-under=90
python scripts/check_function_length.py agent/app agent/tests
pnpm --filter cms typecheck && pnpm --filter cms test:coverage   # if the CMS changed
EVAL_GATE=1 pnpm eval:agent                                      # with CMS + agent running
```
Then a row in `docs/DECISIONS.md` if you made a design choice.
