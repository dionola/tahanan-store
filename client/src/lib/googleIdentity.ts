export type GoogleCredentialResponse = { credential?: string }

type GoogleAccounts = {
  initialize: (options: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_black' | 'filled_blue'
      size?: 'large' | 'medium' | 'small'
      shape?: 'rectangular' | 'pill'
      text?: 'signin_with' | 'signup_with' | 'continue_with'
      width?: number
    },
  ) => void
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccounts } }
  }
}

let scriptPromise: Promise<void> | null = null

function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load Google sign-in'))
    document.head.appendChild(script)
  })
  return scriptPromise
}

export async function renderGoogleButton(
  element: HTMLElement,
  onCredential: (credential: string) => void,
): Promise<void> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) throw new Error('Google sign-in is not configured')
  await loadScript()
  const accounts = window.google?.accounts?.id
  if (!accounts) throw new Error('Google sign-in is unavailable')
  accounts.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) onCredential(response.credential)
    },
  })
  accounts.renderButton(element, {
    theme: 'filled_black',
    size: 'large',
    shape: 'rectangular',
    text: 'continue_with',
    width: 300,
  })
}
