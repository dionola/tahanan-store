# Agent eval: provider comparison

Dataset `3eacaa9f`. Same cases for every provider. `mock` rows come from the scripted test double and say nothing about model quality.

| Provider | Model | Prompt | Judge | RAG behaviour | Grounded | Tool accuracy | p95 ms | ₱ / conversation |
|---|---|---|---|---:|---:|---:|---:|---:|
| bedrock | global.amazon.nova-2-lite-v1:0 | 2026-12-21.8 | llm:bedrock:global.amazon.nova-2-lite-v1:0 | 0.97 | 1.00 | 0.94 | 6581 | 0.0337 |
