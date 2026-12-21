import { createHash } from 'crypto'

export const EMBEDDING_DIM = 1024

const STOPWORDS = new Set([
  'ang', 'ng', 'mga', 'sa', 'na', 'at', 'ay', 'po', 'ba', 'may', 'mayroon',
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'for', 'is', 'are', 'with',
])

export function contentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .split(' ')
    .filter((token) => token.length > 1 && !STOPWORDS.has(token))
}

/**
 * Local, deterministic hashed bag-of-words vector: the offline `local-hash` provider used in
 * tests, CI and mock runs. It is lexical, not semantic (see search/providers.ts).
 */
export function embedText(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIM).fill(0)
  for (const token of tokens(text)) {
    const hash = createHash('sha256').update(token).digest()
    const index = hash.readUInt32BE(0) % EMBEDDING_DIM
    vector[index] += 1
    const second = hash.readUInt32BE(4) % EMBEDDING_DIM
    if (second !== index) vector[second] += 0.5
  }
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1
  return vector.map((value) => Number((value / length).toFixed(6)))
}

export function chunkText(text: string, maxLength = 700, overlap = 80): string[] {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= maxLength) return [clean]

  const sentences = clean.split(/(?<=[.!?])\s+/)
  const chunks: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if ((current + ' ' + sentence).trim().length <= maxLength) {
      current = `${current} ${sentence}`.trim()
      continue
    }
    if (current) chunks.push(current)
    const tail = current.slice(-overlap)
    current = `${tail} ${sentence}`.trim().slice(0, maxLength)
  }
  if (current) chunks.push(current)
  return chunks
}

type LexicalNode = {
  text?: string
  children?: LexicalNode[]
}

export function richTextToPlain(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const wrapper = value as { root?: unknown }
  if (wrapper.root) return richTextToPlain(wrapper.root)
  const node = value as LexicalNode
  if (typeof node.text === 'string') return node.text
  return (node.children ?? []).map(richTextToPlain).filter(Boolean).join(' ')
}
