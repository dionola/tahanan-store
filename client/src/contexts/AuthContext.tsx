import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import {
  type Customer,
  getCustomer,
  googleSignIn,
  mergeCart,
  mockSignIn,
  signOut as apiSignOut,
} from '../services/customer'

interface AuthContextType {
  customer: Customer | null
  isAuthenticated: boolean
  loading: boolean
  signInWithGoogle: (credential: string, consentVersion?: string) => Promise<void>
  signInAsDemo: (email?: string) => Promise<Customer>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
  signInOpen: boolean
  setSignInOpen: (open: boolean) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [loading, setLoading] = useState(true)

  const [signInOpen, setSignInOpen] = useState(false)

  const refresh = useCallback(async () => {
    const next = await getCustomer()
    setCustomer(next)
  }, [])

  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])

  const signInWithGoogle = useCallback(
    async (credential: string, consentVersion?: string) => {
      const next = await googleSignIn(credential, consentVersion)
      setCustomer(next)
      await mergeCart().catch(() => undefined)
    },
    [],
  )

  const signInAsDemo = useCallback(async (email?: string) => {
    const next = await mockSignIn(email)
    setCustomer(next)
    await mergeCart().catch(() => undefined)
    return next
  }, [])

  const signOut = useCallback(async () => {
    await apiSignOut()
    setCustomer(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        customer,
        signInOpen,
        setSignInOpen,
        isAuthenticated: Boolean(customer),
        loading,
        signInWithGoogle,
        signInAsDemo,
        signOut,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
