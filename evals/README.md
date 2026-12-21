# Evals

Versioned datasets and runners. Results are committed so improvements are visible.

## Search

- Dataset: `search/dataset.json`, 94 queries in four categories: core 70, typo 8, Taglish 8,
  paraphrase 8.
- Runner: `pnpm eval:search` (needs the CMS and indexed content).
- Output: `results/latest-search.json` plus a timestamped copy, recording the embedding model
  and reranker.
- Metrics: recall@5, MRR and top-1, per mode (hybrid vs FTS-only) and per category.
- CI floors: hybrid core ≥ 0.95, typo ≥ 0.75 (ADR 0010).
- Numbers so far use the offline hash embedding (**mock**); see the README table.

## Agent

- Datasets:
  - `rag/dataset.json`: 32 cases. `expect` is `answer` (citation plus facts), `unsure` or
    `blocked`.
  - `tools/dataset.json`: 32 conversations, 36 turns.
- Runner: `pnpm eval:agent` (Python, `agent/app/evals`).
  - Env: `AGENT_URL`, `CMS_URL`, `AGENT_SERVICE_TOKEN`, `JUDGE_PROVIDER` / `JUDGE_MODEL`,
    `EVAL_BUDGET_USD` (default 2), `EVAL_USD_PHP` (default 58), `EVAL_GATE=1`.
- Output: `results/agent-<provider>-<model>-p<prompt>-d<dataset>-<time>.json` and
  `results/latest-agent.json`.
- Comparison: `pnpm eval:compare` → `results/comparison.md`.
- Real models: run the **Agent evals (real model, manual)** workflow. Commit the result files you
  want to keep.

### Adding a case
- RAG: add `{query, category, expect, citationIncludes?, facts[]}`. Facts are short strings
  that must appear in a correct answer.
- Tools: add `{category, turns: [{query, expectedTool}]}`. Use `null` when no tool should be
  called.
- The dataset hash changes, so older results drop out of the comparison table. That's intended:
  they aren't comparable.
