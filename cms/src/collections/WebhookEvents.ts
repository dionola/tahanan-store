import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const WebhookEvents: CollectionConfig = {
  slug: 'webhook-events',
  admin: {
    useAsTitle: 'eventId',
    defaultColumns: ['provider', 'eventId', 'processedAt'],
    group: 'Commerce',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'provider', type: 'text', required: true, index: true },
    { name: 'eventId', type: 'text', required: true, unique: true, index: true },
    { name: 'payload', type: 'json' },
    { name: 'processedAt', type: 'date' },
  ],
  timestamps: true,
}
