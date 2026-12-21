import type { CollectionConfig } from 'payload'

import { publishedOrStaff, staffFieldOnly, staffOnly } from '../access'
import { seoField } from '../fields/seo'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'
import { productTotals } from '../hooks/productTotals'
import { embeddingAfterChange, embeddingAfterDelete } from '../search/hooks'
import { slugFieldHook } from '../hooks/slugField'
import { COLOR_FAMILIES } from '../lib/colors'

export const Products: CollectionConfig = {
  slug: 'products',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'priceCentavos', 'inStock', 'updatedAt'],
    group: 'Catalog',
  },
  access: {
    create: staffOnly,
    read: publishedOrStaff,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    beforeChange: [productTotals],
    afterChange: [auditAfterChange('products'), embeddingAfterChange('product')],
    afterDelete: [auditAfterDelete('products'), embeddingAfterDelete('product')],
  },
  fields: [
    { name: 'title', type: 'text', required: true, index: true },
    {
      name: 'sourceId',
      type: 'text',
      unique: true,
      index: true,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: { beforeValidate: [slugFieldHook] },
    },
    {
      name: 'description',
      type: 'textarea',
      required: true,
      admin: { description: 'Short plain-text summary used in listings and search.' },
    },
    { name: 'details', type: 'richText' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
        { label: 'Archived', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    { name: 'featured', type: 'checkbox', defaultValue: false, admin: { position: 'sidebar' } },
    {
      name: 'priceCentavos',
      type: 'number',
      required: true,
      min: 0,
      admin: { readOnly: true, position: 'sidebar', description: 'Lowest variant price, in centavos.' },
    },
    {
      name: 'compareAtCentavos',
      type: 'number',
      min: 0,
      admin: { position: 'sidebar', description: 'Optional original price, in centavos.' },
    },
    {
      name: 'costCentavos',
      type: 'number',
      min: 0,
      access: { read: staffFieldOnly },
      admin: { position: 'sidebar' },
    },
    {
      name: 'inStock',
      type: 'checkbox',
      defaultValue: false,
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'lowStockThreshold',
      type: 'number',
      defaultValue: 5,
      min: 0,
      admin: { position: 'sidebar' },
    },
    { name: 'category', type: 'relationship', relationTo: 'categories', index: true },
    { name: 'brand', type: 'relationship', relationTo: 'brands', index: true },
    {
      name: 'externalImages',
      type: 'array',
      admin: { description: 'Legacy v1 image URLs; used when no media upload exists.' },
      fields: [
        { name: 'url', type: 'text', required: true },
        { name: 'isMain', type: 'checkbox', defaultValue: false },
        {
          name: 'variantSku',
          type: 'text',
          admin: { description: 'SKU of the color this photo shows. Empty: shown for every variant.' },
        },
      ],
    },
    {
      name: 'images',
      type: 'relationship',
      relationTo: 'media',
      hasMany: true,
      admin: { description: 'First image is the card image. Order matters.' },
    },
    {
      name: 'variants',
      type: 'array',
      minRows: 1,
      required: true,
      labels: { singular: 'Variant', plural: 'Variants' },
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'sku', type: 'text', required: true, index: true },
        { name: 'priceCentavos', type: 'number', required: true, min: 0 },
        { name: 'stock', type: 'number', required: true, min: 0, defaultValue: 0 },
        { name: 'weightGrams', type: 'number', min: 0 },
        { name: 'color', type: 'text', admin: { description: 'Color name shown to shoppers, e.g. Sage green.' } },
        {
          name: 'colorFamily',
          type: 'text',
          index: true,
          validate: (value: unknown) =>
            !value || (COLOR_FAMILIES as readonly string[]).includes(String(value)) || `One of: ${COLOR_FAMILIES.join(', ')}`,
          admin: { description: `Used by the color filter: ${COLOR_FAMILIES.join(', ')}.` },
        },
        { name: 'swatch', type: 'text', admin: { description: 'Swatch color as #rrggbb.' } },
        {
          name: 'options',
          type: 'array',
          fields: [
            { name: 'name', type: 'text', required: true },
            { name: 'value', type: 'text', required: true },
          ],
        },
        { name: 'isDefault', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      name: 'tags',
      type: 'array',
      admin: { description: 'Search and Taglish synonym hints.' },
      fields: [{ name: 'tag', type: 'text', required: true }],
    },
    {
      name: 'publishedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true },
    },
    seoField,
  ],
  timestamps: true,
}
