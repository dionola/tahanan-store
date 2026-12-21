import { afterEach, describe, expect, it, vi } from 'vitest'

import { getTurnstileToken } from './turnstile'

afterEach(() => {
  delete window.turnstile
  document.head.innerHTML = ''
})

/** The rejection as text. `rejects.toThrow` has twice compared against '' on CI only. */
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => 'did not reject',
    (error: unknown) => String(error),
  )

describe('getTurnstileToken', () => {
  it('returns nothing when no site key is configured', async () => {
    expect(await getTurnstileToken(undefined)).toBeUndefined()
  })

  it('renders an interaction-only widget and resolves its token', async () => {
    const remove = vi.fn()
    window.turnstile = {
      render: (_el, options) => {
        expect(options).toMatchObject({ sitekey: 'site', action: 'chat', appearance: 'interaction-only' })
        setTimeout(() => options.callback('tok'))
        return 'w1'
      },
      remove,
    }
    expect(await getTurnstileToken('site')).toBe('tok')
    expect(remove).toHaveBeenCalledWith('w1')
    expect(document.body.children).toHaveLength(0)
  })

  it('rejects on widget errors', async () => {
    window.turnstile = {
      render: (_el, options) => {
        setTimeout(() => options['error-callback']())
        return 'w2'
      },
      remove: vi.fn(),
    }
    expect(await failure(getTurnstileToken('site'))).toMatch(/Human check failed/)
  })

  it('loads the script when needed and fails if it does not load', async () => {
    const pending = getTurnstileToken('site')
    const script = document.head.querySelector('script') as HTMLScriptElement
    expect(script.src).toContain('challenges.cloudflare.com/turnstile')
    script.onerror?.(new Event('error'))
    expect(await failure(pending)).toMatch(/Could not load/)

    const loaded = getTurnstileToken('site')
    ;(document.head.querySelectorAll('script')[1] as HTMLScriptElement).onload?.(new Event('load'))
    expect(await failure(loaded)).toMatch(/Could not load/)
  })
})
