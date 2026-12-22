import type { Payload } from 'payload'

import { queryColors, variantHasColor } from '../lib/colors'
import { searchPool } from './db'
import { tokens } from './embedding'
import { reserveAiSearch, usesPaidModels } from './aiBudget'
import { withinMonthlyBudget } from './aiLedger'
import { embeddingProvider, embedQuery, reranker } from './providers'
import { expandQuery } from './rewrite'
import { queryChunkVectors, isS3VectorsEnabled } from './s3vectors'

const SYNONYMS: Record<string, string[]> = {
  baso: ['mug', 'cup'],
  plato: ['plate', 'bowl'],
  regalo: ['gift', 'present'],
  pangregalo: ['gift', 'present'],
  mura: ['sulit', 'affordable', 'budget'],
  sulit: ['value', 'affordable'],
  matibay: ['matibay', 'durable', 'quality'],
  malambot: ['soft'],
  basket: ['basket', 'bayong'],
  bayong: ['bayong', 'basket'],
  ilaw: ['lamp', 'light'],
  kandila: ['candle'],
  upuan: ['stool', 'chair'],
  telang: ['linen', 'blanket'],
  kumot: ['blanket', 'throw'],
  pinggan: ['plate', 'bowl'],
  kutsara: ['utensil'],
  kutson: ['mat'],
  sampaguita: ['sampaguita', 'candle'],
  hikaw: ['earrings'],
  gift: ['regalo', 'present'],
  kape: ['mug', 'cup'],
  tasa: ['mug', 'cup'],
  mesa: ['table', 'placemat'],
  dekorasyon: ['decor', 'home'],
  probinsya: ['provincial', 'province'],
  araw: ['days'],
  tagal: ['days', 'long'],
  kobre: ['duvet', 'cover'],
  kama: ['bed', 'duvet'],
  mantel: ['tablecloth'],
  salamin: ['mirror'],
  kwadro: ['frame'],
  plorera: ['vase'],
  twalya: ['towel'],
  punda: ['pillowcase'],
  tuwalya: ['towel', 'bath'],
  ligo: ['bath', 'shower'],
  alak: ['wine', 'glass'],
  lalagyan: ['storage', 'basket', 'holder', 'box'],
  laruan: ['toy', 'toys'],
  sabitan: ['hook', 'hanger', 'rack'],
  kahoy: ['wood', 'wooden'],
  pabango: ['fragrance', 'scent', 'spray', 'diffuser'],
  kwarto: ['room', 'bedroom'],
  silid: ['room', 'bedroom'],
  alahas: ['jewelry', 'jewellery'],
  unan: ['pillow', 'cushion'],
  lampara: ['lamp', 'light'],
  tela: ['fabric', 'linen'],
  kurtina: ['curtain'],
  aparador: ['cabinet', 'shelf'],
  estante: ['shelf', 'rack'],
  basurahan: ['bin', 'trash'],
  walis: ['broom', 'brush'],
  kaldero: ['pot'],
  halaman: ['plant', 'pot'],
  tuwalyang: ['towel'],
}

// Common misspellings and transpositions seen in storefront queries.
const SIGNAL_STOPWORDS = new Set([
  'not',
  'product',
  'products',
  'item',
  'items',
  'thing',
  'things',
  'something',
  'anything',
  'please',
  'want',
  'need',
  'looking',
  'place',
  'keep',
  'protect',
  'myself',
  'after',
  'where',
  'put',
  'make',
])

const TYPO_CORRECTIONS: Record<string, string[]> = {
  vace: ['vase'],
  vaes: ['vase'],
  lmap: ['lamp'],
  lampp: ['lamp'],
  mugg: ['mug'],
  towell: ['towel'],
  blankett: ['blanket'],
  pilllow: ['pillow'],
  curtian: ['curtain'],
}

export function normalizeQuery(query: string): string {
  const base = tokens(query)
  const expanded = base.flatMap((token) => [
    token,
    ...(TYPO_CORRECTIONS[token] ?? []),
    ...(SYNONYMS[token] ?? []),
  ])
  return [...new Set(expanded)].join(' ')
}

