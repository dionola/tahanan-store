import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const EmbeddingJobs: CollectionConfig = {
  slug: 'embedding-jobs',
  admin: {
    useAsTitle: 'sourceType',
    defaultColumns: ['sourceType', 'sourceId', 'action', 'status', 'createdAt'],
    group: 'Search',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'sourceType',
      type: 'select',
      required: true,
      options: [
        { label: 'Product', value: 'product' },
        { label: 'FAQ', value: 'faq' },
        { label: 'Policy', value: 'policy' },
        { label: 'Page', value: 'page' },
      ],
    },
    { name: 'sourceId', type: 'number', required: true, index: true },
    {
      name: 'action',
      type: 'select',
      required: true,
      defaultValue: 'index',
      options: [
        { label: 'Index', value: 'index' },
        { label: 'Delete', value: 'delete' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Processing', value: 'processing' },
        { label: 'Done', value: 'done' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    { name: 'attempts', type: 'number', defaultValue: 0 },
    { name: 'error', type: 'textarea' },
  ],
  timestamps: true,
}
