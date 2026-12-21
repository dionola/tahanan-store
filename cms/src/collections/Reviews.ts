import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const Reviews: CollectionConfig = {
  slug: 'reviews',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['product', 'rating', 'status', 'createdAt'],
    group: 'Catalog',
  },
  access: {
    create: () => false,
    read: ({ req }) => {
      if (req.user) return true
      return { status: { equals: 'approved' } }
    },
    update: staffOnly,
    delete: staffOnly,
  },
  fields: [
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, index: true },
    { name: 'customer', type: 'relationship', relationTo: 'customers' },
    { name: 'rating', type: 'number', required: true, min: 1, max: 5 },
    { name: 'title', type: 'text', required: true },
    { name: 'body', type: 'textarea', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Approved', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
      ],
    },
    { name: 'authorName', type: 'text' },
  ],
  timestamps: true,
}
