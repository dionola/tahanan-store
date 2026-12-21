const SECRET_KEY = /password|token|secret|authorization|apiKey/i

export function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitize)
  if (!value || typeof value !== 'object') return value

  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) continue
    result[key] = sanitize(entry)
  }
  return result
}
