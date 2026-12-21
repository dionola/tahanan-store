# Agent eval: provider comparison

Dataset `792d10d9`. Same cases for every provider. `mock` rows come from the scripted test double and say nothing about model quality.

| Provider | Model | Prompt | Judge | RAG behaviour | Grounded | Tool accuracy | p95 ms | ₱ / conversation |
|---|---|---|---|---:|---:|---:|---:|---:|
| mock (mock) | mock | 2026-12-06.1 | heuristic | 0.41 | 0.42 | 0.61 | 75 | 0.0000 |
