import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const Notifications: CollectionConfig = {
  slug: 'notifications',
  admin: {
    useAsTitle: 'subject',
    defaultColumns: ['type', 'recipient', 'status', 'createdAt'],
    group: 'Commerce',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'order', type: 'relationship', relationTo: 'orders' },
    {
      name: 'type',
      type: 'select',
      required: true,
      options: [
        { label: 'Order placed', value: 'order_placed' },
        { label: 'Order paid', value: 'order_paid' },
        { label: 'Order shipped', value: 'order_shipped' },
        { label: 'Order delivered', value: 'order_delivered' },
        { label: 'Order cancelled', value: 'order_cancelled' },
        { label: 'Order refunded', value: 'order_refunded' },
      ],
    },
    { name: 'recipient', type: 'email', required: true },
    { name: 'subject', type: 'text', required: true },
    { name: 'body', type: 'textarea' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Sent', value: 'sent' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    { name: 'provider', type: 'text' },
    { name: 'error', type: 'text' },
    { name: 'attempts', type: 'number', defaultValue: 1 },
    { name: 'sentAt', type: 'date' },
  ],
  timestamps: true,
}
