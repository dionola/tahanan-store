import type { CollectionSlug, Payload } from 'payload'

/**
 * Made-up (but internally consistent) Tahanan knowledge base: FAQs, policies and pages.
 * Every number that appears in more than one place is defined once in KEY and interpolated, so
 * answers and policies cannot drift apart. Shipping fee, free-shipping threshold and COD limit
 * match what checkout actually enforces (settings seed: flat rate PHP 120, free from PHP 3,000,
 * COD up to PHP 5,000). Pure data + one seed function; no Payload runtime import.
 */

export type FaqCategory = 'general' | 'shipping' | 'returns' | 'payment' | 'product' | 'account'

export const KEY = {
  flatFee: 120,
  freeShippingFrom: 3000,
  codMax: 5000,
  codFee: 0,
  giftWrap: 75,
  returnDays: 7,
  warrantyMonths: 6,
  cancelHours: 2,
  processingDays: 1,
  sameDayCutoff: '2:00 PM',
  etaMetro: '1–3 working days',
  etaLuzon: '3–5 working days',
  etaVisMin: '5–7 working days',
  etaRemote: '7–10 working days',
  refundEwallet: '3–5 working days',
  refundCard: '7–14 working days',
  refundBank: '5–7 working days',
  deliveryAttempts: 3,
  hours: 'Monday to Saturday, 9:00 AM to 6:00 PM (PHT)',
  email: 'hello@tahanan.example',
  emailReply: 'within 1 working day',
  chatReply: 'within 2 hours during store hours',
  welcomeCode: 'WELCOME10',
  welcomePercent: 10,
  welcomeMin: 1000,
  duplicateRefundDays: 5,
} as const

export const peso = (n: number): string => `PHP ${n.toLocaleString('en-PH')}`
const K = KEY
const FEE = peso(K.flatFee)
const FREE = peso(K.freeShippingFrom)
const COD = peso(K.codMax)
const WRAP = peso(K.giftWrap)

export type KnowledgeFaq = {
  slug: string
  category: FaqCategory
  question: string
  answer: string
}

