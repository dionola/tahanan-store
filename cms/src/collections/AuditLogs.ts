import type { CollectionConfig } from 'payload'

import { adminOnly } from '../access'

export const AuditLogs: CollectionConfig = {
  slug: 'audit-logs',
  admin: {
    useAsTitle: 'documentId',
    defaultColumns: ['collection', 'action', 'actorEmail', 'documentId', 'createdAt'],
    group: 'Settings',
  },
  access: {
    create: () => false,
    read: adminOnly,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'action',
      type: 'select',
      required: true,
      options: [
        { label: 'Create', value: 'create' },
        { label: 'Update', value: 'update' },
        { label: 'Delete', value: 'delete' },
      ],
    },
    { name: 'collection', type: 'text', required: true, index: true },
    { name: 'documentId', type: 'text', required: true, index: true },
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    { name: 'actorEmail', type: 'email' },
    { name: 'before', type: 'json' },
    { name: 'after', type: 'json' },
  ],
  timestamps: true,
}
