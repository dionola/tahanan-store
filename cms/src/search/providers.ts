/**
 * Embedding and rerank providers behind one interface (ADR 0010).
 *
 * - local-hash: offline hashed bag-of-words (tests, CI, mock runs). Not semantic.
 * - openai-compatible: OpenAI or Azure OpenAI `/embeddings` via fetch.
 * - bedrock-titan / bedrock-cohere: Bedrock InvokeModel through an injected client; the
 *   AWS SDK is wired in during the real-stuff step (docs/DECISIONS.md D41).
 * - vertex: Vertex AI gemini-embedding-001 over REST with a metadata-server token (GCP).
 * Every chunk stores `version`, and search only compares vectors of the current version.
 */
import { gcpAccessToken } from '../lib/gcpToken'
import { embeddingCost, recordAiCost, rerankCost } from './aiLedger'
import { EMBEDDING_DIM, embedText } from './embedding'
import { awsJson } from './awsRest'
import { vertexEmbeddings } from './vertexEmbeddings'

export type EmbedKind = 'query' | 'document'

export interface EmbeddingProvider {
  /** Stored per chunk; changes whenever vectors stop being comparable. */
  version: string
  /** Cosine similarity above which a vector-only product hit is trusted on its own. */
  strongSimilarity: number
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>
}

export type RerankResult = { index: number; score: number }

export interface Reranker {
  name: string
  rerank(query: string, documents: string[], topN: number): Promise<RerankResult[]>
}

/** Minimal Bedrock surface so adapters are testable without the SDK. */
export interface BedrockClient {
  invokeModel(modelId: string, body: unknown): Promise<unknown>
  rerank(request: unknown): Promise<unknown>
}

export class ProviderConfigError extends Error {}

export const localHash: EmbeddingProvider = {
  version: `local-hash-v1:${EMBEDDING_DIM}`,
  strongSimilarity: Number.POSITIVE_INFINITY, // hash vectors are lexical: never trusted alone
  embed: async (texts) => texts.map(embedText),
}

function checkDims(vectors: number[][], version: string): number[][] {
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_DIM) {
      throw new ProviderConfigError(`${version} returned ${vector.length} dims, expected ${EMBEDDING_DIM}`)
    }
  }
  return vectors
}

function batches<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

type OpenAIConfig = { baseUrl: string; apiKey: string; model: string; authHeader: string }

