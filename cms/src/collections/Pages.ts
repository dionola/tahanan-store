import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { seoField } from '../fields/seo'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { embeddingAfterChange, embeddingAfterDelete } from '../search/hooks'
import { slugFieldHook } from '../hooks/slugField'

export const Pages: CollectionConfig = {
  slug: 'pages',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'published', 'updatedAt'],
    group: 'Content',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('pages'), embeddingAfterChange('page')],
    afterDelete: [auditAfterDelete('pages'), embeddingAfterDelete('page')],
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
    { name: 'content', type: 'richText', required: true },
    { name: 'published', type: 'checkbox', defaultValue: false, index: true },
    seoField,
  ],
  timestamps: true,
}
