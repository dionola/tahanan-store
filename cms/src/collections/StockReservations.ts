import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const StockReservations: CollectionConfig = {
  slug: 'stock-reservations',
  admin: {
    useAsTitle: 'id',
    defaultColumns: ['product', 'variantId', 'quantity', 'status', 'expiresAt'],
    group: 'Commerce',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, index: true },
    { name: 'variantId', type: 'text', required: true, index: true },
    { name: 'quantity', type: 'number', required: true, min: 1 },
    { name: 'cart', type: 'relationship', relationTo: 'carts' },
    { name: 'order', type: 'relationship', relationTo: 'orders', index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Converted', value: 'converted' },
        { label: 'Released', value: 'released' },
      ],
    },
    { name: 'expiresAt', type: 'date', required: true, index: true },
  ],
  timestamps: true,
}
