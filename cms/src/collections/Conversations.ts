import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'

export const Conversations: CollectionConfig = {
  slug: 'conversations',
  admin: {
    useAsTitle: 'displayName',
    defaultColumns: ['displayName', 'channel', 'status', 'lastMessageAt'],
    group: 'Support',
  },
  access: {
    create: () => false,
    read: staffOnly,
    update: staffOnly,
    delete: () => false,
  },
  fields: [
    {
      name: 'channel',
      type: 'select',
      required: true,
      defaultValue: 'messenger',
      options: [
        { label: 'Messenger', value: 'messenger' },
        { label: 'Instagram', value: 'instagram' },
        { label: 'Web', value: 'web' },
      ],
      index: true,
    },
    { name: 'externalUserId', type: 'text', required: true, index: true },
    { name: 'displayName', type: 'text' },
    { name: 'customer', type: 'relationship', relationTo: 'customers' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'open',
      index: true,
      options: [
        { label: 'Open', value: 'open' },
        { label: 'Human takeover', value: 'handoff' },
        { label: 'Closed', value: 'closed' },
      ],
    },
    { name: 'assignedTo', type: 'relationship', relationTo: 'users' },
    { name: 'lastMessageAt', type: 'date', index: true },
    { name: 'handoffReason', type: 'text' },
    {
      name: 'messages',
      type: 'array',
      fields: [
        {
          name: 'direction',
          type: 'select',
          required: true,
          options: [
            { label: 'Inbound', value: 'inbound' },
            { label: 'Outbound', value: 'outbound' },
          ],
        },
        { name: 'text', type: 'textarea', required: true },
        { name: 'at', type: 'date', required: true },
        { name: 'messageId', type: 'text' },
        { name: 'actor', type: 'text' },
      ],
    },
  ],
  timestamps: true,
}
