import { describe, expect, it } from 'vitest'

import { FAQS, KEY, PAGES, PAGE_URLS, POLICIES, POLICY_URLS, peso, richTextFromSections } from '../src/seed/knowledge'
import { richTextToPlain } from '../src/search/embedding'

const allText = [
  ...FAQS.map((f) => f.answer),
  ...POLICIES.flatMap((p) => p.sections.flatMap((s) => s.paragraphs)),
  ...PAGES.flatMap((p) => p.sections.flatMap((s) => s.paragraphs)),
]

describe('knowledge base data', () => {
  it('has unique faq slugs and questions, and non-empty answers', () => {
    expect(new Set(FAQS.map((f) => f.slug)).size).toBe(FAQS.length)
    expect(new Set(FAQS.map((f) => f.question)).size).toBe(FAQS.length)
    for (const faq of FAQS) {
      expect(faq.answer.trim().length).toBeGreaterThan(20)
      expect(faq.question.endsWith('?') || faq.question.endsWith('.')).toBe(true)
    }
    expect(FAQS.length).toBeGreaterThanOrEqual(40)
  })

  it('has unique policy and page slugs with content, and routable urls', () => {
    expect(new Set(POLICIES.map((p) => p.slug)).size).toBe(POLICIES.length)
    expect(new Set(PAGES.map((p) => p.slug)).size).toBe(PAGES.length)
    expect(POLICIES.length).toBeGreaterThanOrEqual(6)
    for (const policy of POLICIES) {
      expect(policy.sections.length).toBeGreaterThanOrEqual(3)
      expect(POLICY_URLS[policy.slug]).toMatch(/^\//)
    }
    expect(Object.keys(PAGE_URLS).every((slug) => PAGES.some((p) => p.slug === slug))).toBe(true)
  })

  it('only mentions peso amounts from the key constants (no contradictions)', () => {
    const allowed = new Set([KEY.flatFee, KEY.freeShippingFrom, KEY.codMax, KEY.codFee, KEY.giftWrap, KEY.welcomeMin].map(peso))
    for (const text of allText) {
      for (const match of text.match(/PHP \d{1,3}(?:,\d{3})*/g) ?? []) expect(allowed.has(match), `${match} in: ${text}`).toBe(true)
    }
  })

  it('states the key numbers consistently', () => {
    const find = (slug: string) => FAQS.find((f) => f.slug === slug)!.answer
    expect(find('shipping-fee')).toContain(peso(KEY.flatFee))
    expect(find('free-shipping')).toContain(peso(KEY.freeShippingFrom))
    expect(find('cod-limit')).toContain(peso(KEY.codMax))
    expect(find('gift-wrap')).toContain(peso(KEY.giftWrap))
    expect(find('return-window')).toContain(`${KEY.returnDays} days`)
    expect(find('warranty')).toContain(`${KEY.warrantyMonths} months`)
    const shippingPolicy = POLICIES.find((p) => p.slug === 'shipping-policy')!
    const text = shippingPolicy.sections.flatMap((s) => s.paragraphs).join(' ')
    expect(text).toContain(peso(KEY.flatFee))
    expect(text).toContain(peso(KEY.freeShippingFrom))
    expect(text).toContain(KEY.etaMetro)
    const returns = POLICIES.find((p) => p.slug === 'returns-refund-policy')!.sections.flatMap((s) => s.paragraphs).join(' ')
    expect(returns).toContain(KEY.refundEwallet)
    expect(returns).toContain(KEY.refundCard)
  })

  it('renders lexical rich text that the indexer can flatten', () => {
    const plain = richTextToPlain(richTextFromSections(POLICIES[0].sections))
    expect(plain).toContain(POLICIES[0].sections[0].heading)
    expect(plain).toContain(POLICIES[0].sections[1].paragraphs[0].slice(0, 30))
  })
})
