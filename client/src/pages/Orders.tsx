import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Package } from 'lucide-react'

import { Button } from '../components/ui/button'
import { useAuth } from '../contexts/AuthContext'
import { formatCurrency } from '../lib/currency'
import { getMyOrders, type Order } from '../services/checkout'

export default function Orders() {
  const { isAuthenticated, setSignInOpen } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false)
      return
    }
    getMyOrders()
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false))
  }, [isAuthenticated])

  if (!isAuthenticated) {
    return (
      <div className="max-w-[1000px] mx-auto px-6 py-24 text-center">
        <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
        <h1 className="text-2xl font-bold mb-4">Sign in to see your orders</h1>
        <p className="text-sm text-muted-foreground mb-8">
          Guest orders can be opened from the confirmation link sent after checkout.
        </p>
        <div className="flex justify-center gap-3">
          <Button onClick={() => setSignInOpen(true)}>Sign in</Button>
          <Button asChild variant="outline"><Link to="/">Back to the catalog</Link></Button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-[1000px] mx-auto px-6 py-16">
      <h1 className="text-4xl font-bold uppercase tracking-tighter mb-12">Orders</h1>
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-28 border border-border bg-secondary/40 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="border border-border p-16 text-center">
          <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No orders yet.</p>
        </div>
      ) : (
        <div className="border border-border divide-y divide-border">
          {orders.map((order) => (
            <Link
              key={order.id}
              to={`/checkout/return?order=${encodeURIComponent(order.orderNumber)}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-6 hover:bg-secondary/40"
            >
              <div>
                <p className="text-sm font-bold uppercase">{order.orderNumber}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(order.paidAt ?? order.createdAt).toLocaleDateString('en-PH')} ·{' '}
                  {order.items.length} item(s)
                </p>
              </div>
              <div className="flex items-center gap-6">
                <span className="text-[10px] font-bold uppercase tracking-widest border border-border px-3 py-1">
                  {order.status.replace('_', ' ')}
                </span>
                <span className="font-bold">{formatCurrency(order.totalCentavos)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
