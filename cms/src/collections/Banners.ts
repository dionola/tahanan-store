import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'

export const Banners: CollectionConfig = {
  slug: 'banners',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'placement', 'active', 'sortOrder'],
    group: 'Content',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('banners')],
    afterDelete: [auditAfterDelete('banners')],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'placement',
      type: 'select',
      required: true,
      defaultValue: 'home-hero',
      options: [
        { label: 'Home hero', value: 'home-hero' },
        { label: 'Home strip', value: 'home-strip' },
      ],
    },
    { name: 'image', type: 'relationship', relationTo: 'media' },
    { name: 'externalImageUrl', type: 'text' },
    { name: 'eyebrow', type: 'text' },
    { name: 'body', type: 'textarea' },
    { name: 'linkLabel', type: 'text' },
    { name: 'linkUrl', type: 'text' },
    { name: 'active', type: 'checkbox', defaultValue: true, index: true },
    { name: 'sortOrder', type: 'number', defaultValue: 0 },
    { name: 'startsAt', type: 'date' },
    { name: 'endsAt', type: 'date' },
  ],
  timestamps: true,
}
