import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const Wishlists: CollectionConfig = {
  slug: 'wishlists',
  admin: {
    defaultColumns: ['customer', 'updatedAt'],
    group: 'Customers',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'customer', type: 'relationship', relationTo: 'customers', required: true, index: true },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'product', type: 'relationship', relationTo: 'products', required: true },
        { name: 'addedAt', type: 'date', required: true },
      ],
    },
  ],
  timestamps: true,
}
