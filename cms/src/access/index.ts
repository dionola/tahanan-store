import type { Access, FieldAccess } from 'payload'

export type AdminRole = 'owner' | 'staff' | 'support'

type AdminUser = {
  id?: string | number
  role?: AdminRole
} | null

export function hasRole(user: unknown, roles: AdminRole[]): boolean {
  const role = (user as AdminUser)?.role
  return Boolean(role && roles.includes(role))
}

export const anyone: Access = () => true

export const adminOnly: Access = ({ req }) => hasRole(req.user, ['owner'])

export const staffOnly: Access = ({ req }) => hasRole(req.user, ['owner', 'staff'])

export const anyAdmin: Access = ({ req }) =>
  hasRole(req.user, ['owner', 'staff', 'support'])

export const publishedOrStaff: Access = ({ req }) => {
  if (hasRole(req.user, ['owner', 'staff', 'support'])) return true
  return { status: { equals: 'published' } }
}

export const publishedOnly: Access = ({ req }) => {
  if (hasRole(req.user, ['owner', 'staff'])) return true
  return { status: { equals: 'published' } }
}

export const ownerOrSelf: Access = ({ req, id }) => {
  if (hasRole(req.user, ['owner'])) return true
  const userId = (req.user as AdminUser)?.id
  return userId !== undefined && String(userId) === String(id)
}

export const ownerFieldOnly: FieldAccess = ({ req }) => hasRole(req.user, ['owner'])

export const staffFieldOnly: FieldAccess = ({ req }) =>
  hasRole(req.user, ['owner', 'staff'])
