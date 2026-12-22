import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { AuditLogs } from './collections/AuditLogs'
import { Banners } from './collections/Banners'
import { Brands } from './collections/Brands'
import { Carts } from './collections/Carts'
import { Categories } from './collections/Categories'
import { Conversations } from './collections/Conversations'
import { Customers } from './collections/Customers'
import { EmbeddingJobs } from './collections/EmbeddingJobs'
import { Faqs } from './collections/Faqs'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Policies } from './collections/Policies'
import { Notifications } from './collections/Notifications'
import { Orders } from './collections/Orders'
import { Products } from './collections/Products'
import { Promos } from './collections/Promos'
import { Refunds } from './collections/Refunds'
import { Reviews } from './collections/Reviews'
import { StockReservations } from './collections/StockReservations'
import { Users } from './collections/Users'
import { WebhookEvents } from './collections/WebhookEvents'
import { aiBudgetEndpoint } from './endpoints/aiBudgetEndpoint'
import { Wishlists } from './collections/Wishlists'
import { Settings } from './globals/Settings'
import {
  googleAuthEndpoint,
  logoutEndpoint,
  meEndpoint,
  mockAuthEndpoint,
} from './endpoints/customerAuth'
import {
  addCartItemEndpoint,
  clearCartEndpoint,
  getCartEndpoint,
  mergeCartEndpoint,
  removeCartItemEndpoint,
  updateCartItemEndpoint,
} from './endpoints/cartEndpoints'
import {
  addAddressEndpoint,
  deleteAddressEndpoint,
  getAddressesEndpoint,
} from './endpoints/addressEndpoints'
import {
  cancelOrderEndpoint,
  checkoutEndpoint,
  getOrderEndpoint,
  lalamoveWebhookEndpoint,
  mockPayEndpoint,
  paymentMethodsEndpoint,
  verifyPaymentEndpoint,
  myOrdersEndpoint,
  paymongoWebhookEndpoint,
  promoPreviewEndpoint,
  ragEndpoint,
  receiptEndpoint,
  releaseReservationsEndpoint,
  reorderEndpoint,
  searchEndpoint,
  shippingQuoteEndpoint,
  imageProxyEndpoint,
  stripeWebhookEndpoint,
  sitemapEndpoint,
} from './endpoints/commerceEndpoints'
import { databaseSsl } from './lib/dbSsl'
import { healthEndpoint } from './endpoints/health'
import { channelJobEndpoint, dailyJobsEndpoint, embeddingJobsEndpoint } from './endpoints/jobEndpoints'
import {
  agentAddToCartEndpoint,
  agentCartEndpoint,
  agentCheckoutLinkEndpoint,
  agentDeliveryQuoteEndpoint,
  agentHandoffEndpoint,
  agentOrderAddressEndpoint,
  agentOrderCancelEndpoint,
  agentOrderLookupEndpoint,
  agentOrderReorderEndpoint,
  agentOrdersEndpoint,
  agentProductEndpoint,
  cartClaimEndpoint,
  chatSessionEndpoint,
} from './agentApi/endpoints'
import { createReviewEndpoint } from './endpoints/reviewEndpoints'
import { metaVerifyEndpoint, metaWebhookEndpoint } from './endpoints/metaEndpoints'
import {
  addWishlistItemEndpoint,
  clearWishlistEndpoint,
  getWishlistEndpoint,
  removeWishlistItemEndpoint,
} from './endpoints/wishlistEndpoints'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const clientURL = process.env.CLIENT_URL || 'http://localhost:5173'
const mediaDriver =
  process.env.MEDIA_STORAGE ||
  (process.env.S3_BUCKET
    ? 's3'
    : process.env.BLOB_READ_WRITE_TOKEN
      ? 'vercel-blob'
      : 'local')

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    components: {
      views: {
        dashboard: {
          Component: '/components/Dashboard#default',
        },
      },
    },
    meta: {
      titleSuffix: ' — PH Commerce',
    },
  },
  collections: [
    Users,
    Customers,
    Media,
    Categories,
    Brands,
    Products,
    Reviews,
    Carts,
    Wishlists,
    Conversations,
    Orders,
    Notifications,
    Refunds,
    StockReservations,
    WebhookEvents,
    Banners,
    Promos,
    Pages,
    Faqs,
    Policies,
    EmbeddingJobs,
    AuditLogs,
  ],
  globals: [Settings],
  endpoints: [
    { path: '/health', method: 'get', handler: healthEndpoint },
    { path: '/store/auth/google', method: 'post', handler: googleAuthEndpoint },
    { path: '/store/auth/mock', method: 'post', handler: mockAuthEndpoint },
    { path: '/store/auth/me', method: 'get', handler: meEndpoint },
    { path: '/store/auth/logout', method: 'post', handler: logoutEndpoint },
    { path: '/store/cart', method: 'get', handler: getCartEndpoint },
    { path: '/store/cart/items', method: 'post', handler: addCartItemEndpoint },
    { path: '/store/cart/items/:itemId', method: 'patch', handler: updateCartItemEndpoint },
    { path: '/store/cart/items/:itemId', method: 'delete', handler: removeCartItemEndpoint },
    { path: '/store/cart', method: 'delete', handler: clearCartEndpoint },
    { path: '/store/cart/merge', method: 'post', handler: mergeCartEndpoint },
    { path: '/store/wishlist', method: 'get', handler: getWishlistEndpoint },
    { path: '/store/wishlist/items', method: 'post', handler: addWishlistItemEndpoint },
    { path: '/store/wishlist/items/:productId', method: 'delete', handler: removeWishlistItemEndpoint },
    { path: '/store/wishlist', method: 'delete', handler: clearWishlistEndpoint },
    { path: '/store/search', method: 'get', handler: searchEndpoint },
    { path: '/store/image', method: 'get', handler: imageProxyEndpoint },
    { path: '/store/sitemap.xml', method: 'get', handler: sitemapEndpoint },
    { path: '/store/ai-budget', method: 'post', handler: aiBudgetEndpoint },
    { path: '/store/reviews', method: 'post', handler: createReviewEndpoint },
    { path: '/store/rag', method: 'post', handler: ragEndpoint },
    { path: '/store/checkout', method: 'post', handler: checkoutEndpoint },
    { path: '/store/orders', method: 'get', handler: myOrdersEndpoint },
    { path: '/store/orders/:orderNumber', method: 'get', handler: getOrderEndpoint },
    { path: '/store/orders/:orderNumber/mock-pay', method: 'post', handler: mockPayEndpoint },
    { path: '/store/orders/:orderNumber/verify-payment', method: 'post', handler: verifyPaymentEndpoint },
    { path: '/store/payment-methods', method: 'get', handler: paymentMethodsEndpoint },
    { path: '/store/orders/:orderNumber/cancel', method: 'post', handler: cancelOrderEndpoint },
    { path: '/store/receipts/:orderNumber', method: 'get', handler: receiptEndpoint },
    { path: '/store/orders/:orderNumber/reorder', method: 'post', handler: reorderEndpoint },
    { path: '/store/addresses', method: 'get', handler: getAddressesEndpoint },
    { path: '/store/addresses', method: 'post', handler: addAddressEndpoint },
    { path: '/store/addresses/:addressId', method: 'delete', handler: deleteAddressEndpoint },
    { path: '/store/shipping/quote', method: 'post', handler: shippingQuoteEndpoint },
    { path: '/store/promo', method: 'post', handler: promoPreviewEndpoint },
    { path: '/store/jobs/release-reservations', method: 'post', handler: releaseReservationsEndpoint },
    { path: '/store/jobs/channel-job', method: 'post', handler: channelJobEndpoint },
    { path: '/store/jobs/embeddings', method: 'post', handler: embeddingJobsEndpoint },
    { path: '/store/jobs/daily', method: 'get', handler: dailyJobsEndpoint },
    { path: '/store/chat/session', method: 'post', handler: chatSessionEndpoint },
    { path: '/store/cart/claim', method: 'get', handler: cartClaimEndpoint },
    { path: '/agent/products/:slug', method: 'get', handler: agentProductEndpoint },
    { path: '/agent/cart', method: 'get', handler: agentCartEndpoint },
    { path: '/agent/cart/items', method: 'post', handler: agentAddToCartEndpoint },
    { path: '/agent/checkout-link', method: 'post', handler: agentCheckoutLinkEndpoint },
    { path: '/agent/delivery-quote', method: 'post', handler: agentDeliveryQuoteEndpoint },
    { path: '/agent/orders', method: 'get', handler: agentOrdersEndpoint },
    { path: '/agent/orders/lookup', method: 'get', handler: agentOrderLookupEndpoint },
    { path: '/agent/orders/address', method: 'post', handler: agentOrderAddressEndpoint },
    { path: '/agent/orders/cancel', method: 'post', handler: agentOrderCancelEndpoint },
    { path: '/agent/orders/reorder', method: 'post', handler: agentOrderReorderEndpoint },
    { path: '/agent/handoff', method: 'post', handler: agentHandoffEndpoint },
    { path: '/webhooks/meta', method: 'get', handler: metaVerifyEndpoint },
    { path: '/webhooks/meta', method: 'post', handler: metaWebhookEndpoint },
    { path: '/webhooks/lalamove', method: 'post', handler: lalamoveWebhookEndpoint },
    { path: '/webhooks/paymongo', method: 'post', handler: paymongoWebhookEndpoint },
    { path: '/webhooks/stripe', method: 'post', handler: stripeWebhookEndpoint },
  ],
  cors: [clientURL],
  csrf: [clientURL],
  serverURL: process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000',
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    // Small pool, short idle timeout: idle connections stop Aurora Serverless v2 / Neon from
    // pausing. The connect timeout covers Aurora's ~15 s resume (ADR 0014).
    pool: {
      connectionString: process.env.DATABASE_URL || '',
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 20_000,
      ssl: databaseSsl(),
    },
    push: process.env.NODE_ENV !== 'production',
  }),
  sharp,
  plugins: [
    ...(mediaDriver === 's3' && process.env.S3_BUCKET
      ? [
          s3Storage({
            collections: { media: true },
            bucket: process.env.S3_BUCKET,
            config: {
              // R2 uses region 'auto'; S3_REGION keeps it apart from AWS_REGION (Bedrock).
              region: process.env.S3_REGION || process.env.AWS_REGION || 'ap-southeast-1',
              ...(process.env.S3_ENDPOINT
                ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true }
                : {}),
              ...(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
                ? {
                    credentials: {
                      accessKeyId: process.env.S3_ACCESS_KEY_ID,
                      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
                    },
                  }
                : {}),
            },
          }),
        ]
      : mediaDriver === 'vercel-blob' && process.env.BLOB_READ_WRITE_TOKEN
        ? [
            vercelBlobStorage({
              collections: { media: true },
              token: process.env.BLOB_READ_WRITE_TOKEN,
            }),
          ]
        : []),
  ],
})