function ftsQuery(normalized: string): string {
  return tokens(normalized)
    .map((token) => `${token}:*`)
    .join(' | ')
}

type Ranked = { source_id: number; rank: number }

async function ftsResults(normalized: string): Promise<Ranked[]> {
  if (!normalized) return []
  const result = await searchPool().query<Ranked>(
    `SELECT source_id,
            row_number() OVER (
              ORDER BY ts_rank_cd(
                to_tsvector('simple', coalesce(title, '') || ' ' || text),
                to_tsquery('simple', $1)
              ) DESC
            )::int AS rank
       FROM search.content_chunks
      WHERE source_type = 'product'
        AND to_tsvector('simple', coalesce(title, '') || ' ' || text) @@ to_tsquery('simple', $1)
      LIMIT 50`,
    [ftsQuery(normalized)],
  )
  return result.rows
}

type TrigramRanked = Ranked & { wordSimilarity: number }

/**
 * Typo-tolerant title matches: `%` compares the whole title, word_similarity its closest
 * word, so "cushon" also finds "Tasseled Cushion Cover".
 */
async function trigramResults(normalized: string): Promise<TrigramRanked[]> {
  if (!normalized) return []
  const result = await searchPool().query<TrigramRanked>(
    `SELECT source_id,
            row_number() OVER (ORDER BY word_similarity($1, coalesce(title, '')) DESC)::int AS rank,
            word_similarity($1, coalesce(title, '')) AS "wordSimilarity"
       FROM search.content_chunks
      WHERE source_type = 'product'
        AND (coalesce(title, '') % $1 OR word_similarity($1, coalesce(title, '')) >= ${STRONG_WORD_SIMILARITY})
      ORDER BY rank
      LIMIT 50`,
    [normalized],
  )
  return result.rows.map((row) => ({ ...row, wordSimilarity: Number(row.wordSimilarity) }))
}

/** A typo this close to a title ("nightstnd" → "Metal Nightstand") is trusted on its own. */
export const STRONG_WORD_SIMILARITY = 0.55

type VectorRanked = Ranked & { similarity: number }

/** Vector candidates from the *current* embedding model only. */
async function vectorResults(query: string): Promise<VectorRanked[]> {
  if (!query) return []
  const provider = embeddingProvider()
  if (isS3VectorsEnabled()) return s3ProductResults(await embedQuery(provider, query), provider.version)
  const vector = `[${(await embedQuery(provider, query)).join(',')}]`
  const result = await searchPool().query<VectorRanked>(
    `SELECT source_id,
            row_number() OVER (ORDER BY embedding <=> $1::vector)::int AS rank,
            1 - (embedding <=> $1::vector) AS similarity
       FROM search.content_chunks
      WHERE source_type = 'product'
        AND model_version = $2
        AND embedding IS NOT NULL
        AND 1 - (embedding <=> $1::vector) > 0.1
      LIMIT 50`,
    [vector, provider.version],
  )
  return result.rows.map((row) => ({ ...row, similarity: Number(row.similarity) }))
}

/** Same candidates as above, answered by the S3 Vectors index; one entry per product (best chunk). */
async function s3ProductResults(queryVector: number[], version: string): Promise<VectorRanked[]> {
  const hits = await queryChunkVectors(queryVector, { sourceTypes: ['product'], version, topK: 50 })
  const best = new Map<number, number>()
  for (const hit of hits) if (hit.similarity > 0.1) best.set(hit.sourceId, Math.max(best.get(hit.sourceId) ?? 0, hit.similarity))
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([source_id, similarity], i) => ({ source_id, rank: i + 1, similarity }))
}

/** Products a real embedding model is confident about, even with no shared words. */
function strongVectorHits(vector: VectorRanked[]): Set<number> {
  const threshold = embeddingProvider().strongSimilarity
  return new Set(vector.filter((row) => row.similarity >= threshold).map((row) => row.source_id))
}

