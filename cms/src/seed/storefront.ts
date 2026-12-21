import type { Payload } from 'payload'

import { seedKnowledge } from './knowledge'

const HERO_IMAGE =
  'https://image.hm.com/assets/hm/4d/17/4d178ef8d7ae0bb92748abccf79a53bf58f6b4a3.jpg?imwidth=2160'

/**
 * Applies the Tahanan storefront copy and hero after a catalog import. Kept
 * separate from the product import so both the v1 importer and the committed
 * fixture produce the same storefront.
 */
export async function applyStorefrontDefaults(payload: Payload): Promise<void> {
  await payload.updateGlobal({
    slug: 'settings',
    data: {
      storeName: 'Tahanan',
      supportEmail: 'hello@tahanan.example',
      announcement: 'Home essentials selected for longevity, utility, and aesthetic permanence.',
    },
    overrideAccess: true,
  })

  await seedKnowledge(payload)

  const existing = await payload.find({
    collection: 'banners',
    where: { placement: { equals: 'home-hero' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const banner = {
    title: 'The Art of Living Well',
    placement: 'home-hero',
    eyebrow: 'Home essentials',
    body: 'A curated selection of home essentials designed for longevity, utility, and aesthetic permanence.',
    linkLabel: 'View Collection — 2026',
    linkUrl: '/#catalog',
    externalImageUrl: HERO_IMAGE,
    active: true,
    sortOrder: 0,
  }
  if (existing.docs[0]) {
    await payload.update({
      collection: 'banners',
      id: existing.docs[0].id,
      data: banner as never,
      overrideAccess: true,
    })
  } else {
    await payload.create({
      collection: 'banners',
      data: banner as never,
      overrideAccess: true,
    })
  }
}
