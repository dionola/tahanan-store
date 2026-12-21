/** Invisible-by-default Cloudflare Turnstile token for starting a chat (action "chat").
 * Returns undefined when no site key is configured (local and mock runs). */

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      action: string
      appearance: 'interaction-only'
      callback: (token: string) => void
      'error-callback': () => void
    },
  ) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

function loadScript(doc: Document): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load the human check.'))
    doc.head.appendChild(script)
  })
}

export async function getTurnstileToken(
  siteKey: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY,
  doc: Document = document,
): Promise<string | undefined> {
  if (!siteKey) return undefined
  if (!window.turnstile) await loadScript(doc)
  const api = window.turnstile
  if (!api) throw new Error('Could not load the human check.')
  const container = doc.createElement('div')
  container.style.position = 'fixed'
  container.style.bottom = '6rem'
  container.style.right = '1rem'
  container.style.zIndex = '70'
  doc.body.appendChild(container)
  try {
    return await new Promise<string>((resolve, reject) => {
      const id = api.render(container, {
        sitekey: siteKey,
        action: 'chat',
        appearance: 'interaction-only',
        callback: (token) => {
          api.remove(id)
          resolve(token)
        },
        'error-callback': () => reject(new Error('Human check failed. Please try again.')),
      })
    })
  } finally {
    container.remove()
  }
}
