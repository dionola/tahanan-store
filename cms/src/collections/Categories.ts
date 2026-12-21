import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { seoField } from '../fields/seo'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { slugFieldHook } from '../hooks/slugField'

export const Categories: CollectionConfig = {
  slug: 'categories',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'sortOrder'],
    group: 'Catalog',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('categories')],
    afterDelete: [auditAfterDelete('categories')],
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
    { name: 'description', type: 'textarea' },
    { name: 'image', type: 'relationship', relationTo: 'media' },
    { name: 'parent', type: 'relationship', relationTo: 'categories' },
    { name: 'sortOrder', type: 'number', defaultValue: 0, admin: { position: 'sidebar' } },
    seoField,
  ],
  timestamps: true,
}
