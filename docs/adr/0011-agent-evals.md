# ADR 0011: Agent evals: real tool calls, a groundedness judge, cost and latency, versioned results

**Status:** accepted (2026-12-06)

## Context
- **Audit #14:** 8 RAG and 20 tool cases. "Groundedness" meant "the answer is non-empty and a
  page was cited". Tool accuracy came from the keyword router, not the agent.
- **Prompt (F):**
  - ≥30 RAG and ≥30 tool cases (English and Taglish, injection, out-of-scope, multi-turn);
  - an LLM judge for groundedness;
  - tool accuracy from real calls;
  - p95 latency and ₱ per conversation;
  - results versioned by provider, model, prompt and dataset;
  - a cross-provider table;
  - mock gates on every PR and a manual real-model workflow with a budget cap.

## Decision
- **Runner in Python** (`agent/app/evals/`, `pnpm eval:agent`), so the judge reuses the agent's
  provider layer and the price/stock verifier. The old `evals/agent/run.mjs` is gone.
- **Datasets:**
  - `evals/rag/dataset.json`: 32 cases in the categories `en`, `taglish`, `paraphrase`,
    `out_of_scope` and `injection`. Each case expects `answer` (with citation and facts),
    `unsure` (no citation, not blocked) or `blocked`.
  - `evals/tools/dataset.json`: 32 conversations, 36 turns, including 4 multi-turn
    conversations that share one session.
- **Every case gets a fresh chat identity** from the CMS, so memory never leaks between cases.
- **Evidence:** the agent returns this turn's tool results in `evidence` and token `usage` in
  `done`. `evidence` goes only to trusted callers (service token); browsers never get it.
- **Judges** (`JUDGE_PROVIDER`):
  - `heuristic` (default, offline, free): each sentence must pass the price/stock verifier
    against the evidence, and the expected facts must appear.
  - Any provider name (`bedrock`, `azure_openai`, `openai`, `mock`): an LLM grades the answer
    against the evidence and returns JSON. Judge failures count as "not scored", not "wrong".
- **Cost and latency:**
  - p50/p95 per turn, measured from the client.
  - ₱ per conversation = summed `usage.costUsd` × `EVAL_USD_PHP` (default 58, set it from a
    current rate).
- **Budget:** the runner stops starting cases once `EVAL_BUDGET_USD` is spent and marks the
  result `partial`. The agent's own daily budget is a second cap.
- **Result files** are named `agent-<provider>-<model>-p<prompt>-d<dataset hash>-<time>.json`.
  `pnpm eval:compare` writes `evals/results/comparison.md` from the newest result per model
  for the current dataset.
- **Gates:**
  - On every PR, the mock run must stay at or above `evals/agent/floors.json`. Those floors sit
    just under the mock baseline, so they catch regressions in the graph, tools and CMS API;
    they say nothing about model quality.
  - Real-model runs happen only in `.github/workflows/evals-real.yml`: manual, behind the
    `real-evals` environment (add required reviewers), AWS through OIDC, budget input.

## Alternatives considered
- **Ragas / DeepEval / promptfoo:** mature metrics, but each adds a dependency tree and
  framework vocabulary. Our metrics are small and specific (₱ figures, Taglish). Worth adding if
  the suite grows.
- **Langfuse datasets and experiments:** lands with Phase 7 tracing; results can be pushed there
  later.
- **Bedrock model evaluation jobs:** AWS-only, so they can't produce the cross-provider table.

## Consequences
- Mock numbers are low on purpose: the mock is a keyword router (for example, "cart" →
  get_cart isn't wired). They're labelled `mock` everywhere.
- Real numbers need the manual workflow, plus accounts and keys: the real-stuff step.
