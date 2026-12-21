import { useEffect, useState } from 'react'
import { Loader2, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useCart } from '../contexts/CartContext'
import { ProductImage } from './ProductImage'
import { formatCurrency } from '../lib/currency'
import { toProduct } from '../types/product'
import { productPath, variantImages } from '../types/variants'
import { Button } from './ui/button'
import { ScrollArea } from './ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet'
import { dismissToastsByTitle, toast } from './ui/toaster'

export function CartSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { cart, subtotalCentavos, updateItem, removeItem } = useCart()
  const navigate = useNavigate()
  const [pendingItemId, setPendingItemId] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) dismissToastsByTitle('Added to cart')
  }, [isOpen])

  const items = cart?.items ?? []

  const handleCheckout = () => {
    onClose()
    navigate('/checkout')
  }

  const changeQuantity = async (itemId: string, next: number) => {
    try {
      setPendingItemId(itemId)
      await updateItem(itemId, next)
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update quantity',
        variant: 'destructive',
      })
    } finally {
      setPendingItemId(null)
    }
  }

  const handleRemove = async (itemId: string) => {
    try {
      setPendingItemId(itemId)
      await removeItem(itemId)
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to remove item',
        variant: 'destructive',
      })
    } finally {
      setPendingItemId(null)
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={onClose}>
      <SheetContent className="w-full sm:max-w-md h-dvh p-0 flex flex-col border-none rounded-none">
        <SheetHeader className="p-8 border-b border-border">
          <SheetTitle className="text-2xl font-bold uppercase tracking-tighter">Your Bag</SheetTitle>
            <SheetDescription className="sr-only">Items in your shopping bag</SheetDescription>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <ShoppingBag className="w-12 h-12 mb-6 text-muted-foreground stroke-1" />
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Your bag is empty
            </p>
            <Button onClick={onClose} variant="link" className="mt-4 text-xs font-bold uppercase tracking-[0.2em]">
              Continue Shopping
            </Button>
          </div>
        ) : (
          <>
            <ScrollArea className="min-h-0 flex-1 px-8">
              <div className="py-8 space-y-12">
                {items.map((item) => {
                  const product = toProduct(item.product)
                  const variant = product.variants.find((entry) => String(entry.id) === String(item.variantId))
                  const isPending = pendingItemId === item.id
                  return (
                    <div key={item.id} className={`flex gap-6 transition-opacity ${isPending ? 'opacity-60' : ''}`}>
                      <button
                        type="button"
                        disabled={isPending}
                        className="w-24 aspect-[3/4] bg-secondary overflow-hidden cursor-pointer disabled:cursor-wait"
                        onClick={() => {
                          onClose()
                          navigate(productPath(product, variant))
                        }}
                      >
                        <ProductImage src={variantImages(product, variant)[0]} alt={product.name} className="w-full h-full object-cover" />
                      </button>
                      <div className="flex-1 flex flex-col justify-between py-1">
                        <div>
                          <div className="flex justify-between items-start mb-1">
                            <button
                              type="button"
                              onClick={() => {
                                onClose()
                                navigate(productPath(product, variant))
                              }}
                              className="text-left text-xs font-bold uppercase tracking-tight hover:underline"
                            >
                              {product.name}
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleRemove(item.id)}
                              className="text-muted-foreground hover:text-foreground disabled:cursor-wait"
                              aria-label="Remove from bag"
                            >
                              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                            </button>
                          </div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-widest">
                            {item.variantName}
                          </p>
                        </div>

                        <div className="flex justify-between items-end">
                          <div className="flex items-center gap-4">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => changeQuantity(item.id, item.quantity - 1)}
                              className="p-1 hover:bg-secondary transition-colors disabled:cursor-wait"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-bold min-w-4 text-center">{item.quantity}</span>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => changeQuantity(item.id, item.quantity + 1)}
                              className="p-1 hover:bg-secondary transition-colors disabled:cursor-wait"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <p className="text-sm font-bold tracking-tighter">
                            {formatCurrency(item.unitPriceCentavos * item.quantity)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </ScrollArea>

            <div className="p-8 border-t border-border bg-secondary">
              <div className="space-y-4 mb-8">
                <div className="flex justify-between text-xs font-bold uppercase tracking-widest">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotalCentavos)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  <span>Shipping</span>
                  <span>Calculated at checkout</span>
                </div>
                <div className="border-t border-border pt-4 flex justify-between text-lg font-bold uppercase tracking-tighter">
                  <span>Total</span>
                  <span>{formatCurrency(subtotalCentavos)}</span>
                </div>
              </div>
              <Button
                onClick={handleCheckout}
                className="w-full h-14 rounded-none bg-black text-white text-xs font-bold uppercase tracking-[0.3em] hover:bg-zinc-800"
              >
                Checkout
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