export const FAQS: KnowledgeFaq[] = [
  // ---- Shipping ----
  { slug: 'delivery-time', category: 'shipping', question: 'How long does delivery take?',
    answer: `Metro Manila orders usually arrive in ${K.etaMetro}. Other Luzon provinces take ${K.etaLuzon}, Visayas and Mindanao ${K.etaVisMin}, and remote islands ${K.etaRemote}. Orders are prepared within ${K.processingDays} working day after payment.` },
  { slug: 'shipping-fee', category: 'shipping', question: 'How much is the shipping fee?',
    answer: `Delivery is a flat ${FEE} anywhere in the Philippines (Metro Manila, Luzon, Visayas and Mindanao). If a Lalamove quote is available for your address, it is shown at checkout instead of the flat rate.` },
  { slug: 'free-shipping', category: 'shipping', question: 'Is there free shipping? What is the minimum order?',
    answer: `Yes, delivery is free when your order subtotal is ${FREE} or more. Below that, the flat ${FEE} fee applies. There is no minimum order to check out.` },
  { slug: 'same-day-cutoff', category: 'shipping', question: 'Do you offer same-day delivery or what is the cutoff time?',
    answer: `We do not guarantee same-day delivery. Paid orders placed before ${K.sameDayCutoff} (Monday to Saturday) are usually packed the same day, and Metro Manila orders then arrive in ${K.etaMetro}.` },
  { slug: 'cod-available', category: 'shipping', question: 'Do you accept COD?',
    answer: `Yes. Cash on delivery is available for orders up to ${COD} in covered areas. There is no extra COD fee. Please have the exact amount ready for the rider.` },
  { slug: 'cod-limit', category: 'shipping', question: 'What is the maximum amount for cash on delivery?',
    answer: `COD is available for orders with a total of ${COD} or less. For bigger orders, please pay online with GCash, Maya or a card.` },
  { slug: 'couriers', category: 'shipping', question: 'Which couriers do you use?',
    answer: `We deliver through Lalamove for serviceable Metro Manila addresses and partner couriers for provincial orders. The courier is assigned automatically; you cannot choose it at checkout.` },
  { slug: 'track-order', category: 'shipping', question: 'How do I track my order?',
    answer: `Open Order history in your account and select the order to see its latest status and tracking number. You also get status emails when the order is packed and when it is out for delivery. You can also just ask me for your order status here in the chat.` },
  { slug: 'remote-islands', category: 'shipping', question: 'Do you deliver to remote islands and far provinces?',
    answer: `Yes, in most places, with the same ${FEE} fee but a longer ${K.etaRemote} delivery time. If our courier cannot reach your address, we email you within ${K.processingDays} working day to agree on a pick-up point or a refund.` },
  { slug: 'international-shipping', category: 'shipping', question: 'Do you ship outside the Philippines?',
    answer: `Not yet. We currently ship within the Philippines only, and orders to foreign addresses cannot be placed.` },
  { slug: 'delivery-window', category: 'shipping', question: 'What time do deliveries arrive? Do you deliver on Sundays?',
    answer: `Couriers deliver Monday to Saturday, roughly 9:00 AM to 6:00 PM. We cannot promise an exact time slot. There are no Sunday deliveries, and holidays add a day.` },
  { slug: 'failed-delivery', category: 'shipping', question: 'What happens if I miss the delivery?',
    answer: `The courier tries up to ${K.deliveryAttempts} times. If all attempts fail, the parcel returns to us and we contact you. Re-sending it costs another ${FEE}, or you can ask for a refund minus the original delivery fee.` },

  // ---- Returns & refunds ----
  { slug: 'return-window', category: 'returns', question: 'Can I return an item?',
    answer: `Yes. Unused items in their original packaging can be returned within ${K.returnDays} days of delivery. Message us at ${K.email} with your order number and reason to start.` },
  { slug: 'return-conditions', category: 'returns', question: 'What condition must an item be in to be returned?',
    answer: `It must be unused, unwashed and in its original packaging with tags and all parts. Natural variations in handmade pieces (small colour or glaze differences) are not defects and are accepted for return only if the item is unused and within ${K.returnDays} days.` },
  { slug: 'return-shipping-cost', category: 'returns', question: 'Who pays for return shipping?',
    answer: `If you changed your mind, you pay the return shipping (usually about ${FEE}). If the item is damaged, defective or the wrong item, Tahanan pays the return courier and refunds the original delivery fee as well.` },
  { slug: 'damaged-item', category: 'returns', question: 'My item arrived damaged or broken. What do I do?',
    answer: `Sorry about that! Email ${K.email} within ${K.returnDays} days of delivery with your order number and clear photos of the item and the box (a short unboxing video helps). We will send a replacement or refund at no cost to you.` },
  { slug: 'wrong-item', category: 'returns', question: 'I received the wrong item or a missing item.',
    answer: `Please send your order number and photos of what you received within ${K.returnDays} days of delivery. We will ship the correct item or send the missing part free of charge, or refund you if you prefer.` },
  { slug: 'non-returnable', category: 'returns', question: 'Which items cannot be returned?',
    answer: `Opened candles and diffusers, used bed linens, towels and cushion covers (hygiene reasons), personalized or made-to-order items, and gift cards cannot be returned unless they arrive damaged or defective.` },
  { slug: 'refund-time', category: 'returns', question: 'How long do refunds take?',
    answer: `GCash and Maya refunds take ${K.refundEwallet} after we receive and check the item. Card refunds take ${K.refundCard} depending on your bank. COD orders are refunded by bank transfer or GCash in ${K.refundBank} after you send your account details.` },
  { slug: 'refund-method', category: 'returns', question: 'Where will my refund go?',
    answer: `Refunds go back to the original payment method. For COD orders there is nothing to reverse, so we send it by bank transfer or GCash to an account under your name.` },
  { slug: 'exchange', category: 'returns', question: 'Can I exchange an item for a different size or colour?',
    answer: `Yes, within ${K.returnDays} days of delivery if the item is unused and the new one is in stock. We ship the replacement once the return arrives. Exchange delivery is free if the item was defective, otherwise ${FEE} applies.` },
  { slug: 'return-how-to', category: 'returns', question: 'How do I start a return?',
    answer: `Email ${K.email} (or ask me to connect you to the team) with your order number, the item and the reason. We reply ${K.emailReply} with a pickup or drop-off arrangement and confirm the refund method.` },

  // ---- Payments ----
  { slug: 'payment-methods', category: 'payment', question: 'What payment methods do you accept?',
    answer: `GCash, Maya, major credit and debit cards (Visa, Mastercard), and cash on delivery for orders up to ${COD}. Online payments go through our secure checkout; we never see your card details.` },
  { slug: 'installments', category: 'payment', question: 'Do you offer installments?',
    answer: `We do not run our own installment plan. If your credit card issuer offers installment conversion, you can ask your bank to convert the purchase after paying; availability and interest depend on the bank.` },
  { slug: 'payment-failed', category: 'payment', question: 'My payment failed. What should I do?',
    answer: `Check your balance or card limit and try again, or pick another method. If you were charged but the order shows unpaid, wait 30 minutes and then email ${K.email} with a screenshot of the payment.` },
  { slug: 'double-charge', category: 'payment', question: 'I was charged twice. Can I get a refund?',
    answer: `Yes. Duplicate charges for the same order are refunded in full to the original payment method within ${K.duplicateRefundDays} working days of us confirming it. Send your order number and payment screenshots to ${K.email}.` },
  { slug: 'receipts-vat', category: 'payment', question: 'Do prices include VAT? Can I get a receipt?',
    answer: `All prices are in PHP and already include 12% VAT. A receipt is emailed when your order is confirmed. For a company invoice with TIN, email ${K.email} within 7 days of delivery.` },
  { slug: 'promo-codes', category: 'payment', question: 'How do promo codes work? Can I stack them?',
    answer: `One promo code per order; codes cannot be combined and cannot be applied after the order is placed. ${K.welcomeCode} gives ${K.welcomePercent}% off a first order with a minimum spend of ${peso(K.welcomeMin)}. Discounts apply to the item subtotal, not the delivery fee.` },
  { slug: 'cod-fee', category: 'payment', question: 'Is there an extra fee for cash on delivery?',
    answer: `No. COD has no extra fee (${peso(K.codFee)}) for orders up to ${COD}; you only pay the order total, including delivery if your order is under ${FREE}.` },

  // ---- Orders ----
  { slug: 'change-address', category: 'general', question: 'Can I change my delivery address after ordering?',
    answer: `Yes, as long as the order has not been handed to the courier, usually within ${K.processingDays} working day of payment. Tell us your order number and the new address right away; once it is in transit the address cannot be changed.` },
  { slug: 'cancel-order', category: 'general', question: 'Can I cancel my order?',
    answer: `You can cancel for free within ${K.cancelHours} hours of placing it, or any time before it is packed. After it is packed or shipped, cancellation is not possible, but you can return it within ${K.returnDays} days of delivery.` },
  { slug: 'merge-orders', category: 'general', question: 'Can you combine two orders into one delivery?',
    answer: `Only if both orders are still unpacked. Contact us quickly and we will combine them and refund the extra ${FEE} delivery fee. Once packed, orders ship separately.` },
  { slug: 'preorder-backorder', category: 'general', question: 'Do you take pre-orders? What if an item is out of stock?',
    answer: `We do not take pre-orders or backorders. Out-of-stock items cannot be added to your cart; most are restocked in 2–3 weeks. If stock runs out after you order, we email you right away with a refund or replacement option.` },
  { slug: 'order-confirmation', category: 'general', question: "I didn't get my order confirmation email.",
    answer: `Check your spam or promotions folder first. If it is not there, open Order history in your account to see the order, or email ${K.email} with the email address you used and we will resend it.` },
  { slug: 'order-status-meaning', category: 'general', question: 'What do the order statuses mean?',
    answer: `Pending means we are waiting for payment, paid means we are preparing it, packed means it is ready for the courier, shipped means it is on the way, and delivered means it reached you. Cancelled and refunded orders show those words.` },

  // ---- Products & care ----
  { slug: 'warranty', category: 'product', question: 'Is there a warranty?',
    answer: `Yes, ${K.warrantyMonths} months from delivery against manufacturing defects (for example faulty wiring or a cracked seam). It does not cover accidents, misuse, normal wear or damage from improper cleaning. Keep your order number as proof of purchase.` },
  { slug: 'lamp-bulbs', category: 'product', question: 'What bulbs and wattage do your lamps use?',
    answer: `Most lamps use an E27 bulb (some small ones use E14). The maximum wattage is on each product page; if unsure, use an LED bulb of 9W or less. Bulbs are not included unless the product page says so. Lamps are made for 220V Philippine outlets.` },
  { slug: 'linen-care', category: 'product', question: 'How do I wash and care for linen?',
    answer: `Machine wash cold (30°C) on a gentle cycle with mild detergent, no bleach, and tumble dry low or line dry. Linen softens and wrinkles naturally; a light iron while slightly damp works well. Wash separately the first time as slight colour bleed can happen.` },
  { slug: 'ceramics-care', category: 'product', question: 'Are the ceramics dishwasher and microwave safe?',
    answer: `Only if the product page says so. As a rule, hand wash handmade stoneware with a soft sponge and avoid sudden temperature changes. Small glaze variations and tiny pin-holes are normal for handmade pieces.` },
  { slug: 'assembly', category: 'product', question: 'Does furniture come assembled? Is assembly included?',
    answer: `Small furniture such as stools and shelves may arrive flat-packed with a hex key and instructions; the product page says which. We do not offer assembly service, but most pieces take under 20 minutes with a screwdriver.` },
  { slug: 'dimensions', category: 'product', question: 'How accurate are the product dimensions?',
    answer: `Sizes are measured by hand and can be off by about 1–2 cm, especially for handmade pieces. Check the dimensions on the product page against your space before ordering; if it does not fit, you can return it within ${K.returnDays} days if unused.` },
  { slug: 'bulk-orders', category: 'product', question: 'Do you do bulk or corporate gift orders?',
    answer: `Yes, for 10 or more items we offer a quote and a possible discount. Email ${K.email} with the items, quantity and delivery date. Please allow 3 working days for a quote; made-to-order items take longer.` },
  { slug: 'gift-wrap', category: 'product', question: 'Do you offer gift wrapping and gift messages?',
    answer: `Yes. Gift wrapping is ${WRAP} per order, and a handwritten gift message is free. Add it in the order notes at checkout. Gift-wrapped orders ship with no prices inside the box.` },

  // ---- Account & privacy ----
  { slug: 'guest-checkout', category: 'account', question: 'Do I need an account to order?',
    answer: `You can check out as a guest with just your email and delivery details. An account lets you see Order history, save addresses and use your wishlist, and is needed to check order status here in chat.` },
  { slug: 'forgot-password', category: 'account', question: 'I forgot my password.',
    answer: `Use "Forgot password" on the sign-in page and we will email you a reset link valid for 1 hour. If you do not get it, check spam or email ${K.email}. Never share your password or OTP with anyone, including us.` },
  { slug: 'delete-account', category: 'account', question: 'How do I delete my account and data?',
    answer: `Email ${K.email} from your account email and ask us to delete it. Under the Data Privacy Act you can also request access, correction or deletion; we respond within 15 days. Order and tax records are kept as required by law.` },
  { slug: 'data-privacy', category: 'account', question: 'How do you protect my personal data?',
    answer: `We follow the Philippine Data Privacy Act. We collect only what is needed for your order (name, contact, address, order details), never store card numbers, and never sell your data. Our Privacy Policy has the full details.` },

  // ---- Contact ----
  { slug: 'contact-hours', category: 'general', question: 'What are your store hours and how can I contact you?',
    answer: `We are available ${K.hours}. Email ${K.email}; we reply ${K.emailReply}. Chat messages sent during store hours get a reply ${K.chatReply}. Closed on Sundays and public holidays.` },
  { slug: 'talk-to-human', category: 'general', question: 'Can I talk to a real person?',
    answer: `Yes. Ask me to connect you to the team and a person will take over the chat during store hours (${K.hours}), or email ${K.email}. Outside hours, your message is answered the next working day.` },
]

