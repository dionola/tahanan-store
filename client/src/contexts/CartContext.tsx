import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import {
  addToCart,
  type Cart,
  type CartResponse,
  clearCart as clearCartRequest,
  getCart,
  mergeCart,
  removeCartItem,
  updateCartItem,
} from '../services/customer'
import { useAuth } from './AuthContext'

interface CartContextType {
  cart: Cart | null
  count: number
  subtotalCentavos: number
  loading: boolean
  error: string | null
  addItem: (productId: string, quantity?: number, variantId?: string) => Promise<void>
  updateItem: (itemId: string, quantity: number) => Promise<void>
  removeItem: (itemId: string) => Promise<void>
  clearCart: () => Promise<void>
  refreshCart: () => Promise<void>
}

const CartContext = createContext<CartContextType | undefined>(undefined)

export function CartProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [cart, setCart] = useState<Cart | null>(null)
  const [count, setCount] = useState(0)
  const [subtotalCentavos, setSubtotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const apply = useCallback((response: CartResponse) => {
    setCart(response.cart)
    setCount(response.count)
    setSubtotal(response.subtotalCentavos)
  }, [])

  const refreshCart = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      apply(await getCart())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cart')
    } finally {
      setLoading(false)
    }
  }, [apply])

  useEffect(() => {
    const load = async () => {
      if (isAuthenticated) {
        try {
          apply(await mergeCart())
          return
        } catch {
          // Fall through to a normal refresh.
        }
      }
      await refreshCart()
    }
    void load()
  }, [isAuthenticated, apply, refreshCart])

  const addItem = useCallback(
    async (productId: string, quantity = 1, variantId?: string) => {
      setLoading(true)
      try {
        apply(await addToCart(productId, variantId ?? '', quantity))
      } finally {
        setLoading(false)
      }
    },
    [apply],
  )

  const updateItem = useCallback(
    async (itemId: string, quantity: number) => {
      setLoading(true)
      try {
        apply(await updateCartItem(itemId, quantity))
      } finally {
        setLoading(false)
      }
    },
    [apply],
  )

  const removeItem = useCallback(
    async (itemId: string) => {
      setLoading(true)
      try {
        apply(await removeCartItem(itemId))
      } finally {
        setLoading(false)
      }
    },
    [apply],
  )

  const clearCart = useCallback(async () => {
    setLoading(true)
    try {
      apply(await clearCartRequest())
    } finally {
      setLoading(false)
    }
  }, [apply])

  return (
    <CartContext.Provider
      value={{
        cart,
        count,
        subtotalCentavos,
        loading,
        error,
        addItem,
        updateItem,
        removeItem,
        clearCart,
        refreshCart,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const context = useContext(CartContext)
  if (context === undefined) throw new Error('useCart must be used within a CartProvider')
  return context
}
