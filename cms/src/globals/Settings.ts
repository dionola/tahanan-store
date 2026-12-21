import type { GlobalConfig } from 'payload'

import { anyone, staffOnly } from '../access'

export const Settings: GlobalConfig = {
  slug: 'settings',
  label: 'Store settings',
  access: {
    read: anyone,
    update: staffOnly,
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'storeName', type: 'text', required: true, defaultValue: 'Tahanan' },
        { name: 'supportEmail', type: 'email', required: true, defaultValue: 'hello@example.com' },
      ],
    },
    { name: 'announcement', type: 'text' },
    {
      type: 'row',
      fields: [
        {
          name: 'currency',
          type: 'text',
          required: true,
          defaultValue: 'PHP',
          admin: { readOnly: true },
        },
        {
          name: 'vatRate',
          type: 'number',
          required: true,
          defaultValue: 12,
          min: 0,
          max: 100,
          admin: { description: 'VAT percentage included in listed prices.' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'flatRateCentavos',
          type: 'number',
          required: true,
          defaultValue: 12000,
          min: 0,
          admin: { description: 'Fallback delivery fee in centavos.' },
        },
        {
          name: 'freeShippingThresholdCentavos',
          type: 'number',
          min: 0,
          admin: { description: 'Set 0 to disable free shipping.' },
        },
      ],
    },
    {
      name: 'payments',
      type: 'group',
      fields: [
        { name: 'codEnabled', type: 'checkbox', defaultValue: true },
        {
          name: 'codMaxCentavos',
          type: 'number',
          defaultValue: 500000,
          min: 0,
          admin: { description: 'Maximum order total allowed for cash on delivery.' },
        },
        { name: 'onlinePaymentEnabled', type: 'checkbox', defaultValue: true },
      ],
    },
    {
      name: 'social',
      type: 'group',
      fields: [
        { name: 'facebook', type: 'text' },
        { name: 'instagram', type: 'text' },
      ],
    },
    {
      name: 'chatbot',
      type: 'group',
      fields: [
        { name: 'messengerEnabled', type: 'checkbox', defaultValue: true },
        { name: 'instagramEnabled', type: 'checkbox', defaultValue: true },
        {
          name: 'tone',
          type: 'select',
          defaultValue: 'taglish',
          options: [
            { label: 'English', value: 'english' },
            { label: 'Taglish', value: 'taglish' },
            { label: 'Tagalog', value: 'tagalog' },
          ],
        },
        {
          name: 'handoffMessage',
          type: 'textarea',
          defaultValue: 'I’m connecting you to a human from our team.',
        },
        { name: 'metaPageId', type: 'text', admin: { description: 'Messenger Page ID (not a secret).' } },
      ],
    },
  ],
}
