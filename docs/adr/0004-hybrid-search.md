# ADR 0004 — Hybrid search in Postgres

**Status:** accepted

## Context

Filipino shoppers mix English and Taglish, misspell product names, and search by material
or use. A vector-only search misses exact product terms; FTS alone misses typos and
semantic equivalents. The agent must use the same search API as the storefront.

## Decision

Use one Postgres search service:

- `tsvector` with the `simple` configuration for lexical search;
- `pg_trgm` on titles for typos;
- pgvector cosine KNN over 1024-dimensional chunks;
- Reciprocal Rank Fusion, keeping candidates seen by at least two methods;
- a query normalizer with a small Taglish synonym map.

Content chunks live in a `search` schema, outside Payload's managed tables. Payload hooks
enqueue re-index jobs; the worker owns chunking and embedding.

## Alternatives considered

- **Vector-only.** Poor for SKUs and exact names, and fragile for short queries.
- **FTS-only.** FTS passes the current exact-word eval and fails on typos and Taglish
  synonyms; hybrid keeps those queries covered.
- **External search service.** Adds an operating dependency and a second consistency
  problem for a demo-scale catalog.

## Consequences

- Search quality is measurable and versioned via `evals/search`.
- The embedding model can change without a schema change; model version is stored per chunk.
- Two-list filtering trades some recall for precision on short queries; the eval set is the
  guardrail.
