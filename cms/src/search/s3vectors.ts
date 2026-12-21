import { awsJson } from './awsRest'

/**
 * Vector store on Amazon S3 Vectors (VECTOR_STORE=s3vectors): vectors live in an S3 vector
 * index instead of pgvector. Postgres keeps the text (for keyword/typo search and for showing
 * results); S3 Vectors answers "which chunks mean the same thing as this query".
 * Cost is pay-per-use (storage + queries) with nothing running while idle.
 */
const region = () => process.env.AWS_REGION ?? 'ap-southeast-1'
const host = () => `s3vectors.${region()}.api.aws`
const bucket = () => process.env.S3_VECTORS_BUCKET ?? ''
const index = () => process.env.S3_VECTORS_INDEX ?? 'chunks'

export const isS3VectorsEnabled = (): boolean => process.env.VECTOR_STORE === 's3vectors'

export type VectorHit = { sourceType: string; sourceId: number; chunkIndex: number; similarity: number }

export const vectorKey = (sourceType: string, sourceId: number, chunkIndex: number) =>
  `${sourceType}:${sourceId}:${chunkIndex}`

const call = <T>(path: string, body: Record<string, unknown>) =>
  awsJson<T>({ service: 's3vectors', host: host(), path, body: { vectorBucketName: bucket(), indexName: index(), ...body } })

export async function putChunkVectors(
  rows: Array<{ sourceType: string; sourceId: number; chunkIndex: number; vector: number[]; version: string }>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += 200) {
    await call('/PutVectors', {
      vectors: rows.slice(i, i + 200).map((row) => ({
        key: vectorKey(row.sourceType, row.sourceId, row.chunkIndex),
        data: { float32: row.vector },
        metadata: { sourceType: row.sourceType, sourceId: row.sourceId, chunkIndex: row.chunkIndex, version: row.version },
      })),
    })
  }
}

export async function deleteChunkVectors(keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 500) await call('/DeleteVectors', { keys: keys.slice(i, i + 500) })
}

/** Nearest chunks to a query vector, restricted to some source types and one model version. */
export async function queryChunkVectors(
  vector: number[],
  opts: { sourceTypes: string[]; version: string; topK: number },
): Promise<VectorHit[]> {
  const result = await call<{ vectors?: Array<{ distance?: number; metadata?: Record<string, unknown> }> }>('/QueryVectors', {
    topK: opts.topK,
    queryVector: { float32: vector },
    returnDistance: true,
    returnMetadata: true,
    filter: { $and: [{ sourceType: { $in: opts.sourceTypes } }, { version: { $eq: opts.version } }] },
  })
  return (result.vectors ?? []).map((row) => ({
    sourceType: String(row.metadata?.sourceType),
    sourceId: Number(row.metadata?.sourceId),
    chunkIndex: Number(row.metadata?.chunkIndex),
    similarity: 1 - Number(row.distance ?? 1), // cosine distance → similarity
  }))
}
