import { describe, expect, it } from 'vitest'

import { citationLabel, dropRepeatedSentences, stripStrayAsterisks } from './chatText'

describe('chat text clean-up', () => {
  it('drops a refusal that is repeated in one reply', () => {
    const refusal = "Sorry, I can't help with that. I can help you find products, check orders or answer shop questions."
    expect(dropRepeatedSentences(`${refusal} ${refusal}`)).toBe(refusal)
    expect(dropRepeatedSentences(`${refusal}\n${refusal}`)).toBe(`${refusal}\n`)
  })

  it('keeps short and distinct sentences', () => {
    expect(dropRepeatedSentences('Yes. Yes. It ships free over 3,000 pesos.')).toBe('Yes. Yes. It ships free over 3,000 pesos.')
  })

  it('removes raw asterisks', () => {
    expect(stripStrayAsterisks('this is *nice* and ** odd')).toBe('this is nice and  odd')
  })
})

describe('citationLabel', () => {
  it('labels policy sources by the page they link to', () => {
    expect(citationLabel({ title: 'Payment Policy', url: 'https://x.test/faq#payment' })).toBe('FAQ: Payments')
    expect(citationLabel({ title: 'Terms of Sale', url: '/faq' })).toBe('FAQ')
    expect(citationLabel({ title: 'Store information', url: 'https://x.test/about' })).toBe('About us')
  })

  it('leaves other titles alone', () => {
    expect(citationLabel({ title: 'How long does delivery take?', url: '/faq#shipping' })).toBe('How long does delivery take?')
    expect(citationLabel({ title: 'Shipping Policy', url: '/shipping' })).toBe('Shipping Policy')
  })
})
