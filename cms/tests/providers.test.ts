import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type BedrockClient,
  bedrockCohere,
  bedrockReranker,
  bedrockTitan,
  clearQueryCache,
  embeddingProvider,
  embedQuery,
  localHash,
  openAICompatible,
  overlapReranker,
  ProviderConfigError,
  reranker,
  setBedrockClient,
} from '../src/search/providers'

const vec = (seed: number) => Array.from({ length: 1024 }, (_, i) => (i === seed ? 1 : 0))

afterEach(() => {
  for (const key of [
    'EMBEDDING_PROVIDER',
    'EMBEDDING_BASE_URL',
    'EMBEDDING_API_KEY',
    'EMBEDDING_MODEL',
    'EMBEDDING_AUTH_HEADER',
    'SEARCH_RERANKER',
    'RERANK_MODEL_ARN',
  ]) {
    delete process.env[key]
  }
  setBedrockClient(null)
  clearQueryCache()
})

function fakeBedrock(invoke: (model: string, body: unknown) => unknown, rerank?: (r: unknown) => unknown): BedrockClient {
  return {
    invokeModel: async (model, body) => invoke(model, body),
    rerank: async (request) => rerank?.(request),
  }
}

describe('embedding providers', () => {
  it('local hash is offline and never trusted on its own', async () => {
    const [vector] = await localHash.embed(['abaca basket'], 'document')
    expect(vector).toHaveLength(1024)
    expect(localHash.strongSimilarity).toBe(Number.POSITIVE_INFINITY)
  })

  it('openai-compatible batches, keeps order and uses the right auth header', async () => {
    const calls: Array<{ headers: Record<string, string>; body: { input: string[]; dimensions: number } }> = []
    const fetcher = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      calls.push({ headers: init.headers as Record<string, string>, body })
      const data = body.input.map((_: string, i: number) => ({ index: i, embedding: vec(i) })).reverse()
      return new Response(JSON.stringify({ data }))
    }) as unknown as typeof fetch
    const azure = openAICompatible({ baseUrl: 'https://x/openai/v1/', apiKey: 'k', model: 'emb', authHeader: 'api-key' }, fetcher)
    const out = await azure.embed(Array.from({ length: 65 }, (_, i) => `t${i}`), 'document')
    expect(out).toHaveLength(65)
    expect(out[1][1]).toBe(1)
    expect(calls).toHaveLength(2)
    expect(calls[0].headers['api-key']).toBe('k')
    expect(calls[0].body.dimensions).toBe(1024)
    expect(azure.version).toBe('openai:emb:1024')
    const openai = openAICompatible({ baseUrl: 'https://o/v1', apiKey: 'k', model: 'emb', authHeader: 'authorization' }, fetcher)
    await openai.embed(['a'], 'query')
    expect(calls[2].headers.authorization).toBe('Bearer k')
  })

  it('openai-compatible surfaces HTTP errors and wrong dimensions', async () => {
    const failing = (async () => new Response('no', { status: 429 })) as unknown as typeof fetch
    const cfg = { baseUrl: 'https://o', apiKey: 'k', model: 'm', authHeader: 'authorization' }
    await expect(openAICompatible(cfg, failing).embed(['a'], 'query')).rejects.toThrow(/429/)
    const short = (async () =>
      new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 2] }] }))) as unknown as typeof fetch
    await expect(openAICompatible(cfg, short).embed(['a'], 'query')).rejects.toThrow(ProviderConfigError)
  })

  it('bedrock titan sends one text per call with 1024 normalized dims', async () => {
    const bodies: unknown[] = []
    const client = fakeBedrock((model, body) => {
      bodies.push({ model, body })
      return { embedding: vec(0) }
    })
    const titan = bedrockTitan(client, 'amazon.titan-embed-text-v2:0')
    expect(await titan.embed(['a', 'b'], 'document')).toHaveLength(2)
    expect(bodies[0]).toEqual({
      model: 'amazon.titan-embed-text-v2:0',
      body: { inputText: 'a', dimensions: 1024, normalize: true },
    })
  })

  it('bedrock cohere marks queries vs documents and reads both response shapes', async () => {
    const types: string[] = []
    let shape = 0
    const client = fakeBedrock((_model, body) => {
      const b = body as { texts: string[]; input_type: string }
      types.push(b.input_type)
      shape += 1
      const embeddings = b.texts.map((_, i) => vec(i))
      return shape === 1 ? { embeddings } : { embeddings: { float: embeddings } }
    })
    const cohere = bedrockCohere(client, 'cohere.embed-multilingual-v3')
    expect(await cohere.embed(['saan', 'basket'], 'query')).toHaveLength(2)
    expect(await cohere.embed(['doc'], 'document')).toHaveLength(1)
    expect(types).toEqual(['search_query', 'search_document'])
  })
})

