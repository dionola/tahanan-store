import { tokens } from './embedding'
import { modelCost, recordAiCost } from './aiLedger'
import { awsJson } from './awsRest'

/**
 * Query expansion for natural-language product searches ("something to dry myself after a
 * shower"). A small model turns the request into product-type keywords which are appended to
 * the shopper's own words before search, so lexical and vector retrieval both see them.
 *
 * Only runs when QUERY_REWRITE_MODEL is set (a Bedrock model or inference-profile id) and the
 * query has at least MIN_TOKENS words: one or two words are product names or Taglish nouns and
 * the model guesses badly on them ("baso" is a glass, not a lamp base). Gibberish gets NONE, so nonsense queries still return nothing. Any failure or a slow
 * answer falls back to the original query, so search never depends on the model.
 */
export const MIN_TOKENS = 3
const TIMEOUT_MS = 3000
const CACHE_MAX = 500

const SYSTEM =
  "You help shoppers search a home-goods store (furniture, bedding, bath, kitchen and dining, decor, lighting, candles and fragrance, storage, baskets, rugs). Convert the shopper's request into 2 to 6 English product-type keywords, most likely product names first, comma separated. If the request is already a product name, repeat it. If the request is gibberish or has nothing to do with buying home goods, output exactly NONE. Output only the keywords."

export type RewriteFn = (query: string) => Promise<string>

let override: RewriteFn | null = null
const cache = new Map<string, string>()

/** Tests inject a fake instead of calling Bedrock. */
export function setQueryRewriter(fn: RewriteFn | null): void {
  override = fn
  cache.clear()
}

type ConverseBody = {
  output?: { message?: { content?: Array<{ text?: string }> } }
  usage?: { inputTokens?: number; outputTokens?: number }
}

async function bedrockRewrite(query: string, model: string): Promise<string> {
  const body = await awsJson<ConverseBody>({
    service: 'bedrock',
    host: `bedrock-runtime.${process.env.AWS_REGION ?? 'ap-southeast-1'}.amazonaws.com`,
    path: `/model/${model}/converse`,
    body: {
      system: [{ text: SYSTEM }],
      messages: [{ role: 'user', content: [{ text: query }] }],
      inferenceConfig: { maxTokens: 40, temperature: 0 },
    },
  })
  await recordAiCost('search', modelCost(body.usage?.inputTokens ?? 0, body.usage?.outputTokens ?? 0))
  return (body.output?.message?.content ?? []).map((part) => part.text ?? '').join(' ')
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('rewrite timeout')), TIMEOUT_MS)),
  ])
}

/** The query with model keywords appended, or the query unchanged when rewriting is off or fails. */
export async function expandQuery(query: string): Promise<string> {
  const model = process.env.QUERY_REWRITE_MODEL
  if (!override && !model) return query
  if (tokens(query).length < MIN_TOKENS) return query
  const key = query.trim().toLowerCase()
  let keywords = cache.get(key)
  if (keywords === undefined) {
    try {
      keywords = await withTimeout(override ? override(query) : bedrockRewrite(query, model as string))
    } catch {
      return query
    }
    // Keep only plain words: the model output feeds a tsquery and a trigram match.
    keywords = /^\s*none\W*$/i.test(keywords) ? '' : tokens(keywords).join(' ')
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
    cache.set(key, keywords)
  }
  return keywords ? `${query} ${keywords}` : query
}
