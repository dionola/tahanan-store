import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'
import { processRefund } from '../commerce/refunds'

export const Refunds: CollectionConfig = {
  slug: 'refunds',
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['order', 'amountCentavos', 'status', 'createdAt'],
    group: 'Commerce',
  },
  access: {
    create: staffOnly,
    read: staffOnly,
    update: staffOnly,
    delete: () => false,
  },
  hooks: {
    afterChange: [
      async ({ doc, operation, req }) => {
        if (operation === 'create' && doc.status === 'pending') {
          await processRefund(req.payload, req, doc as never)
        }
        return doc
      },
    ],
  },
  fields: [
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'amountCentavos', type: 'number', required: true, min: 1 },
    { name: 'reason', type: 'textarea', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Succeeded', value: 'succeeded' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    { name: 'providerReference', type: 'text' },
    { name: 'processedBy', type: 'text' },
    { name: 'processedAt', type: 'date' },
  ],
  timestamps: true,
}
