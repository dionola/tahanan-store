import type { CollectionConfig } from 'payload'

import { adminOnly, hasRole, ownerFieldOnly, ownerOrSelf } from '../access'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['name', 'email', 'role', 'active'],
    group: 'Settings',
  },
  auth: true,
  access: {
    create: ({ req }) => !req.user || hasRole(req.user, ['owner']),
    read: ownerOrSelf,
    update: ownerOrSelf,
    delete: adminOnly,
    admin: ({ req }) => hasRole(req.user, ['owner', 'staff', 'support']),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'staff',
      options: [
        { label: 'Owner', value: 'owner' },
        { label: 'Staff', value: 'staff' },
        { label: 'Support', value: 'support' },
      ],
      access: { update: ownerFieldOnly },
      saveToJWT: true,
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      access: { update: ownerFieldOnly },
    },
  ],
  timestamps: true,
}
