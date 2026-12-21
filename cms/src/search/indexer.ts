import type { Payload } from 'payload'

import { searchPool } from './db'
import { chunkText, contentHash, richTextToPlain } from './embedding'
import { PAGE_URLS, POLICY_URLS } from '../seed/knowledge'
import { embeddingProvider } from './providers'
import { deleteChunkVectors, putChunkVectors, isS3VectorsEnabled, vectorKey } from './s3vectors'

export type SourceType = 'product' | 'faq' | 'policy' | 'page'

type Chunk = {
  title: string
  url: string
  text: string
  metadata: Record<string, unknown>
}

type ProductDoc = {
  id: number
  title?: string
  slug?: string
  status?: string
  description?: string
  variants?: Array<{ color?: string | null; colorFamily?: string | null }>
  tags?: Array<{ tag?: string }>
  brand?: { name?: string } | number
  category?: { title?: string } | number
  priceCentavos?: number
  inStock?: boolean
}

type TextDoc = {
  id: number
  title?: string
  slug?: string
  question?: string
  answer?: unknown
  content?: unknown
  summary?: string
  category?: string
}

/** "Colors: Sage green, Burnt orange", plus the family when the name does not say it. */
export function colorText(variants: ProductDoc['variants']): string | undefined {
  const names = (variants ?? []).flatMap(({ color, colorFamily }) => {
    if (!color) return []
    return !colorFamily || color.toLowerCase().includes(colorFamily.toLowerCase()) ? [color] : [`${color} (${colorFamily.toLowerCase()})`]
  })
  return names.length > 0 ? `Colors: ${[...new Set(names)].join(', ')}` : undefined
}

function productChunks(product: ProductDoc): Chunk[] {
  const brand = typeof product.brand === 'object' ? product.brand?.name : undefined
  const category = typeof product.category === 'object' ? product.category?.title : undefined
  const tags = (product.tags ?? []).map((tag) => tag.tag).filter(Boolean).join(' ')
  const text = [
    product.title,
    product.description,
    colorText(product.variants),
    category,
    brand,
    tags,
    'handmade',
    'filipino',
    'philippines',
  ]
    .filter(Boolean)
    .join('. ')
  return chunkText(text).map((chunk, index) => ({
    title: product.title ?? 'Product',
    url: `/product/${product.slug ?? product.id}`,
    text: chunk,
    metadata: {
      sourceType: 'product',
      sourceId: product.id,
      title: product.title,
      slug: product.slug,
      category,
      brand,
      priceCentavos: product.priceCentavos,
      inStock: product.inStock,
      chunkIndex: index,
    },
  }))
}

function contentChunks(type: SourceType, doc: TextDoc): Chunk[] {
  const body =
    type === 'faq'
      ? `${doc.question ?? ''}\n${richTextToPlain(doc.answer)}`
      : `${doc.title ?? ''}\n${doc.summary ?? ''}\n${richTextToPlain(doc.content)}`
  const slug = doc.slug ?? String(doc.id)
  const url =
    type === 'faq'
      ? `/faq#${doc.category ?? 'general'}`
      : type === 'policy'
        ? (POLICY_URLS[slug] ?? '/faq')
        : (PAGE_URLS[slug] ?? `/${slug}`)
  return chunkText(body).map((chunk, index) => ({
    title: doc.title ?? doc.question ?? 'Tahanan',
    url,
    text: chunk,
    metadata: {
      sourceType: type,
      sourceId: doc.id,
      title: doc.title ?? doc.question,
      slug: doc.slug,
      category: doc.category,
      chunkIndex: index,
    },
  }))
}

