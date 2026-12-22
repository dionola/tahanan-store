import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '../contexts/AuthContext'
import { renderGoogleButton } from '../lib/googleIdentity'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'

const GOOGLE_ENABLED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
const PUBLIC_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'
const DEMO_ACCOUNT_KEY = 'tahanan.demo-account'
const MOCK_ENABLED = (import.meta.env.DEV || PUBLIC_DEMO) && !GOOGLE_ENABLED

export function AuthModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { signInWithGoogle, signInAsDemo } = useAuth()
  const buttonRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [email, setEmail] = useState('demo@tahanan.example')

  useEffect(() => {
    if (!isOpen || !buttonRef.current || MOCK_ENABLED) return
    buttonRef.current.innerHTML = ''
    setError(null)
    renderGoogleButton(buttonRef.current, async (credential) => {
      setPending(true)
      try {
        await signInWithGoogle(credential)
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign-in failed')
      } finally {
        setPending(false)
      }
    }).catch((err) => setError(err instanceof Error ? err.message : 'Sign-in unavailable'))
  }, [isOpen, onClose, signInWithGoogle])

  const handleMockSignIn = async (event: React.FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      if (PUBLIC_DEMO) {
        // The server hands out a private account; remembering it lets this browser come back to it.
        const account = await signInAsDemo(localStorage.getItem(DEMO_ACCOUNT_KEY) ?? undefined)
        if (account.email) localStorage.setItem(DEMO_ACCOUNT_KEY, account.email)
      } else {
        await signInAsDemo(email)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mock sign-in failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="rounded-none border-border sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold uppercase tracking-tighter">Sign in</DialogTitle>
          <DialogDescription>
            {PUBLIC_DEMO && MOCK_ENABLED
              ? 'This is a demo store, so there is no password. You get a private account on this browser to try the wishlist, reviews and order history.'
              : 'Use your Google account to keep your bag, wishlist and orders together.'}
          </DialogDescription>
        </DialogHeader>

        <div className="py-6 flex flex-col items-center gap-4">
          {pending ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : MOCK_ENABLED ? (
            <form onSubmit={handleMockSignIn} className="w-full space-y-3">
              {!PUBLIC_DEMO && <div>
                <Label htmlFor="mock-email" className="text-[10px] uppercase tracking-widest">
                  Local mock customer
                </Label>
                <Input
                  id="mock-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-2 h-11 rounded-none"
                  required
                />
              </div>}
              <Button type="submit" className="w-full h-11 rounded-none uppercase tracking-widest text-xs">
                Continue as demo customer
              </Button>
              {!PUBLIC_DEMO && (
                <p className="text-[10px] text-muted-foreground text-center uppercase tracking-widest">
                  Local mock sign-in. Add a Google client ID to test the real flow.
                </p>
              )}
            </form>
          ) : (
            <div ref={buttonRef} />
          )}
          {error && <p className="text-xs text-destructive text-center">{error}</p>}
        </div>

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          By continuing, you agree to our{' '}
          <Link to="/privacy" onClick={onClose} className="underline">Privacy Policy</Link>. We store only the details needed to
          fulfil your order, in line with the Data Privacy Act.
        </p>
      </DialogContent>
    </Dialog>
  )
}
