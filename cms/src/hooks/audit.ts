import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from 'payload'

import { sanitize } from '../lib/sanitize'

type AuditInput = {
  action: 'create' | 'update' | 'delete'
  collection: string
  documentId: string
  before: unknown
  after: unknown
  user?: { id?: string | number; email?: string } | null
}

async function writeAudit(
  req: Parameters<CollectionAfterChangeHook>[0]['req'],
  input: AuditInput,
): Promise<void> {
  const actor = input.user?.id
  await req.payload.create({
    collection: 'audit-logs',
    overrideAccess: true,
    req,
    data: {
      action: input.action,
      collection: input.collection,
      documentId: input.documentId,
      actor: typeof actor === 'number' ? actor : actor ? Number(actor) : null,
      actorEmail: input.user?.email,
      before: (input.before ? sanitize(input.before) : null) as never,
      after: (input.after ? sanitize(input.after) : null) as never,
    } as never,
  })
}

export function auditAfterChange(collection: string): CollectionAfterChangeHook {
  return async ({ doc, previousDoc, operation, req }) => {
    if (operation === 'update' || operation === 'create') {
      await writeAudit(req, {
        action: operation,
        collection,
        documentId: String(doc.id),
        before: operation === 'update' ? previousDoc : null,
        after: doc,
        user: req.user,
      })
    }
    return doc
  }
}

export function auditAfterDelete(collection: string): CollectionAfterDeleteHook {
  return async ({ doc, req }) => {
    await writeAudit(req, {
      action: 'delete',
      collection,
      documentId: String(doc.id),
      before: doc,
      after: null,
      user: req.user,
    })
    return doc
  }
}