export function fuse(lists: Ranked[][], k = 60): Map<number, number> {
  const scores = new Map<number, number>()
  for (const list of lists) {
    for (const entry of list) {
      scores.set(entry.source_id, (scores.get(entry.source_id) ?? 0) + 1 / (k + entry.rank))
    }
  }
  return scores
}

export type RagHit = {
  sourceType: string
  sourceId: number
  title: string
  url: string
  text: string
  score: number
}

const RAG_CANDIDATES = 12

export async function ragSearch(query: string, topK = 4): Promise<RagHit[]> {
  const normalized = normalizeQuery(query)
  if (!normalized) return []
  if (usesPaidModels() && !(await withinMonthlyBudget())) return []
  const provider = embeddingProvider()
  // Real models embed the shopper's own words; the lexical hash needs the normalized form.
  const text = provider.version.startsWith('local-hash') ? normalized : query
  const queryVector = await embedQuery(provider, text)
  const vector = `[${queryVector.join(',')}]`
  if (isS3VectorsEnabled()) return rerankHits(query, await s3RagHits(queryVector, provider.version), topK)
  const result = await searchPool().query<{
    source_type: string
    source_id: number
    title: string
    url: string
    text: string
    score: number
  }>(
    `SELECT source_type, source_id, title, url, text,
            1 - (embedding <=> $1::vector) AS score
       FROM search.content_chunks
      WHERE source_type IN ('faq', 'policy', 'page')
        AND model_version = $3
        AND embedding IS NOT NULL
      ORDER BY embedding <=> $1::vector
      LIMIT $2`,
    [vector, RAG_CANDIDATES, provider.version],
  )
  const hits = result.rows.map((row) => ({
    sourceType: row.source_type,
    sourceId: row.source_id,
    title: row.title,
    url: row.url,
    text: row.text,
    score: Number(row.score),
  }))
  return rerankHits(query, hits, topK)
}

