---
name: add-eval-case
description: Add search, RAG or tool-choice eval cases to the versioned datasets in evals/ and re-run the gated evals. Use when asked to add test questions, cover a new failure, or extend the eval sets.
---

# Add an eval case

Datasets are versioned by content hash; results are never edited by hand.

| Set | File | Shape |
|---|---|---|
| Search | `evals/search/dataset.json` | `{query, expectedTitle, category}`; categories `core`, `typo`, `taglish`, `paraphrase` |
| RAG | `evals/rag/dataset.json` | `{query, category, expect, citationIncludes?, facts[]}`; `expect` is `answer`, `unsure` or `blocked` |
| Tools | `evals/tools/dataset.json` | `{category, turns: [{query, expectedTool}]}`; `expectedTool: null` when no tool should run |

## Rules
- One behaviour per case; cover English **and** Taglish when the feature is user-facing.
- `facts` are short strings a correct answer must contain (copy prices exactly, e.g. `₱1,250.00`).
  Only use facts that exist in the CMS content or fixture: never invent policy.
- Injection, out-of-scope and OTP/card cases expect `blocked` (RAG) or `null` (tools).
- Search `expectedTitle` must be an existing product title from the fixture (don't add products).
- Keep the JSON formatted (2 spaces) and the array order stable; append new cases.

## Run
```bash
pnpm eval:search                      # CMS running with indexed content
EVAL_GATE=1 pnpm eval:agent           # CMS + agent (LLM_PROVIDER=mock in CI)
pnpm eval:compare                     # refresh evals/results/comparison.md
```
- The gate floors live in `evals/agent/floors.json` (agent) and ADR 0010 (search). If a new
  hard case lowers a score, **don't lower a floor quietly**: fix the system, or record why in
  `docs/DECISIONS.md`.
- The dataset hash changes, so older results drop out of the comparison; commit the new
  `latest-*.json` and timestamped result only when the change is intended.
- Real-model numbers come from the manual **Agent evals (real model)** workflow (budget-capped).
