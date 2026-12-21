import 'dotenv/config'

import { Pool } from 'pg'
import { getPayload } from 'payload'

import config from '../payload.config'

type V1Order = {
  id: number
  user_id: number | null
  total_amount: string
  status: string | null
  promo_id: number | null
  payment_intent_id: string | null
  shipping_address: Record<string, string> | null
  created_at: Date
}

type V1Item = {
  order_id: number
  product_id: number
  quantity: number
  price_at_purchase: string
}

const v1Url = process.env.V1_DATABASE_URL
if (!v1Url) throw new Error('V1_DATABASE_URL is required for the order import')

const payload = await getPayload({ config })
const v1 = new Pool({ connectionString: v1Url, ssl: { rejectUnauthorized: false }, max: 5 })

const { rows: orders } = await v1.query<V1Order>(
  'select id,user_id,total_amount,status,promo_id,payment_intent_id,shipping_address,created_at from orders order by id',
)
const { rows: items } = await v1.query<V1Item>(
  'select order_id,product_id,quantity,price_at_purchase from order_items order by order_id,id',
)
const itemsByOrder = new Map<number, V1Item[]>()
for (const item of items) {
  itemsByOrder.set(item.order_id, [...(itemsByOrder.get(item.order_id) ?? []), item])
}

const productIds = [...new Set(items.map((item) => String(item.product_id)))]
const products = await payload.find({
  collection: 'products',
  where: { sourceId: { in: productIds } },
  limit: 1000,
  depth: 0,
  overrideAccess: true,
})
const productBySource = new Map(products.docs.map((doc) => [String(doc.sourceId), doc]))

const customerIds = [...new Set(orders.map((order) => order.user_id).filter(Boolean))] as number[]
const customerByV1Id = new Map<number, number>()
for (const v1Id of customerIds) {
  const email = `legacy-customer-${v1Id}@example.invalid`
  const existing = await payload.find({
    collection: 'customers',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const customer =
    existing.docs[0] ??
    (await payload.create({
      collection: 'customers',
      data: { name: `Legacy Customer ${v1Id}`, email } as never,
      overrideAccess: true,
    }))
  customerByV1Id.set(v1Id, Number(customer.id))
}

function anonymizedAddress(address: Record<string, string> | null) {
  return {
    recipient: 'Legacy customer',
    phone: '09170000000',
    region: address?.province === 'Metro Manila' ? 'NCR' : (address?.province ?? 'NCR'),
    province: address?.province ?? 'Metro Manila',
    city: address?.city ?? 'Manila',
    barangay: 'Barangay Poblacion',
    street: 'Address withheld',
    postalCode: address?.postal_code ?? '1000',
  }
}

const STATUS: Record<string, { status: string; paymentStatus: string }> = {
  pending: { status: 'pending_payment', paymentStatus: 'pending' },
  paid: { status: 'paid', paymentStatus: 'paid' },
  completed: { status: 'delivered', paymentStatus: 'paid' },
}

let created = 0
let skipped = 0
for (const order of orders) {
  const orderNumber = `V1-${order.id}`
  const existing = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs[0]) {
    skipped += 1
    continue
  }

  const orderItems = itemsByOrder.get(order.id) ?? []
  if (orderItems.length === 0) {
    console.warn(`Skipping ${orderNumber}: no items`)
    skipped += 1
    continue
  }

  const mappedItems = orderItems.map((item) => {
    const product = productBySource.get(String(item.product_id))
    const variant = product?.variants?.[0]
    if (!product || !variant) {
      throw new Error(`Product ${item.product_id} for ${orderNumber} is not imported`)
    }
    const unitPriceCentavos = Math.round(Number(item.price_at_purchase) * 100)
    return {
      product: Number(product.id),
      variantId: String(variant.id),
      variantName: variant.name,
      sku: variant.sku,
      quantity: item.quantity,
      unitPriceCentavos,
      lineTotalCentavos: unitPriceCentavos * item.quantity,
    }
  })

  const subtotalCentavos = mappedItems.reduce((sum, item) => sum + item.lineTotalCentavos, 0)
  const totalCentavos = Math.round(Number(order.total_amount) * 100)
  const mapping = STATUS[order.status ?? 'pending'] ?? STATUS.pending
  const paid = mapping.paymentStatus === 'paid'
  const createdAt = new Date(order.created_at).toISOString()

  await payload.create({
    collection: 'orders',
    data: {
      orderNumber,
      idempotencyKey: `legacy-v1-order-${order.id}`,
      customer: order.user_id ? customerByV1Id.get(order.user_id) : undefined,
      guestEmail: order.user_id ? undefined : `legacy-order-${order.id}@example.invalid`,
      status: mapping.status,
      paymentMethod: order.payment_intent_id ? 'stripe' : 'cod',
      paymentStatus: mapping.paymentStatus,
      providerReference: order.payment_intent_id ?? undefined,
      subtotalCentavos,
      discountCentavos: Math.max(0, subtotalCentavos - totalCentavos),
      shippingCentavos: Math.max(0, totalCentavos - subtotalCentavos),
      vatCentavos: 0,
      totalCentavos,
      items: mappedItems,
      shippingAddress: anonymizedAddress(order.shipping_address),
      paidAt: paid ? createdAt : undefined,
      deliveredAt: mapping.status === 'delivered' ? createdAt : undefined,
      timeline: [
        { status: 'placed', note: 'Imported from the v1 store', at: createdAt, actor: 'system' },
        ...(paid
          ? [{ status: 'paid', note: 'Payment captured in v1', at: createdAt, actor: 'system' }]
          : []),
        ...(mapping.status === 'delivered'
          ? [{ status: 'delivered', note: 'Completed in v1', at: createdAt, actor: 'system' }]
          : []),
      ],
    } as never,
    overrideAccess: true,
  })
  created += 1
}

// Payload controls createdAt on create; restore the real order dates for the dashboard.
const dbUrl = process.env.DATABASE_URL
if (dbUrl) {
  const db = new Pool({ connectionString: dbUrl, max: 2 })
  for (const order of orders) {
    await db.query('update orders set created_at = $1, updated_at = $1 where order_number = $2', [
      order.created_at,
      `V1-${order.id}`,
    ])
  }
  await db.end()
}

console.log(`Imported v1 orders: ${created} created, ${skipped} skipped, ${orders.length} total`)
await v1.end()
process.exit(0)
