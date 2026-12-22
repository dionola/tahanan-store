import type { PayloadRequest } from 'payload'
import { embeddingProvider, reranker } from '../search/providers'
import { validJobSecret } from '../lib/jobAuth'

import {
  authorizeOrder,
  cancelOrder,
  CheckoutError,
  createOrder,
  mockPayOrder,
  resolvePromo,
  verifyOrderPayment,
} from '../commerce/checkout'
import { ensurePaymentSecrets } from '../lib/runtimeSecrets'
import { availablePaymentMethods } from '../commerce/payments'
import { currentCustomerId } from './cartHelpers'
import { handleLalamoveWebhook } from '../commerce/deliveryWebhook'
import { handlePaymongoWebhook, handleStripeWebhook } from '../commerce/paymentWebhook'
import { ragSearch, searchProducts } from '../search/search'
import { createReceipt } from '../commerce/receipt'
import { reorder } from '../commerce/reorder'
import { releaseExpiredReservations } from '../commerce/reservations'
import { quoteShipping } from '../commerce/shipping'

function errorResponse(error: unknown): Response {
  if (error instanceof CheckoutError) {
    return Response.json({ error: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : 'Checkout failed'
  return Response.json({ error: message }, { status: 500 })
}

export async function checkoutEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const body = (await req.json?.()) as Parameters<typeof createOrder>[2] | undefined
    const result = await createOrder(req.payload, req, body ?? {})
    return Response.json(result, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function promoPreviewEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const body = (await req.json?.()) as
      | { code?: string; subtotalCentavos?: number }
      | undefined
    const subtotalCentavos = Math.max(0, Number(body?.subtotalCentavos ?? 0))
    const { promo, discountCentavos } = await resolvePromo(
      req.payload,
      body?.code,
      subtotalCentavos,
    )
    return Response.json({
      code: promo?.code ?? null,
      description: promo?.description ?? null,
      discountCentavos,
    })
  } catch (error) {
    return errorResponse(error)
  }
}

/** Tells the return page whether the order is paid on a provider's hosted page (Stripe, PayMongo). */
function withPaymentKind(order: Record<string, unknown>): Record<string, unknown> {
  const method = String(order.paymentMethod)
  const hostedPayment = method !== 'cod' && !String(order.providerReference ?? '').startsWith('mock_')
  return { ...order, hostedPayment }
}

export async function getOrderEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const token = req.searchParams?.get('token') ?? null
    const order = await authorizeOrder(req.payload, req, orderNumber, token)
    return Response.json({ order: withPaymentKind(order) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function mockPayEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const body = (await req.json?.()) as { token?: string } | undefined
    const token = body?.token ?? req.searchParams?.get('token') ?? null
    const order = await mockPayOrder(req.payload, req, orderNumber, token)
    return Response.json({ order })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function verifyPaymentEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const body = (await req.json?.()) as { token?: string } | undefined
    const token = body?.token ?? req.searchParams?.get('token') ?? null
    const order = await verifyOrderPayment(req.payload, req, orderNumber, token)
    return Response.json({ order: withPaymentKind(order) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function paymentMethodsEndpoint(): Promise<Response> {
  await ensurePaymentSecrets()
  return Response.json({ methods: availablePaymentMethods() })
}

export async function releaseReservationsEndpoint(req: PayloadRequest): Promise<Response> {
  if (!validJobSecret(req.headers.get('x-jobs-secret'))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const released = await releaseExpiredReservations(req.payload)
  return Response.json({ released })
}

export async function cancelOrderEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const body = (await req.json?.()) as { token?: string } | undefined
    const token = body?.token ?? req.searchParams?.get('token') ?? null
    const order = await cancelOrder(req.payload, req, orderNumber, token)
    return Response.json({ order })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function myOrdersEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await currentCustomerId(req)
    if (!customerId) return Response.json({ error: 'Sign in required' }, { status: 401 })
    const result = await req.payload.find({
      collection: 'orders',
      where: { customer: { equals: customerId } },
      sort: '-createdAt',
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })
    return Response.json({ orders: result.docs })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function reorderEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const body = (await req.json?.()) as { token?: string } | undefined
    const token = body?.token ?? req.searchParams?.get('token') ?? null
    return Response.json(await reorder(req.payload, req, orderNumber, token))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function receiptEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const orderNumber = String(req.routeParams?.orderNumber ?? '')
    const token = req.searchParams?.get('token') ?? null
    const order = await authorizeOrder(req.payload, req, orderNumber, token)
    const pdf = await createReceipt(order as never)
    return new Response(pdf as BodyInit, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${orderNumber}.pdf"`,
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function searchEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const params = req.searchParams
    // Long text would only add model cost: no product search needs more than this.
    const q = (params?.get('q') ?? '').slice(0, 200)
    if (!q.trim()) return Response.json({ docs: [], totalDocs: 0 })
    const page = Math.max(1, Number(params?.get('page') ?? 1))
    const limit = Math.min(50, Math.max(1, Number(params?.get('limit') ?? 20)))
    const sortParam = params?.get('sort')
    const sort = ['newest', 'price-asc', 'price-desc', 'name'].includes(sortParam ?? '')
      ? (sortParam as 'newest' | 'price-asc' | 'price-desc' | 'name')
      : undefined
    const result = await searchProducts(req.payload, {
      q,
      category: params?.get('category') ?? undefined,
      color: params?.get('color') ?? undefined,
      minPriceCentavos: params?.get('minPriceCentavos')
        ? Number(params.get('minPriceCentavos'))
        : undefined,
      maxPriceCentavos: params?.get('maxPriceCentavos')
        ? Number(params.get('maxPriceCentavos'))
        : undefined,
      inStock: params?.get('inStock') === 'true',
      page,
      limit,
      mode: params?.get('mode') === 'fts' ? 'fts' : 'hybrid',
      sort,
    })
    const start = (page - 1) * limit
    return Response.json({
      docs: result.docs.slice(start, start + limit),
      totalDocs: result.totalDocs,
      page,
      limit,
      hasNextPage: start + limit < result.totalDocs,
      retrieval: retrievalInfo(),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export async function imageProxyEndpoint(req: PayloadRequest): Promise<Response> {
  const raw = req.searchParams?.get('url') ?? ''
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return new Response('Invalid image URL', { status: 400 })
  }
  if (target.protocol !== 'https:' || target.hostname !== 'image.hm.com') {
    return new Response('Image host is not allowed', { status: 403 })
  }

  try {
    const upstream = await fetch(target, {
      headers: {
        Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8',
        'User-Agent': 'tahanan-storefront/1.0',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000),
    })
    if (!upstream.ok) return new Response(null, { status: upstream.status })
    if (new URL(upstream.url).hostname !== 'image.hm.com') {
      return new Response('Image host is not allowed', { status: 403 })
    }
    const contentType = upstream.headers.get('content-type') ?? 'image/jpeg'
    if (!contentType.startsWith('image/')) {
      return new Response('Upstream did not return an image', { status: 502 })
    }
    const declaredLength = Number(upstream.headers.get('content-length') ?? 0)
    if (declaredLength > MAX_IMAGE_BYTES) {
      return new Response('Image is too large', { status: 413 })
    }
    const body = await upstream.arrayBuffer()
    if (body.byteLength > MAX_IMAGE_BYTES) {
      return new Response('Image is too large', { status: 413 })
    }
    return new Response(body, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      },
    })
  } catch {
    return new Response('Image fetch failed', { status: 502 })
  }
}

export async function sitemapEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const base = (process.env.CLIENT_URL || 'http://localhost:5174').replace(/\/$/, '')
    const [products, pages] = await Promise.all([
      req.payload.find({
        collection: 'products',
        where: { status: { equals: 'published' } },
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      }),
      req.payload.find({
        collection: 'pages',
        where: { published: { equals: true } },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])
    const urls = [
      `<url><loc>${base}/</loc><changefreq>weekly</changefreq></url>`,
      ...products.docs.map(
        (doc) =>
          `<url><loc>${base}/product/${encodeURIComponent(String((doc as { slug?: string }).slug ?? doc.id))}</loc><changefreq>weekly</changefreq></url>`,
      ),
      ...pages.docs.map(
        (doc) =>
          `<url><loc>${base}/${encodeURIComponent(String((doc as { slug?: string }).slug ?? doc.id))}</loc></url>`,
      ),
    ]
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
      { headers: { 'Content-Type': 'application/xml' } },
    )
  } catch (error) {
    return errorResponse(error)
  }
}

/** Which embedding model / reranker answered (recorded by evals). */
function retrievalInfo() {
  return { embedding: embeddingProvider().version, reranker: reranker()?.name ?? 'none' }
}

export async function ragEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const body = (await req.json?.()) as { query?: string; topK?: number } | undefined
    if (!body?.query?.trim()) return Response.json({ hits: [], confidence: 0 })
    const hits = await ragSearch(body.query, Math.min(8, Math.max(1, body.topK ?? 4)))
    return Response.json({
      hits,
      confidence: hits[0]?.score ?? 0,
      citation: hits[0] ? { title: hits[0].title, url: hits[0].url } : null,
      retrieval: retrievalInfo(),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function paymongoWebhookEndpoint(req: PayloadRequest): Promise<Response> {
  const raw = await req.text?.()
  const result = await handlePaymongoWebhook(req.payload, req, req.headers, raw ?? '')
  if (!result.ok) return Response.json(result, { status: 401 })
  return Response.json(result)
}

export async function stripeWebhookEndpoint(req: PayloadRequest): Promise<Response> {
  const raw = (await req.text?.()) ?? ''
  const result = await handleStripeWebhook(req.payload, req, req.headers, raw)
  if (!result.ok) return Response.json(result, { status: 401 })
  return Response.json(result)
}

export async function lalamoveWebhookEndpoint(req: PayloadRequest): Promise<Response> {
  const body = (await req.json?.()) as
    | { eventId?: string; bookingId?: string; status?: string }
    | undefined
  const result = await handleLalamoveWebhook(req.payload, req.headers, body ?? {})
  if (!result.ok) return Response.json(result, { status: 401 })
  return Response.json(result)
}

export async function shippingQuoteEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const body = (await req.json?.()) as { subtotalCentavos?: number } | undefined
    const subtotal = Math.max(0, Number(body?.subtotalCentavos ?? 0))
    const settings = (await req.payload.findGlobal({
      slug: 'settings',
      depth: 0,
      overrideAccess: true,
    })) as unknown as { flatRateCentavos: number; freeShippingThresholdCentavos?: number | null }
    return Response.json(await quoteShipping(subtotal, settings))
  } catch (error) {
    return errorResponse(error)
  }
}
