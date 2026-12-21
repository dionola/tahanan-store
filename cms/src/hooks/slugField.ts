import type { FieldHook } from 'payload'
import { slugify } from '../lib/slugify'

type SlugSource = {
  title?: string
  name?: string
  slug?: string
}

export const slugFieldHook: FieldHook = ({ data, siblingData, value }) => {
  if (typeof value === 'string' && value.length > 0) return slugify(value)
  const source = (siblingData ?? data ?? {}) as SlugSource
  const label = source.title ?? source.name ?? ''
  return slugify(label)
}
