import type { TokenProvider } from '../lib/gcpToken'
import { EMBEDDING_DIM } from './embedding'
import type { EmbedKind, EmbeddingProvider } from './providers'

/**
 * Vertex AI text embeddings over REST. gemini-embedding-001 is
 * multilingual (Taglish queries) and truncates to EMBEDDING_DIM (1024) via
 * outputDimensionality. Google's samples send one text per predict call, so requests are
 * made one by one with small concurrency.
 * https://cloud.google.com/vertex-ai/generative-ai/docs/model-reference/text-embeddings-api
 */
export type VertexEmbeddingConfig = { project: string; location: string; model: string; concurrency?: number }

const TASK: Record<EmbedKind, string> = { query: 'RETRIEVAL_QUERY', document: 'RETRIEVAL_DOCUMENT' }

export function vertexEmbeddings(config: VertexEmbeddingConfig, token: TokenProvider, fetcher: typeof fetch = fetch): EmbeddingProvider {
  const version = `vertex:${config.model}:${EMBEDDING_DIM}`
  const host = config.location === 'global' ? 'aiplatform.googleapis.com' : `${config.location}-aiplatform.googleapis.com`
  const url = `https://${host}/v1/projects/${config.project}/locations/${config.location}/publishers/google/models/${config.model}:predict`

  async function embedOne(text: string, kind: EmbedKind): Promise<number[]> {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        instances: [{ content: text, task_type: TASK[kind] }],
        parameters: { outputDimensionality: EMBEDDING_DIM, autoTruncate: true },
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`vertex embeddings failed: ${response.status}`)
    const body = (await response.json()) as { predictions: Array<{ embeddings: { values: number[] } }> }
    const values = body.predictions?.[0]?.embeddings?.values ?? []
    if (values.length !== EMBEDDING_DIM) throw new Error(`${version} returned ${values.length} dims, expected ${EMBEDDING_DIM}`)
    return values
  }

  return {
    version,
    strongSimilarity: Number(process.env.EMBEDDING_STRONG_SIMILARITY ?? 0.5),
    async embed(texts, kind) {
      const out: number[][] = new Array(texts.length)
      const width = Math.max(1, config.concurrency ?? 4)
      for (let start = 0; start < texts.length; start += width) {
        const slice = texts.slice(start, start + width)
        const vectors = await Promise.all(slice.map((text) => embedOne(text, kind)))
        vectors.forEach((vector, i) => (out[start + i] = vector))
      }
      return out
    },
  }
}
