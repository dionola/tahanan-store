/** The agent's W3C trace id (x-trace-id), so a CMS error log can be matched to the Langfuse
 * trace and the agent's Sentry event. Anything that isn't 32 hex characters is dropped, so a
 * caller can't inject text into logs. */
export function traceIdFrom(value: string | null | undefined): string | undefined {
  return value && /^[0-9a-f]{32}$/.test(value) ? value : undefined
}
