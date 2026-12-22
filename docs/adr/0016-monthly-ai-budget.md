# ADR 0016: A monthly AI budget the store owner controls

**Status:** accepted (2026-12-22)

## Context
The store already had a daily dollar cap on the assistant, a daily count of AI searches, and an AWS
Budgets action. None of them answers the owner's question: "how much can AI cost me this month?"
AWS cost data also arrives hours late, so it cannot stop a busy afternoon.

## Decisions
- **One ledger, in dollars.** `ai_budget.usage_monthly` holds calls and cost per month and feature.
  Search and product indexing (CMS) and the assistant (agent) each add the cost of every paid call.
- **One limit.** `ai_budget.settings` holds the owner's limit, set on the admin dashboard. Until one is
  saved, `AI_MONTHLY_BUDGET_USD` applies ($3.00). `0` turns AI off. The agent's database role can read
  the limit but not change it.
- **What happens at the limit.** The assistant says it is resting until next month. Search matches words
  and typos only. Browsing, cart and checkout never depend on AI. Raising the limit works at once.
- **Fail closed.** If the ledger cannot be read, paid calls do not run.
- **Indexing is counted, not blocked.** Only staff can trigger it, it costs a fraction of a cent, and
  blocking it would leave new products out of search.

## Consequences
- The check runs before a chat turn or a search, so requests already running still finish. The total can
  end slightly over the limit.
- Costs are estimates: Bedrock token counts times list prices, a high guess for embedding tokens, and an
  estimate of guardrail units. A model call that fails halfway is billed by AWS but not counted here.
  The AWS Budgets action therefore stays as the outer guard.
- The CMS migration must run before the new agent is deployed, so the CMS owns the tables.
- Changing the model means changing `LLM_PRICE_*` too.
