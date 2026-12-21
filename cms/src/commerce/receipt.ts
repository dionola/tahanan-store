import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

type ReceiptOrder = {
  orderNumber: string
  createdAt?: string
  status?: string
  paymentMethod?: string
  items?: Array<{
    variantName?: string
    quantity?: number
    unitPriceCentavos?: number
    lineTotalCentavos?: number
    product?: { title?: string } | number
  }>
  shippingAddress?: Record<string, string>
  subtotalCentavos?: number
  discountCentavos?: number
  shippingCentavos?: number
  vatCentavos?: number
  totalCentavos?: number
}

function pesos(centavos = 0): string {
  return `PHP ${(centavos / 100).toFixed(2)}`
}

export async function createReceipt(order: ReceiptOrder): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595, 842])
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.1, 0.1, 0.09)
  const muted = rgb(0.45, 0.45, 0.42)
  let y = 790

  const text = (value: string, size = 10, color = ink, isBold = false, x = 48) => {
    page.drawText(value, { x, y, size, font: isBold ? bold : font, color })
  }

  text('TINDAHAN', 22, ink, true)
  text('Metro Manila, Philippines', 9, muted)
  y -= 40

  text('ORDER RECEIPT', 11, muted, true)
  text(order.orderNumber, 18, ink, true)
  y -= 18
  text(
    `${order.createdAt ? new Date(order.createdAt).toLocaleString('en-PH') : ''}  ·  ${order.status ?? ''}`,
    9,
    muted,
  )
  y -= 32

  const address = order.shippingAddress ?? {}
  text('SHIP TO', 9, muted, true)
  y -= 14
  text(address.recipient ?? '', 10)
  y -= 13
  text(address.phone ?? '', 9, muted)
  y -= 13
  text(
    [address.street, address.barangay, address.city, address.province]
      .filter(Boolean)
      .join(', '),
    9,
    muted,
  )
  y -= 36

  text('ITEMS', 9, muted, true)
  y -= 18
  for (const item of order.items ?? []) {
    const title = typeof item.product === 'object' ? item.product.title ?? 'Item' : 'Item'
    text(`${item.quantity ?? 0} × ${title}`, 10)
    text(`${item.variantName ?? ''}`, 8, muted, false, 48)
    text(pesos(item.lineTotalCentavos ?? 0), 10, ink, false, 460)
    y -= 24
  }

  y -= 10
  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, color: rgb(0.85, 0.85, 0.82) })
  y -= 22
  text('Subtotal', 10, muted)
  text(pesos(order.subtotalCentavos), 10, ink, false, 460)
  y -= 16
  if ((order.discountCentavos ?? 0) > 0) {
    text('Discount', 10, muted)
    text(`- ${pesos(order.discountCentavos)}`, 10, ink, false, 460)
    y -= 16
  }
  text('Delivery', 10, muted)
  text(pesos(order.shippingCentavos), 10, ink, false, 460)
  y -= 16
  text('VAT included (12%)', 9, muted)
  text(pesos(order.vatCentavos), 9, muted, false, 460)
  y -= 24
  text('TOTAL', 12, ink, true)
  text(pesos(order.totalCentavos), 12, ink, true, 460)
  y -= 38

  text(`Payment: ${order.paymentMethod ?? ''}`, 9, muted)
  y -= 20
  text('This receipt is generated from the Tahanan order record.', 8, muted)
  text('Prices are VAT-inclusive. Keep this receipt for returns.', 8, muted)

  return pdf.save()
}
