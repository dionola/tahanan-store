import type { CollectionConfig } from 'payload'

import { anyone, staffOnly } from '../access'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { slugFieldHook } from '../hooks/slugField'

export const Brands: CollectionConfig = {
  slug: 'brands',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug'],
    group: 'Catalog',
  },
  access: {
    create: staffOnly,
    read: anyone,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('brands')],
    afterDelete: [auditAfterDelete('brands')],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: { beforeValidate: [slugFieldHook] },
    },
    { name: 'logo', type: 'relationship', relationTo: 'media' },
    { name: 'description', type: 'textarea' },
    { name: 'website', type: 'text' },
  ],
  timestamps: true,
}
