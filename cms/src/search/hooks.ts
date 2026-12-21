import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from 'payload'

import { enqueueEmbedding, type SourceType } from './indexer'

export function embeddingAfterChange(type: SourceType): CollectionAfterChangeHook {
  return async ({ doc, req }) => {
    await enqueueEmbedding(req.payload, type, Number(doc.id), 'index')
    return doc
  }
}

export function embeddingAfterDelete(type: SourceType): CollectionAfterDeleteHook {
  return async ({ doc, req }) => {
    await enqueueEmbedding(req.payload, type, Number(doc.id), 'delete')
    return doc
  }
}
