import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { embeddingAfterChange, embeddingAfterDelete } from '../search/hooks'
import { slugFieldHook } from '../hooks/slugField'

export const Policies: CollectionConfig = {
  slug: 'policies',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'version', 'published'],
    group: 'Support',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('policies'), embeddingAfterChange('policy')],
    afterDelete: [auditAfterDelete('policies'), embeddingAfterDelete('policy')],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: { beforeValidate: [slugFieldHook] },
    },
    { name: 'version', type: 'text', required: true, defaultValue: '1.0' },
    { name: 'effectiveDate', type: 'date', required: true },
    { name: 'summary', type: 'textarea' },
    { name: 'content', type: 'richText', required: true },
    { name: 'published', type: 'checkbox', defaultValue: true, index: true },
  ],
  timestamps: true,
}