export function openAICompatible(config: OpenAIConfig, fetcher: typeof fetch = fetch): EmbeddingProvider {
  const version = `openai:${config.model}:${EMBEDDING_DIM}`
  return {
    version,
    strongSimilarity: Number(process.env.EMBEDDING_STRONG_SIMILARITY ?? 0.5),
    async embed(texts) {
      const out: number[][] = []
      for (const batch of batches(texts, 64)) {
        const auth = config.authHeader === 'api-key' ? config.apiKey : `Bearer ${config.apiKey}`
        const response = await fetcher(`${config.baseUrl.replace(/\/$/, '')}/embeddings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', [config.authHeader]: auth },
          body: JSON.stringify({ model: config.model, input: batch, dimensions: EMBEDDING_DIM }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) throw new Error(`embeddings failed: ${response.status}`)
        const body = (await response.json()) as { data: Array<{ index: number; embedding: number[] }> }
        out.push(...[...body.data].sort((a, b) => a.index - b.index).map((row) => row.embedding))
      }
      return checkDims(out, version)
    },
  }
}

export function bedrockTitan(client: BedrockClient, model: string): EmbeddingProvider {
  const version = `bedrock:${model}:${EMBEDDING_DIM}`
  return {
    version,
    strongSimilarity: Number(process.env.EMBEDDING_STRONG_SIMILARITY ?? 0.5),
    async embed(texts) {
      const out: number[][] = []
      for (const text of texts) {
        const body = (await client.invokeModel(model, {
          inputText: text,
          dimensions: EMBEDDING_DIM,
          normalize: true,
        })) as { embedding: number[] }
        out.push(body.embedding)
      }
      return checkDims(out, version)
    },
  }
}

type CohereBody = { embeddings: number[][] | { float: number[][] } }

export function bedrockCohere(client: BedrockClient, model: string): EmbeddingProvider {
  const version = `bedrock:${model}:${EMBEDDING_DIM}`
  return {
    version,
    strongSimilarity: Number(process.env.EMBEDDING_STRONG_SIMILARITY ?? 0.5),
    async embed(texts, kind) {
      const out: number[][] = []
      for (const batch of batches(texts, 96)) {
        const body = (await client.invokeModel(model, {
          texts: batch,
          input_type: kind === 'query' ? 'search_query' : 'search_document',
          truncate: 'END',
        })) as CohereBody
        out.push(...(Array.isArray(body.embeddings) ? body.embeddings : body.embeddings.float))
      }
      return checkDims(out, version)
    },
  }
}

/** Offline reranker for tests and mock runs: share of query tokens found in the document. */
export const overlapReranker: Reranker = {
  name: 'mock-overlap',
  async rerank(query, documents, topN) {
    const words = new Set(query.toLowerCase().split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2))
    return documents
      .map((doc, index) => {
        const text = doc.toLowerCase()
        const hits = [...words].filter((word) => text.includes(word)).length
        return { index, score: words.size ? hits / words.size : 0 }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, topN)
  },
}

type BedrockRerankBody = { results: Array<{ index: number; relevanceScore: number }> }

export function bedrockReranker(client: BedrockClient, modelArn: string): Reranker {
  return {
    name: `bedrock:${modelArn.split('/').pop()}`,
    async rerank(query, documents, topN) {
      const body = (await client.rerank({
        queries: [{ type: 'TEXT', textQuery: { text: query } }],
        sources: documents.map((text) => ({
          type: 'INLINE',
          inlineDocumentSource: { type: 'TEXT', textDocument: { text } },
        })),
        rerankingConfiguration: {
          type: 'BEDROCK_RERANKING_MODEL',
          bedrockRerankingConfiguration: { numberOfResults: topN, modelConfiguration: { modelArn } },
        },
      })) as BedrockRerankBody
      return body.results.map((row) => ({ index: row.index, score: row.relevanceScore }))
    },
  }
}

let bedrockClient: BedrockClient | null = null

/** Set by the AWS wiring (real-stuff step) or by tests. */
export function setBedrockClient(client: BedrockClient | null): void {
  bedrockClient = client
}

/** Real Bedrock Runtime over signed REST (no SDK). Tests can still inject a fake with setBedrockClient. */
const restBedrock: BedrockClient = {
  invokeModel: (modelId, body) =>
    awsJson({
      service: 'bedrock',
      host: `bedrock-runtime.${process.env.AWS_REGION ?? 'ap-southeast-1'}.amazonaws.com`,
      path: `/model/${modelId}/invoke`,
      body,
    }),
  rerank: (request) =>
    awsJson({
      service: 'bedrock',
      host: `bedrock-agent-runtime.${process.env.AWS_REGION ?? 'ap-southeast-1'}.amazonaws.com`,
      path: '/rerank',
      body: request,
    }),
}

function requireBedrock(): BedrockClient {
  return bedrockClient ?? restBedrock
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new ProviderConfigError(`${name} is required for EMBEDDING_PROVIDER=${process.env.EMBEDDING_PROVIDER}`)
  return value
}

function vertex(): EmbeddingProvider {
  return vertexEmbeddings(
    {
      project: required('GCP_PROJECT'),
      location: process.env.EMBEDDING_LOCATION || 'asia-southeast1',
      model: process.env.EMBEDDING_MODEL || 'gemini-embedding-001',
    },
    gcpAccessToken(),
  )
}

/** Adds each paid embedding call to the monthly AI budget. */
function metered(provider: EmbeddingProvider): EmbeddingProvider {
  return {
    ...provider,
    async embed(texts, kind) {
      const vectors = await provider.embed(texts, kind)
      await recordAiCost(kind === 'query' ? 'search' : 'indexing', embeddingCost(texts))
      return vectors
    },
  }
}

function meteredReranker(model: Reranker): Reranker {
  return {
    ...model,
    async rerank(query, documents, topN) {
      const results = await model.rerank(query, documents, topN)
      await recordAiCost('search', rerankCost())
      return results
    },
  }
}

export function embeddingProvider(): EmbeddingProvider {
  const kind = process.env.EMBEDDING_PROVIDER || 'local-hash'
  return kind === 'local-hash' ? localHash : metered(paidProvider(kind))
}

function paidProvider(kind: string): EmbeddingProvider {
  if (kind === 'openai-compatible') {
    return openAICompatible({
      baseUrl: required('EMBEDDING_BASE_URL'),
      apiKey: required('EMBEDDING_API_KEY'),
      model: required('EMBEDDING_MODEL'),
      authHeader: process.env.EMBEDDING_AUTH_HEADER || 'authorization',
    })
  }
  if (kind === 'bedrock-titan') return bedrockTitan(requireBedrock(), required('EMBEDDING_MODEL'))
  if (kind === 'bedrock-cohere') return bedrockCohere(requireBedrock(), required('EMBEDDING_MODEL'))
  if (kind === 'vertex') return vertex()
  throw new ProviderConfigError(`Unknown EMBEDDING_PROVIDER ${kind}`)
}

export function reranker(): Reranker | null {
  const kind = process.env.SEARCH_RERANKER || 'none'
  if (kind === 'none') return null
  if (kind === 'mock') return overlapReranker
  if (kind === 'bedrock') return meteredReranker(bedrockReranker(requireBedrock(), required('RERANK_MODEL_ARN')))
  throw new ProviderConfigError(`Unknown SEARCH_RERANKER ${kind}`)
}

const queryCache = new Map<string, number[]>()
const QUERY_CACHE_MAX = 500

/** Query embeddings are cached in-process: repeat searches cost nothing. */
export async function embedQuery(provider: EmbeddingProvider, text: string): Promise<number[]> {
  const key = `${provider.version}\u0000${text}`
  const cached = queryCache.get(key)
  if (cached) return cached
  const [vector] = await provider.embed([text], 'query')
  if (queryCache.size >= QUERY_CACHE_MAX) queryCache.delete(queryCache.keys().next().value as string)
  queryCache.set(key, vector)
  return vector
}

export function clearQueryCache(): void {
  queryCache.clear()
}