export type KnowledgeSection = { heading: string; paragraphs: string[] }
export type KnowledgePolicy = { slug: string; title: string; summary: string; sections: KnowledgeSection[] }
export type KnowledgePage = { slug: string; title: string; sections: KnowledgeSection[] }

export const POLICIES: KnowledgePolicy[] = [
  {
    slug: 'shipping-policy', title: 'Shipping Policy',
    summary: `Delivery areas, fees, timelines and what happens when a delivery fails.`,
    sections: [
      { heading: 'Where we deliver', paragraphs: [`We deliver anywhere in the Philippines that our couriers can reach. We do not ship outside the Philippines.`] },
      { heading: 'Shipping fees', paragraphs: [
        `Delivery is a flat ${FEE} per order nationwide (Metro Manila, Luzon, Visayas, Mindanao and remote islands). Orders with a subtotal of ${FREE} or more ship free. Where a live Lalamove quote is available for your address, the quote shown at checkout applies.`,
        `Cash on delivery has no extra fee and is available for order totals up to ${COD}.` ] },
      { heading: 'Processing and delivery times', paragraphs: [
        `Paid orders are prepared within ${K.processingDays} working day; orders paid before ${K.sameDayCutoff} Monday to Saturday are usually packed the same day.`,
        `Estimated delivery after packing: Metro Manila ${K.etaMetro}; other Luzon ${K.etaLuzon}; Visayas and Mindanao ${K.etaVisMin}; remote islands ${K.etaRemote}. Couriers deliver Monday to Saturday, about 9:00 AM to 6:00 PM, and not on Sundays.` ] },
      { heading: 'Tracking', paragraphs: [`Your order timeline in Order history shows the status and tracking number. We also email you when the order is packed and out for delivery.`] },
      { heading: 'Failed deliveries', paragraphs: [`Couriers attempt delivery up to ${K.deliveryAttempts} times. If all fail, the parcel returns to us. We can re-send it for another ${FEE}, or refund the order minus the original delivery fee.`] },
      { heading: 'Address changes', paragraphs: [`You can change the address until the order is handed to the courier (usually within ${K.processingDays} working day of payment). After that, the address cannot be changed.`] },
    ],
  },
  {
    slug: 'returns-refund-policy', title: 'Returns and Refund Policy',
    summary: `${K.returnDays}-day returns, who pays shipping, damaged items, non-returnable items and refund timelines.`,
    sections: [
      { heading: 'Return window and condition', paragraphs: [
        `You may return an item within ${K.returnDays} days of delivery if it is unused, unwashed and in its original packaging with all parts. Contact ${K.email} with your order number and reason first; do not send items back without our confirmation.`,
        `Natural variation in handmade pieces is not a defect, but such items can still be returned within ${K.returnDays} days if unused.` ] },
      { heading: 'Damaged, defective or wrong items', paragraphs: [
        `Report within ${K.returnDays} days of delivery with your order number and clear photos of the item and packaging. We then choose, with you, a replacement or a full refund, and we pay the return courier and refund the original delivery fee.` ] },
      { heading: 'Return shipping', paragraphs: [`Change-of-mind returns: the customer pays return shipping (typically around ${FEE}); the original delivery fee is not refunded. Damaged, defective or wrong items: Tahanan pays.`] },
      { heading: 'Items that cannot be returned', paragraphs: [`Opened candles and diffusers, used bed linens, towels and cushion covers, personalized or made-to-order items and gift cards, unless they arrive damaged or defective.`] },
      { heading: 'Refund timelines', paragraphs: [
        `Refunds go to the original payment method after we receive and check the item. GCash and Maya: ${K.refundEwallet}. Credit and debit cards: ${K.refundCard}, depending on the bank. Cash on delivery: bank transfer or GCash to an account in the customer's name, ${K.refundBank} after details are received.`,
        `Duplicate charges are refunded in full within ${K.duplicateRefundDays} working days of confirmation.` ] },
      { heading: 'Exchanges', paragraphs: [`Exchanges for size or colour are available within ${K.returnDays} days if the item is unused and the replacement is in stock. Delivery of the replacement is ${FEE} unless the original was defective.`] },
    ],
  },
  {
    slug: 'payment-policy', title: 'Payment Policy',
    summary: 'Accepted payment methods, COD rules, VAT, promo codes and payment problems.',
    sections: [
      { heading: 'Accepted methods', paragraphs: [`We accept GCash, Maya, Visa and Mastercard credit and debit cards, and cash on delivery. Online payments are processed by our payment partners; Tahanan never stores your card number, CVV or OTP.`] },
      { heading: 'Cash on delivery', paragraphs: [`COD is available for order totals up to ${COD} in covered areas, with no extra fee (${peso(K.codFee)}). Please prepare the exact amount. Repeated refused COD deliveries may lead us to require online payment for future orders.`] },
      { heading: 'Prices and VAT', paragraphs: [`Prices are in Philippine pesos and include 12% VAT. A receipt is emailed on order confirmation; request a company invoice with TIN within 7 days of delivery.`] },
      { heading: 'Promo codes', paragraphs: [`One promo code per order, no stacking, and codes cannot be added after placing the order. ${K.welcomeCode} gives ${K.welcomePercent}% off a first order with a minimum spend of ${peso(K.welcomeMin)}. Discounts apply to items, not delivery.`] },
      { heading: 'Failed or duplicate payments', paragraphs: [`If a payment fails, you are not charged for the order. If you are charged but the order is unpaid after 30 minutes, or charged twice, email ${K.email} with screenshots; duplicate charges are refunded within ${K.duplicateRefundDays} working days of confirmation.`] },
      { heading: 'Installments', paragraphs: [`Tahanan does not offer its own installment plans. Some card issuers allow converting a purchase to installments after payment; terms are set by the bank.`] },
    ],
  },
  {
    slug: 'privacy-policy', title: 'Privacy Policy',
    summary: 'How we collect, use, and protect your personal data under the Data Privacy Act.',
    sections: [
      { heading: 'What we collect', paragraphs: [`We collect the details needed to fulfil your order: name, email, phone number, delivery address, order history and, if you use chat, your messages to our assistant. We do not store card numbers.`] },
      { heading: 'How we use it', paragraphs: [`To process and deliver orders, send order updates, provide support and prevent fraud. We share data only with couriers and payment partners as needed to complete your order. We do not sell personal data.`] },
      { heading: 'Your rights', paragraphs: [`Under the Philippine Data Privacy Act (RA 10173) you may access, correct, object to the processing of, or request deletion of your personal data. Email ${K.email}; we respond within 15 days.`] },
      { heading: 'Retention', paragraphs: [`Account data is kept while your account is active. Order and tax records are kept for up to 5 years as required by law; chat logs are kept for up to 12 months.`] },
      { heading: 'Security and contact', paragraphs: [`Data is encrypted in transit and access is limited to authorised staff. For privacy concerns contact our data protection contact at ${K.email}.`] },
    ],
  },
  {
    slug: 'terms-of-sale', title: 'Terms of Sale',
    summary: 'Prices, order acceptance, availability, cancellation and liability.',
    sections: [
      { heading: 'Orders and acceptance', paragraphs: [`Placing an order is an offer to buy. We accept it when payment is confirmed (or, for COD, when we confirm by email). We may cancel and fully refund an order if an item is unavailable or a price was clearly listed in error.`] },
      { heading: 'Prices and availability', paragraphs: [`Prices are in PHP including 12% VAT and may change without notice, but not for orders already confirmed. Stock is reserved only after payment; we do not take pre-orders or backorders.`] },
      { heading: 'Cancellation', paragraphs: [`You may cancel free within ${K.cancelHours} hours of ordering or any time before the order is packed. After packing, use our ${K.returnDays}-day return policy.`] },
      { heading: 'Delivery and risk', paragraphs: [`Delivery estimates are not guarantees. Risk of loss passes to you on delivery. Please check the parcel on arrival and report damage within ${K.returnDays} days.`] },
      { heading: 'Liability and governing law', paragraphs: [`Our liability is limited to the price paid for the item. These terms are governed by the laws of the Republic of the Philippines.`] },
    ],
  },
  {
    slug: 'warranty-policy', title: 'Warranty Policy',
    summary: `${K.warrantyMonths}-month warranty against manufacturing defects.`,
    sections: [
      { heading: 'Coverage', paragraphs: [`Every item is covered for ${K.warrantyMonths} months from delivery against manufacturing defects such as faulty wiring in lamps, cracked seams, or structural failure under normal use.`] },
      { heading: 'Not covered', paragraphs: [`Accidental damage, misuse, normal wear, fading from sunlight, damage from improper cleaning or bulbs above the stated wattage, and natural variations in handmade items.`] },
      { heading: 'How to claim', paragraphs: [`Email ${K.email} with your order number and photos or a short video of the defect. We reply ${K.emailReply}. Approved claims are repaired, replaced or refunded at our choice, and we pay the courier.`] },
    ],
  },
]

