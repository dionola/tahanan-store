import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderGoogleButton } from './googleIdentity'

afterEach(() => {
  vi.unstubAllEnvs()
  delete window.google
  document.head.innerHTML = ''
})

describe('renderGoogleButton', () => {
  it('initializes Google and forwards the credential', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-id')
    const initialize = vi.fn()
    const renderButton = vi.fn()
    const callbackRef: { current?: (response: { credential?: string }) => void } = {}
    initialize.mockImplementation((options) => {
      callbackRef.current = options.callback
    })
    window.google = { accounts: { id: { initialize, renderButton } } }

    const element = document.createElement('div')
    const onCredential = vi.fn()
    await renderGoogleButton(element, onCredential)

    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'client-id' }),
    )
    expect(renderButton).toHaveBeenCalledWith(element, expect.any(Object))
    callbackRef.current?.({ credential: 'google-credential' })
    expect(onCredential).toHaveBeenCalledWith('google-credential')
    callbackRef.current?.({})
    expect(onCredential).toHaveBeenCalledTimes(1)
  })

  it('rejects when the loaded library has no account API', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-id')
    window.google = { accounts: {} } as never
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLScriptElement) node.onload?.(new Event('load'))
      return node
    })
    await expect(renderGoogleButton(document.createElement('div'), vi.fn())).rejects.toMatchObject({ message: 'Google sign-in is unavailable' })
  })

  it('rejects when no client id is configured', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')
    await expect(renderGoogleButton(document.createElement('div'), vi.fn())).rejects.toMatchObject({ message: 'Google sign-in is not configured' })
  })

  it('rejects when the Google library does not load', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-id')
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLScriptElement) node.onload?.(new Event('load'))
      return node
    })
    await expect(renderGoogleButton(document.createElement('div'), vi.fn())).rejects.toMatchObject({ message: 'Google sign-in is unavailable' })
  })
})