async function loadChunks(
  payload: Payload,
  sourceType: SourceType,
  sourceId: number,
): Promise<Chunk[]> {
  if (sourceType === 'product') {
    const product = (await payload.findByID({
      collection: 'products',
      id: sourceId,
      depth: 1,
      overrideAccess: true,
    })) as unknown as ProductDoc | null
    // Archived and draft products never show in search, so they must not take up result slots.
    return product?.status === 'published' ? productChunks(product) : []
  }
  const collection =
    sourceType === 'faq' ? 'faqs' : sourceType === 'policy' ? 'policies' : 'pages'
  const doc = (await payload.findByID({
    collection,
    id: sourceId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as TextDoc | null
  return doc ? contentChunks(sourceType, doc) : []
}

export async function deleteChunks(sourceType: string, sourceId: number): Promise<void> {
  if (isS3VectorsEnabled()) {
    const old = await searchPool().query<{ chunk_index: number }>(
      'SELECT chunk_index FROM search.content_chunks WHERE source_type = $1 AND source_id = $2',
      [sourceType, sourceId],
    )
    await deleteChunkVectors(old.rows.map((r) => vectorKey(sourceType, sourceId, r.chunk_index)))
  }
  await searchPool().query(
    'DELETE FROM search.content_chunks WHERE source_type = $1 AND source_id = $2',
    [sourceType, sourceId],
  )
}

export async function indexSource(
  payload: Payload,
  sourceType: SourceType,
  sourceId: number,
): Promise<number> {
  const chunks = await loadChunks(payload, sourceType, sourceId)
  await deleteChunks(sourceType, sourceId)
  if (chunks.length === 0) return 0

  const provider = embeddingProvider()
  const vectors = await provider.embed(
    chunks.map((chunk) => chunk.text),
    'document',
  )
  const pool = searchPool()
  const external = isS3VectorsEnabled()
  if (external) {
    await putChunkVectors(
      chunks.map((chunk, i) => ({
        sourceType,
        sourceId,
        chunkIndex: Number(chunk.metadata.chunkIndex ?? 0),
        vector: vectors[i],
        version: provider.version,
      })),
    )
  }
  for (const [index, chunk] of chunks.entries()) {
    await pool.query(
      `INSERT INTO search.content_chunks
        (source_type, source_id, chunk_index, title, url, text, metadata, embedding, model_version, content_hash, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::vector,$9,$10,now())`,
      [
        sourceType,
        sourceId,
        chunk.metadata.chunkIndex ?? 0,
        chunk.title,
        chunk.url,
        chunk.text,
        JSON.stringify(chunk.metadata),
        external ? null : `[${vectors[index].join(',')}]`, // S3 Vectors holds the vector instead
        provider.version,
        contentHash(`${provider.version}:${chunk.text}`),
      ],
    )
  }
  return chunks.length
}

/** After a full reindex: drop vectors from other models (search ignores them anyway). */
export async function pruneOtherVersions(): Promise<number> {
  const result = await searchPool().query(
    'DELETE FROM search.content_chunks WHERE model_version <> $1',
    [embeddingProvider().version],
  )
  return result.rowCount ?? 0
}

export async function enqueueEmbedding(
  payload: Payload,
  sourceType: SourceType,
  sourceId: number,
  action: 'index' | 'delete',
): Promise<void> {
  await payload.create({
    collection: 'embedding-jobs',
    data: { sourceType, sourceId, action, status: 'pending' } as never,
    overrideAccess: true,
  })
}

export async function processEmbeddingJobs(payload: Payload, limit = 20): Promise<number> {
  const jobs = await payload.find({
    collection: 'embedding-jobs',
    where: { status: { equals: 'pending' } },
    limit,
    sort: 'createdAt',
    depth: 0,
    overrideAccess: true,
  })
  let processed = 0
  for (const job of jobs.docs) {
    const doc = job as unknown as {
      id: number
      sourceType: SourceType
      sourceId: number
      action: 'index' | 'delete'
      attempts?: number
    }
    await payload.update({
      collection: 'embedding-jobs',
      id: doc.id,
      data: { status: 'processing' } as never,
      overrideAccess: true,
    })
    try {
      if (doc.action === 'delete') await deleteChunks(doc.sourceType, doc.sourceId)
      else await indexSource(payload, doc.sourceType, doc.sourceId)
      await payload.update({
        collection: 'embedding-jobs',
        id: doc.id,
        data: { status: 'done', attempts: (doc.attempts ?? 0) + 1 } as never,
        overrideAccess: true,
      })
      processed += 1
    } catch (error) {
      await payload.update({
        collection: 'embedding-jobs',
        id: doc.id,
        data: {
          status: 'failed',
          attempts: (doc.attempts ?? 0) + 1,
          error: error instanceof Error ? error.message : 'index failed',
        } as never,
        overrideAccess: true,
      })
    }
  }
  return processed
}
