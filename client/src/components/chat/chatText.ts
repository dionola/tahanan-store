/** Clean-up for assistant text before it is rendered (display only; memory is unchanged). */

const SENTENCE_BREAK = /(?<=[.!?])\s+/

/** Drop a sentence that already appeared earlier in the same reply (e.g. a refusal said twice). */
export function dropRepeatedSentences(text: string): string {
  const seen = new Set<string>()
  const lines = text.split('\n').map((line) => {
    const kept = line.split(SENTENCE_BREAK).filter((sentence) => {
      const key = sentence.trim().toLowerCase()
      if (key.length < 12) return true
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    return kept.join(' ')
  })
  return lines.join('\n')
}

/** Remove markdown emphasis marks that the widget does not render (*italic*, stray * and **). */
export function stripStrayAsterisks(text: string): string {
  return text.replace(/\*+/g, '')
}

const DESTINATIONS: Record<string, string> = {
  '/faq#payment': 'FAQ: Payments',
  '/faq#account': 'FAQ: Account and privacy',
  '/faq': 'FAQ',
  '/about': 'About us',
  '/returns#warranty': 'Returns: Warranty',
}

const DOCUMENT_TITLE = /policy|terms of sale|store information/i

/**
 * Policy and page sources are stored under their document title ("Payment Policy") but link to
 * a section of an existing storefront page. Label those by where the link really goes.
 */
export function citationLabel(citation: { title: string; url: string }): string {
  if (!DOCUMENT_TITLE.test(citation.title)) return citation.title
  try {
    const parsed = new URL(citation.url, 'https://storefront.invalid')
    return DESTINATIONS[`${parsed.pathname}${parsed.hash}`] ?? citation.title
  } catch {
    return citation.title
  }
}
