import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { embeddingAfterChange, embeddingAfterDelete } from '../search/hooks'

export const Faqs: CollectionConfig = {
  slug: 'faqs',
  admin: {
    useAsTitle: 'question',
    defaultColumns: ['question', 'category', 'published', 'sortOrder'],
    group: 'Support',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('faqs'), embeddingAfterChange('faq')],
    afterDelete: [auditAfterDelete('faqs'), embeddingAfterDelete('faq')],
  },
  fields: [
    { name: 'question', type: 'text', required: true },
    { name: 'answer', type: 'richText', required: true },
    {
      name: 'category',
      type: 'select',
      required: true,
      defaultValue: 'general',
      options: [
        { label: 'General', value: 'general' },
        { label: 'Shipping', value: 'shipping' },
        { label: 'Returns', value: 'returns' },
        { label: 'Payment', value: 'payment' },
        { label: 'Product', value: 'product' },
        { label: 'Account', value: 'account' },
      ],
    },
    { name: 'published', type: 'checkbox', defaultValue: true, index: true },
    { name: 'sortOrder', type: 'number', defaultValue: 0 },
  ],
  timestamps: true,
}
