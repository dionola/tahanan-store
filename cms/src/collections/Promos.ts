import type { CollectionConfig } from 'payload'

import { staffOnly } from '../access'
import { auditAfterChange, auditAfterDelete } from '../hooks/audit'

export const Promos: CollectionConfig = {
  slug: 'promos',
  admin: {
    useAsTitle: 'code',
    defaultColumns: ['code', 'discountType', 'active', 'endsAt'],
    group: 'Commerce',
  },
  access: {
    create: staffOnly,
    read: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  hooks: {
    afterChange: [auditAfterChange('promos')],
    afterDelete: [auditAfterDelete('promos')],
  },
  fields: [
    { name: 'code', type: 'text', required: true, unique: true, index: true },
    { name: 'description', type: 'text' },
    {
      name: 'discountType',
      type: 'select',
      required: true,
      defaultValue: 'percentage',
      options: [
        { label: 'Percentage', value: 'percentage' },
        { label: 'Fixed amount', value: 'fixed' },
      ],
    },
    {
      name: 'percentOff',
      type: 'number',
      min: 1,
      max: 100,
      admin: { condition: (data) => data?.discountType === 'percentage' },
    },
    {
      name: 'amountOffCentavos',
      type: 'number',
      min: 1,
      admin: { condition: (data) => data?.discountType === 'fixed' },
    },
    { name: 'minSpendCentavos', type: 'number', min: 0, defaultValue: 0 },
    { name: 'startsAt', type: 'date' },
    { name: 'endsAt', type: 'date' },
    { name: 'usageLimit', type: 'number', min: 1 },
    { name: 'usedCount', type: 'number', defaultValue: 0, admin: { readOnly: true } },
    { name: 'active', type: 'checkbox', defaultValue: true, index: true },
  ],
  timestamps: true,
}
