import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const Carts: CollectionConfig = {
  slug: 'carts',
  admin: {
    defaultColumns: ['customer', 'status', 'updatedAt'],
    group: 'Commerce',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'customer', type: 'relationship', relationTo: 'customers', index: true },
    { name: 'guestToken', type: 'text', index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Converted', value: 'converted' },
      ],
      index: true,
    },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'product', type: 'relationship', relationTo: 'products', required: true },
        { name: 'variantId', type: 'text', required: true },
        { name: 'variantName', type: 'text', required: true },
        { name: 'quantity', type: 'number', required: true, min: 1 },
        { name: 'unitPriceCentavos', type: 'number', required: true, min: 0 },
        { name: 'addedAt', type: 'date', required: true },
      ],
    },
  ],
  timestamps: true,
}