/** FAQ / policy / page chunks nearest the question, from S3 Vectors; text is read back from Postgres. */
async function s3RagHits(queryVector: number[], version: string): Promise<RagHit[]> {
  const hits = await queryChunkVectors(queryVector, { sourceTypes: ['faq', 'policy', 'page'], version, topK: RAG_CANDIDATES })
  if (hits.length === 0) return []
  const rows = await searchPool().query<{ source_type: string; source_id: number; chunk_index: number; title: string; url: string; text: string }>(
    `SELECT source_type, source_id, chunk_index, title, url, text FROM search.content_chunks
      WHERE (source_type, source_id, chunk_index) IN (${hits.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}::int, $${i * 3 + 3}::int)`).join(',')})`,
    hits.flatMap((h) => [h.sourceType, h.sourceId, h.chunkIndex]),
  )
  const byKey = new Map(rows.rows.map((r) => [`${r.source_type}:${r.source_id}:${r.chunk_index}`, r]))
  return hits.flatMap((h) => {
    const row = byKey.get(`${h.sourceType}:${h.sourceId}:${h.chunkIndex}`)
    return row ? [{ sourceType: row.source_type, sourceId: row.source_id, title: row.title, url: row.url, text: row.text, score: h.similarity }] : []
  })
}

/** Optional reranker (SEARCH_RERANKER); its relevance score becomes the confidence. */
async function rerankHits(query: string, hits: RagHit[], topK: number): Promise<RagHit[]> {
  const model = reranker()
  if (!model || hits.length === 0) return hits.slice(0, topK)
  const ranked = await model.rerank(
    query,
    hits.map((hit) => `${hit.title}\n${hit.text}`),
    topK,
  )
  return ranked.map((row) => ({ ...hits[row.index], score: row.score }))
}

export type SearchParams = {
  q: string
  /** Category slug: a product type or a whole department. */
  category?: string
  /** Color family from the color filter, e.g. "Green". */
  color?: string
  minPriceCentavos?: number
  maxPriceCentavos?: number
  inStock?: boolean
  page?: number
  limit?: number
  mode?: 'hybrid' | 'fts'
  sort?: 'newest' | 'price-asc' | 'price-desc' | 'name'
}

type SearchDoc = {
  id: string | number
  title?: string | null
  priceCentavos?: number | null
}

type RankedEntry = {
  doc: SearchDoc
  signal: boolean
  wordHits: number
  titleHits: number
  exact: number
  score: number
  /** Matches the product words of the query, colors aside. */
  noun: boolean
  color: boolean
}

function sortRanked(ranked: RankedEntry[], sort: SearchParams['sort']): void {
  if (sort === 'price-asc' || sort === 'price-desc') {
    const direction = sort === 'price-asc' ? 1 : -1
    ranked.sort(
      (left, right) =>
        direction *
        (Number(left.doc.priceCentavos ?? 0) - Number(right.doc.priceCentavos ?? 0)),
    )
    return
  }
  if (sort === 'name') {
    ranked.sort((left, right) =>
      String(left.doc.title ?? '').localeCompare(String(right.doc.title ?? '')),
    )
    return
  }
  ranked.sort(
    (left, right) =>
      right.exact - left.exact ||
      right.wordHits - left.wordHits ||
      right.titleHits - left.titleHits ||
      right.score - left.score,
  )
}

/** "towels" also matches the title "Bath Towel". */
export function singular(word: string): string {
  if (/(?:ss|us|is)$/.test(word) || word.length < 4) return word
  if (/(?:ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2)
  return word.replace(/s$/, '')
}

/** "pink cushon" is looked up as "cushon": the color would only blur the match. */
export function withoutColors(query: string, colors: Array<{ word: string }>): string {
  const words = new Set(colors.map((entry) => entry.word))
  const rest = query.split(/\s+/).filter((word) => !words.has(word.toLowerCase()))
  return rest.join(' ').trim() || query
}

/**
 * A color in the query is a filter when something fits it: "green lamp" shows lamps that come in
 * green. With no such product the color is ignored rather than returning nothing.
 */
export function keepAskedColor<T extends { noun: boolean; color: boolean }>(entries: T[], asked: boolean): T[] {
  if (!asked) return entries
  // A misspelled or translated product word is in no title: trust what retrieval found.
  const named = entries.some((entry) => entry.noun)
  const matching = entries.filter((entry) => entry.color && (entry.noun || !named))
  return matching.length > 0 ? matching : entries
}

/** The storefront's filters as a Payload query. */
function filterWhere(params: SearchParams): Record<string, unknown> {
  const where: Record<string, unknown> = { status: { equals: 'published' } }
  if (params.category) {
    where.or = [
      { 'category.slug': { equals: params.category } },
      { 'category.parent.slug': { equals: params.category } },
    ]
  }
  if (params.color) where.and = [{ 'variants.colorFamily': { equals: params.color } }]
  if (params.minPriceCentavos !== undefined) {
    where.priceCentavos = { greater_than_equal: params.minPriceCentavos }
  }
  if (params.maxPriceCentavos !== undefined) {
    where.priceCentavos = {
      ...(where.priceCentavos as object),
      less_than_equal: params.maxPriceCentavos,
    }
  }
  if (params.inStock) where.inStock = { equals: true }
  return where
}

function retrieve(phrase: string, useAi: boolean) {
  return Promise.all([ftsResults(phrase), trigramResults(phrase), useAi ? vectorResults(phrase) : []])
}

export async function searchProducts(payload: Payload, params: SearchParams) {
  const useAi = await reserveAiSearch()
  const normalized = normalizeQuery(useAi ? await expandQuery(params.q) : params.q)
  const askedColors = queryColors(tokens(params.q))
  const [fts, trigram, vector] = await retrieve(withoutColors(normalized, askedColors), useAi)
  const strong =
    params.mode === 'fts'
      ? new Set<number>()
      : new Set([
          ...strongVectorHits(vector),
          ...trigram.filter((row) => row.wordSimilarity >= STRONG_WORD_SIMILARITY).map((row) => row.source_id),
        ])
  const lists = params.mode === 'fts' ? [fts] : [fts, trigram, vector]
  const scores = fuse(lists)
  if (params.mode !== 'fts') {
    const counts = new Map<number, number>()
    for (const list of lists) {
      for (const entry of list) {
        counts.set(entry.source_id, (counts.get(entry.source_id) ?? 0) + 1)
      }
    }
    for (const id of [...scores.keys()]) {
      if ((counts.get(id) ?? 0) < 2 && !strong.has(id)) scores.delete(id)
    }
    if (scores.size === 0) {
      const fallback = [trigram, vector, fts].find((list) => list.length > 0) ?? []
      for (const entry of fallback) scores.set(entry.source_id, 1 / (60 + entry.rank))
    }
  }
  const ids = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 100)
    .map(([id]) => id)
  const queryTokens = tokens(normalized)
  // "green lamp": "lamp" finds the products, "green" then picks among them (see keepAskedColor).
  const colorWords = new Set(askedColors.map((entry) => entry.word))
  const allSignals = queryTokens.filter((token) => !SIGNAL_STOPWORDS.has(token))
  const nounTokens = allSignals.filter((token) => !colorWords.has(token))
  const signalTokens = nounTokens.length > 0 ? nounTokens : allSignals

  // Just "green" is the color filter, not a text match.
  const colorOnly = nounTokens.length === 0 && askedColors.length > 0
  if (ids.length === 0 && !colorOnly) return { docs: [], totalDocs: 0 }
  const where = {
    ...filterWhere(params),
    ...(colorOnly
      ? { 'variants.colorFamily': { in: askedColors.map((entry) => entry.family) } }
      : { id: { in: ids } }),
  }
  const result = await payload.find({
    collection: 'products',
    where: where as never,
    limit: colorOnly ? 300 : 100,
    depth: 2,
    overrideAccess: true,
  })
  const ranked = [...result.docs]
    .map((doc) => {
      const title = String((doc as { title?: string }).title ?? '').toLowerCase()
      const text = `${title} ${String((doc as { description?: string }).description ?? '').toLowerCase()}`
      const textWords = text.split(/[^a-z0-9ñ]+/).filter(Boolean)
      const titleWords = new Set(title.split(/[^a-z0-9ñ]+/).filter(Boolean))
      const wordHits = signalTokens.filter((token) => titleWords.has(token) || titleWords.has(singular(token))).length
      const hits = signalTokens.filter((token) => title.includes(singular(token))).length
      const signal = signalTokens.some(
        (token) =>
          text.includes(token) ||
          textWords.some(
            (word) =>
              word.length >= 4 &&
              token.length >= 4 &&
              (word.startsWith(token) || token.startsWith(word)),
          ),
      )
      const exact = normalized && title.includes(normalized) ? 1 : 0
      const variants = (doc as { variants?: Array<{ color?: string | null; colorFamily?: string | null }> }).variants ?? []
      const color = askedColors.some((asked) => variants.some((variant) => variantHasColor(variant, asked)))
      return {
        doc,
        color,
        noun: colorOnly || hits > 0,
        signal: signal || (colorOnly && color),
        // A whole-word title hit is stronger than a partial one: "lamp" should
        // prefer "Metal Table Lamp" over "Linen Lampshade".
        wordHits,
        titleHits: hits,
        exact,
        score:
          (scores.get(Number(doc.id)) ?? 0) +
          wordHits * 0.1 +
          (hits - wordHits) * 0.02 +
          exact * 0.1,
      }
    })
    // Structural search can return low-similarity noise for nonsense queries.
    // Keep only candidates with at least one real query token in the title or
    // description.
    .filter((entry) => entry.signal || strong.has(Number(entry.doc.id)))
  const kept = keepAskedColor(ranked as RankedEntry[], askedColors.length > 0)
  sortRanked(kept, params.sort)
  const docs = kept.map((entry) => entry.doc)
  return { docs, totalDocs: docs.length }
}