export const PAGES: KnowledgePage[] = [
  {
    slug: 'about', title: 'About',
    sections: [
      { heading: 'About Tahanan', paragraphs: [
        `Tahanan is a Metro Manila home-goods shop. We work with small workshops across the Philippines and select textiles, lighting, tableware and small furniture for everyday life.`,
        `Prices are in Philippine pesos and include 12% VAT. We ship nationwide, Monday to Saturday.` ] },
    ],
  },
  {
    slug: 'store-info', title: 'Store information',
    sections: [
      { heading: 'Where we are', paragraphs: [`Tahanan is an online shop based in Metro Manila, Philippines. Orders are packed from our Metro Manila warehouse; there is no walk-in store, so pick-up is not available.`] },
      { heading: 'Hours and contact', paragraphs: [`Store hours: ${K.hours}. Email ${K.email}; we reply ${K.emailReply}. Chat replies come ${K.chatReply}.`] },
      { heading: 'At a glance', paragraphs: [`Delivery ${FEE} flat, free from ${FREE}. COD up to ${COD}. ${K.returnDays}-day returns. ${K.warrantyMonths}-month warranty. Gift wrapping ${WRAP}.`] },
    ],
  },
  {
    slug: 'shipping', title: 'Shipping',
    sections: [
      { heading: 'Delivery', paragraphs: [`Flat ${FEE} delivery nationwide, free from ${FREE}. Metro Manila ${K.etaMetro}; other Luzon ${K.etaLuzon}; Visayas and Mindanao ${K.etaVisMin}; remote islands ${K.etaRemote}. See our Shipping Policy for details.`] },
    ],
  },
  {
    slug: 'returns', title: 'Returns',
    sections: [
      { heading: 'Returns', paragraphs: [`Unused items in their original packaging can be returned within ${K.returnDays} days of delivery. Refunds take ${K.refundEwallet} for GCash and Maya and ${K.refundCard} for cards. See our Returns and Refund Policy for details.`] },
    ],
  },
  {
    slug: 'contact', title: 'Contact',
    sections: [
      { heading: 'Contact us', paragraphs: [`Email ${K.email}. We are available ${K.hours} and reply ${K.emailReply}.`] },
    ],
  },
]

