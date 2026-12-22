import Link from 'next/link'
import React from 'react'

import { hasRole } from '../access'
import AiBudgetCard from './AiBudgetCard'

type AdminProps = {
  initPageResult: {
    req: {
      user?: unknown
      payload: {
        find: (args: Record<string, unknown>) => Promise<{ docs: Array<Record<string, unknown>> }>
      }
    }
  }
}

const peso = (centavos: number) => `PHP ${(centavos / 100).toFixed(2)}`

export default async function Dashboard({ initPageResult }: AdminProps) {
  const { payload, user } = initPageResult.req
  const orders = await payload.find({
    collection: 'orders',
    limit: 500,
    depth: 2,
    overrideAccess: true,
  })
  const products = await payload.find({
    collection: 'products',
    where: { status: { equals: 'published' } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })

  const paidStatuses = new Set(['paid', 'confirmed', 'preparing', 'shipped', 'delivered'])
  const revenue = orders.docs
    .filter((order) => paidStatuses.has(String(order.status)))
    .reduce((sum, order) => sum + Number(order.totalCentavos ?? 0), 0)
  const byStatus = orders.docs.reduce<Record<string, number>>((acc, order) => {
    const status = String(order.status ?? 'unknown')
    acc[status] = (acc[status] ?? 0) + 1
    return acc
  }, {})

  const productTotals = new Map<string, { title: string; quantity: number; revenue: number }>()
  for (const order of orders.docs) {
    if (!paidStatuses.has(String(order.status))) continue
    const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
    for (const item of items) {
      const title = String(
        typeof item.product === 'object' && item.product
          ? (item.product as { title?: string }).title ?? 'Product'
          : 'Product',
      )
      const current = productTotals.get(title) ?? { title, quantity: 0, revenue: 0 }
      current.quantity += Number(item.quantity ?? 0)
      current.revenue += Number(item.lineTotalCentavos ?? 0)
      productTotals.set(title, current)
    }
  }
  const topProducts = [...productTotals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5)

  const lowStock = products.docs.flatMap((product) => {
    const variants = Array.isArray(product.variants)
      ? (product.variants as Array<{ name?: string; stock?: number }>)
      : []
    return variants
      .filter((variant) => (variant.stock ?? 0) <= Number(product.lowStockThreshold ?? 5))
      .map((variant) => ({
        title: String(product.title ?? 'Product'),
        variant: variant.name ?? 'Default',
        stock: variant.stock ?? 0,
      }))
  }).slice(0, 10)

  const card: React.CSSProperties = {
    border: '1px solid var(--theme-elevation-150)',
    padding: '20px',
    background: 'var(--theme-elevation-0)',
  }
  const heading: React.CSSProperties = {
    textTransform: 'uppercase',
    letterSpacing: '0.16em',
    fontSize: '10px',
    color: 'var(--theme-elevation-400)',
    marginBottom: '12px',
  }

  return (
    <div style={{ padding: '32px', display: 'grid', gap: '24px' }}>
      <header>
        <h1 style={{ margin: 0, fontSize: '32px' }}>Store pulse</h1>
        <p style={{ color: 'var(--theme-elevation-400)', marginTop: '6px' }}>
          Live snapshot from orders and inventory.
        </p>
      </header>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
        <div style={card}>
          <div style={heading}>Revenue</div>
          <div style={{ fontSize: '28px', fontWeight: 700 }}>{peso(revenue)}</div>
        </div>
        <div style={card}>
          <div style={heading}>Orders</div>
          <div style={{ fontSize: '28px', fontWeight: 700 }}>{orders.docs.length}</div>
        </div>
        <div style={card}>
          <div style={heading}>Awaiting payment</div>
          <div style={{ fontSize: '28px', fontWeight: 700 }}>{byStatus.pending_payment ?? 0}</div>
        </div>
        <div style={card}>
          <div style={heading}>Low stock SKUs</div>
          <div style={{ fontSize: '28px', fontWeight: 700 }}>{lowStock.length}</div>
        </div>
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div style={card}>
          <div style={heading}>Orders by status</div>
          {Object.entries(byStatus).map(([status, count]) => (
            <div key={status} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
              <span>{status.replace('_', ' ')}</span>
              <strong>{count}</strong>
            </div>
          ))}
        </div>

        <div style={card}>
          <div style={heading}>Top products</div>
          {topProducts.length === 0 && <p>No sales yet.</p>}
          {topProducts.map((product) => (
            <div key={product.title} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', gap: '12px' }}>
              <span>{product.title} · {product.quantity}</span>
              <strong>{peso(product.revenue)}</strong>
            </div>
          ))}
        </div>
      </section>

      <AiBudgetCard card={card} heading={heading} canEdit={hasRole(user, ['owner'])} />

      <section style={card}>
        <div style={heading}>Low stock</div>
        {lowStock.length === 0 && <p>Everything is above threshold.</p>}
        {lowStock.map((variant) => (
          <div key={`${variant.title}-${variant.variant}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
            <span>{variant.title} · {variant.variant}</span>
            <strong style={{ color: variant.stock === 0 ? 'var(--theme-error-500)' : 'var(--theme-warning-500)' }}>
              {variant.stock} left
            </strong>
          </div>
        ))}
      </section>

      <section style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <Link href="/admin/collections/orders" style={{ textDecoration: 'underline' }}>Open orders</Link>
        <Link href="/admin/collections/products" style={{ textDecoration: 'underline' }}>Open products</Link>
        <Link href="/admin/collections/notifications" style={{ textDecoration: 'underline' }}>Open notifications</Link>
      </section>
    </div>
  )
}
