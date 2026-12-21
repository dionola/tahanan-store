# ADR 0010: Real embeddings behind one interface, per-chunk model version, optional reranker

**Status:** accepted (2026-12-06)

## Context
- **Audit #1/#13:** the "Titan" mode only relabelled hash vectors, RAG retrieval was lexical, the
  trigram index covered the wrong column, and hybrid search dropped anything only one retriever found.
- **Prompt (E):**
  - real embeddings through the provider interface;
  - Titan Text Embeddings v2 compared with a multilingual model on English and Taglish, with the
    default picked by eval;
  - model version per chunk and a reindex;
  - a reranker behind a flag;
  - hard cases where full-text search (FTS) alone fails.

## Decision
- **Interface** (`cms/src/search/providers.ts`): `EmbeddingProvider { version, strongSimilarity, embed(texts, 'query'|'document') }`.

  | Provider | `EMBEDDING_PROVIDER` | Notes |
  |---|---|---|
  | Local hash (offline mock) | `local-hash` (default) | Lexical, never trusted alone |
  | OpenAI / Azure OpenAI | `openai-compatible` | `fetch`, `dimensions: 1024`, `api-key` or bearer auth |
  | Bedrock Titan v2 | `bedrock-titan` | `{inputText, dimensions: 1024, normalize: true}` |
  | Bedrock Cohere multilingual | `bedrock-cohere` | `input_type` `search_query` / `search_document`, batches of 96 |
  | Vertex | Phase 13 | — |

- **All vectors are 1024 dimensions,** so the existing `vector(1024)` column and HNSW index stay.
- **Each chunk stores `model_version`.** Every vector query filters on the current version,
  so a half-finished reindex never mixes models. `pnpm --dir cms search:reindex -- --prune`
  deletes old-model chunks after a full reindex.
- **Query embeddings are cached in-process** (500 entries per model).
- **Strong vector hits:**
  - With a real model, a product whose cosine similarity is ≥ `EMBEDDING_STRONG_SIMILARITY`
    (0.5) is kept even if only the vector retriever found it, or no query word appears in it.
    That's what paraphrase and Tagalog queries need.
  - The hash provider never qualifies.
- **Trigram:**
  - Ranks by `word_similarity(query, title)`; a hit ≥ 0.6 is kept even if only trigram found it (D49).
  - New GIN index on `coalesce(title, '')`.
  - The query uses `title % $1`, which can use the index, with
    `pg_trgm.similarity_threshold = 0.1` set per pooled connection.
- **Reranker** (`SEARCH_RERANKER=none|mock|bedrock`):
  - Applies to policy/FAQ retrieval: 12 vector candidates are reranked down to top-K, and the
    reranker's relevance score becomes the RAG confidence.
  - Bedrock uses the Agent Runtime `Rerank` API (Cohere Rerank 3.5 / Amazon Rerank via `RERANK_MODEL_ARN`).
- **Eval categories:**
  - `core` (70), `typo` (8), `taglish` (8) and `paraphrase` (8).
  - CI floors: core ≥ 0.95 and typo ≥ 0.75 recall@5 (hybrid).
  - `taglish` and `paraphrase` are reported but not gated; they need a real model.
  - Results record which embedding model and reranker answered.

## Not decided yet: the default embedding model
The prompt asks to pick Titan v2 vs a multilingual model **by eval**. That needs real calls, so
it's in the real-stuff step: reindex with each model, run `pnpm eval:search`, and compare
`taglish` and `paraphrase` recall. Until then the AWS default is unset.

## Alternatives considered
- **Embeddings via the agent's provider layer:** one place for model calls. But every storefront
  search would hop to the agent and wait out its cold starts.
- **pgvector halfvec / smaller dims:** cheaper storage, but 1024 dims × ~1k chunks is tiny.
- **Rerank every product search:** extra latency and cost on the busiest endpoint, for small gains
  once embeddings are real.

## Consequences
- The AWS SDK isn't installed yet (D41): `bedrock-*` throws a clear config error until it's wired.
- Changing the model needs a reindex. Search keeps working on the old version until the new
  one is the configured one.