/** Where a policy/page citation should link on the storefront (client routes exist for these). */
export const POLICY_URLS: Record<string, string> = {
  'shipping-policy': '/shipping',
  'returns-refund-policy': '/returns',
  'warranty-policy': '/returns#warranty',
  'payment-policy': '/faq#payment',
  'privacy-policy': '/faq#account',
  'terms-of-sale': '/faq',
}
export const PAGE_URLS: Record<string, string> = { 'store-info': '/about' }

type AnyRecord = Record<string, unknown>

function textNode(text: string): AnyRecord {
  return { type: 'text', text, format: 0, style: '', mode: 'normal', detail: 0, version: 1 }
}

function block(type: string, extra: AnyRecord, text: string): AnyRecord {
  return { type, format: '', indent: 0, version: 1, direction: 'ltr', children: [textNode(text)], ...extra }
}

export function richTextFromSections(sections: KnowledgeSection[]): AnyRecord {
  const children: AnyRecord[] = []
  for (const section of sections) {
    children.push(block('heading', { tag: 'h2' }, section.heading))
    for (const paragraph of section.paragraphs) children.push(block('paragraph', {}, paragraph))
  }
  return { root: { type: 'root', format: '', indent: 0, version: 1, direction: 'ltr', children } }
}

export function richTextFromParagraph(text: string): AnyRecord {
  return { root: { type: 'root', format: '', indent: 0, version: 1, direction: 'ltr', children: [block('paragraph', {}, text)] } }
}

