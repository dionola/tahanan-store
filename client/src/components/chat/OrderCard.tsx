import { Link } from 'react-router-dom'

import type { ChatOrder } from '../../lib/chatStream'
import { ProductImage } from '../ProductImage'
import { formatMoney, toAppPath } from './chatLinks'

type Props = {
  order: ChatOrder
  /** Sends a follow-up chat message ("Cancel order X"), used by the action buttons. */
  onAsk?: (text: string) => void
  disabled?: boolean
}

export function OrderCard({ order, onAsk, disabled }: Props) {
  const label = order.statusLabel || order.status?.replace(/_/g, ' ') || 'Status unavailable'
  const total = formatMoney(order.total)
  const reference = order.orderNumber ?? (order.id !== undefined ? String(order.id) : '')
  const items = order.items ?? []
  return (
    <section aria-label={`Order ${reference || 'status'}`} className="mt-2 w-full border border-border bg-background text-xs">
      <header className="flex items-center justify-between gap-2 border-b border-border p-2">
        <p className="font-bold uppercase tracking-widest">{reference ? `Order ${reference}` : 'Your order'}</p>
        <span className="bg-black px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white">{label}</span>
      </header>
      {items.length > 0 && (
        <ul className="divide-y divide-border">
          {items.map((item, index) => {
            const content = (
              <>
                <div className="h-10 w-10 shrink-0 overflow-hidden bg-secondary">
                  <ProductImage src={item.image ?? undefined} alt="" className="h-full w-full object-cover" />
                </div>
                <span className="min-w-0 flex-1 truncate">{item.title ?? 'Item'}</span>
                {item.qty !== undefined && <span className="text-muted-foreground">×{item.qty}</span>}
              </>
            )
            return (
              <li key={`${item.title}-${index}`}>
                {item.url ? (
                  <Link to={toAppPath(item.url)} className="flex items-center gap-2 p-2 hover:bg-secondary">
                    {content}
                  </Link>
                ) : (
                  <div className="flex items-center gap-2 p-2">{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {(total || order.address) && (
        <dl className="space-y-1 border-t border-border p-2 text-[11px]">
          {total && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-bold">{total}</dd>
            </div>
          )}
          {order.address && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Ship to</dt>
              <dd className="text-right">{order.address}</dd>
            </div>
          )}
        </dl>
      )}
      {onAsk && (order.canCancel || order.canChangeAddress) && (
        <div className="flex gap-2 border-t border-border p-2">
          {order.canChangeAddress && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAsk(`I want to change the delivery address for order ${reference}`)}
              className="h-8 flex-1 border border-black text-[10px] font-bold uppercase tracking-widest disabled:opacity-50"
            >
              Change address
            </button>
          )}
          {order.canCancel && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAsk(`I want to cancel order ${reference}`)}
              className="h-8 flex-1 border border-black text-[10px] font-bold uppercase tracking-widest disabled:opacity-50"
            >
              Cancel order
            </button>
          )}
        </div>
      )}
    </section>
  )
}