describe('rerankers', () => {
  it('mock overlap ranks by shared words', async () => {
    const ranked = await overlapReranker.rerank('return policy days', ['shipping fees', 'returns within 7 days policy'], 1)
    expect(ranked).toEqual([{ index: 1, score: 1 }]) // "return" is found inside "returns"
    expect(await overlapReranker.rerank('a', ['x'], 1)).toEqual([{ index: 0, score: 0 }])
  })

  it('bedrock rerank builds the Rerank request and maps scores', async () => {
    let sent: unknown
    const client = fakeBedrock(
      () => ({}),
      (request) => {
        sent = request
        return { results: [{ index: 1, relevanceScore: 0.9 }] }
      },
    )
    const model = bedrockReranker(client, 'arn:aws:bedrock:ap-southeast-1::foundation-model/cohere.rerank-v3-5:0')
    expect(model.name).toBe('bedrock:cohere.rerank-v3-5:0')
    expect(await model.rerank('q', ['a', 'b'], 1)).toEqual([{ index: 1, score: 0.9 }])
    expect(sent).toMatchObject({
      queries: [{ type: 'TEXT', textQuery: { text: 'q' } }],
      rerankingConfiguration: { bedrockRerankingConfiguration: { numberOfResults: 1 } },
    })
  })
})

describe('factory and query cache', () => {
  it('defaults to local hash and no reranker', () => {
    expect(embeddingProvider()).toBe(localHash)
    expect(reranker()).toBeNull()
    process.env.SEARCH_RERANKER = 'mock'
    expect(reranker()).toBe(overlapReranker)
  })

  it('builds configured providers and explains what is missing', () => {
    process.env.EMBEDDING_PROVIDER = 'openai-compatible'
    expect(() => embeddingProvider()).toThrow(/EMBEDDING_BASE_URL/)
    Object.assign(process.env, { EMBEDDING_BASE_URL: 'https://o', EMBEDDING_API_KEY: 'k', EMBEDDING_MODEL: 'm' })
    expect(embeddingProvider().version).toBe('openai:m:1024')
    process.env.EMBEDDING_PROVIDER = 'bedrock-titan'
    // no injected client: the real signed-REST Bedrock client is used lazily
    expect(embeddingProvider().version).toBe('bedrock:m:1024')
    setBedrockClient(fakeBedrock(() => ({})))
    expect(embeddingProvider().version).toBe('bedrock:m:1024')
    process.env.EMBEDDING_PROVIDER = 'bedrock-cohere'
    expect(embeddingProvider().version).toBe('bedrock:m:1024')
    process.env.EMBEDDING_PROVIDER = 'nope'
    expect(() => embeddingProvider()).toThrow(/Unknown/)
    process.env.SEARCH_RERANKER = 'bedrock'
    expect(() => reranker()).toThrow(/RERANK_MODEL_ARN/)
    process.env.RERANK_MODEL_ARN = 'arn:x/model'
    expect(reranker()?.name).toBe('bedrock:model')
    process.env.SEARCH_RERANKER = 'other'
    expect(() => reranker()).toThrow(/Unknown/)
  })

  it('caches query embeddings per model and evicts the oldest', async () => {
    const embed = vi.fn(async (texts: string[]) => texts.map(() => vec(0)))
    const provider = { version: 'p', strongSimilarity: 0.5, embed }
    await embedQuery(provider, 'mug')
    await embedQuery(provider, 'mug')
    expect(embed).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 500; i += 1) await embedQuery(provider, `q${i}`)
    await embedQuery(provider, 'mug')
    expect(embed).toHaveBeenCalledTimes(502)
  })
})
