# Embeddings, hybrid search and reranking

## What it is
- **Embedding:** a model turns text into a list of numbers (here 1,024) so that texts with similar
  *meaning* end up close together. "Something to dry myself after a shower" lands near "bath towel"
  even with no shared words.
- **Hybrid search** combines three retrievers with Reciprocal Rank Fusion:
  - full-text search for exact words;
  - trigram similarity for typos;
  - vector search for meaning.
- **Reranker:** a second model reads the query together with each candidate and scores
  relevance. It's slower than vectors but more accurate, so it's used only on the top ~12 candidates.

## Why it's used here
- Shoppers write in English, Tagalog and Taglish, with typos.
- v1's "embedding" was a hash of the words, so it couldn't match "tuwalya pang ligo" to "bath towel".
- The hard eval cases show the gap. Typos are solved without a model (trigram). Taglish and
  paraphrase are only solved with a real multilingual model.

## Alternatives
| Need | Options |
|---|---|
| Embedding model | Titan Text Embeddings v2, Cohere Embed multilingual, OpenAI text-embedding-3, Gemini embedding, open models (bge-m3, multilingual-e5) |
| Vector store | pgvector (used: already in Postgres), OpenSearch, Pinecone, Azure AI Search, Vertex Vector Search |
| Reranker | Cohere Rerank, Amazon Rerank, Azure AI Search semantic ranker, Vertex ranking API, cross-encoders |

## Work mapping and cloud equivalents
| Concern | AWS | Azure | GCP |
|---|---|---|---|
| Embeddings | Bedrock (Titan, Cohere) | Azure OpenAI embeddings | Vertex embeddings |
| Managed RAG | Bedrock Knowledge Bases | Azure AI Search + "on your data" | Vertex AI Search / RAG Engine |
| Reranking | Bedrock Rerank API | AI Search semantic ranker | Vertex ranking API |

The pattern for internal document search at work is the same:
- store the model version with every vector;
- reindex when you change models;
- measure on *your* users' queries before choosing.

## AIP-C01 domain
- **Foundation-model integration (RAG):** embeddings, chunking, retrieval, reranking.
- **Evaluation:** retrieval metrics such as recall@k and MRR.

## Interview questions
1. **Why store the model version on every chunk?**
   - Vectors from different models aren't comparable; mixing them silently ruins results.
   - With the version stored, search filters to one model, and a reindex can run while the old
     one keeps serving.
2. **Why keep keyword and trigram search if you have embeddings?**
   - Embeddings are weak on exact codes, sizes and rare words, and on short typos.
   - Keyword search is weak on meaning. Fusion gets both, and the eval categories prove each
     part earns its place.
3. **What's the difference between an embedding model and a reranker?**
   - An embedding model encodes the query and documents separately, which is fast and indexable.
   - A reranker reads them together, which is more accurate but runs per candidate.
   - So: retrieve many with vectors, rerank a few.
4. **How would you choose between Titan v2 and a multilingual model?**
   - Reindex with each and run the same eval set, looking at the Taglish and paraphrase categories.
   - Weigh recall against cost: Titan v2 is about $0.02 per million tokens; check the current price
     of the alternative.
5. **What does `input_type` do in Cohere embeddings?**
   - It tells the model whether the text is a query or a document.
   - The two are embedded slightly differently, which improves retrieval.