async function upsertDoc(payload: Payload, collection: CollectionSlug, where: AnyRecord, data: AnyRecord): Promise<void> {
  const found = await payload.find({ collection, where: where as never, limit: 1, depth: 0, overrideAccess: true })
  if (found.docs[0]) {
    await payload.update({ collection, id: found.docs[0].id, data: data as never, overrideAccess: true })
  } else {
    await payload.create({ collection, data: data as never, overrideAccess: true })
  }
}

/** Idempotent: FAQs upsert by question text, policies and pages by slug. */
export async function seedKnowledge(payload: Payload): Promise<{ faqs: number; policies: number; pages: number }> {
  for (const [index, faq] of FAQS.entries()) {
    await upsertDoc(payload, 'faqs', { question: { equals: faq.question } }, {
      question: faq.question,
      category: faq.category,
      answer: richTextFromParagraph(faq.answer),
      published: true,
      sortOrder: index,
    })
  }
  for (const policy of POLICIES) {
    await upsertDoc(payload, 'policies', { slug: { equals: policy.slug } }, {
      title: policy.title,
      slug: policy.slug,
      version: '1.1',
      effectiveDate: new Date('2026-01-01').toISOString(),
      summary: policy.summary,
      content: richTextFromSections(policy.sections),
      published: true,
    })
  }
  for (const page of PAGES) {
    await upsertDoc(payload, 'pages', { slug: { equals: page.slug } }, {
      title: page.title,
      slug: page.slug,
      content: richTextFromSections(page.sections),
      published: true,
    })
  }
  return { faqs: FAQS.length, policies: POLICIES.length, pages: PAGES.length }
}
