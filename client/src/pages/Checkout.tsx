import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShoppingBag } from 'lucide-react'

import { AddressPicker, type AddressSelection } from '../components/checkout/AddressPicker'
import { CheckoutSummary } from '../components/checkout/CheckoutSummary'
import { PromoField } from '../components/checkout/PromoField'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { formatCurrency } from '../lib/currency'
import { getAddresses, saveAddress, type SavedAddress } from '../services/addresses'
import {
  checkout,
  getPaymentMethods,
  previewPromo,
  quoteShipping,
  rememberOrderToken,
} from '../services/checkout'

/** Same limit the agent and CMS enforce for the street line. */
const STREET_MAX = 160

const EMPTY_ADDRESS: AddressSelection = {
  regionCode: '',
  regionName: '',
  provinceCode: '',
  provinceName: '',
  cityCode: '',
  cityName: '',
  barangayCode: '',
  barangayName: '',
}

type PaymentChoice = 'paymongo' | 'stripe' | 'cod'

function PaymentOptions({
  cardAvailable,
  gcashLive,
  value,
  onChange,
}: {
  cardAvailable: boolean
  gcashLive: boolean
  value: PaymentChoice
  onChange: (value: PaymentChoice) => void
}) {
  const option = (id: PaymentChoice, title: string, note: string) => (
    <button
      type="button"
      onClick={() => onChange(id)}
      className={`border p-4 text-left ${value === id ? 'border-black bg-secondary' : 'border-border'}`}
    >
      <p className="text-xs font-bold uppercase tracking-widest">{title}</p>
      <p className="text-[11px] text-muted-foreground mt-1">{note}</p>
    </button>
  )
  return (
    <div className={`grid grid-cols-1 gap-3 ${cardAvailable ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {cardAvailable && option('stripe', 'Card', 'Stripe · test mode (4242 4242 4242 4242)')}
      {option('paymongo', 'GCash / Maya / card', gcashLive ? 'PayMongo · test mode' : 'PayMongo · demo mock')}
      {option('cod', 'Cash on delivery', 'Pay the courier on arrival')}
    </div>
  )
}

export default function Checkout() {
  const navigate = useNavigate()
  const { cart, subtotalCentavos, refreshCart } = useCart()
  const { customer } = useAuth()
  const [address, setAddress] = useState<AddressSelection>(EMPTY_ADDRESS)
  const [recipient, setRecipient] = useState(customer?.name ?? '')
  const [phone, setPhone] = useState(customer?.phone ?? '')
  const [street, setStreet] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [landmark, setLandmark] = useState('')
  const [email, setEmail] = useState(customer?.email ?? '')
  const [promoCode, setPromoCode] = useState('')
  const [promoDiscountCentavos, setPromoDiscountCentavos] = useState(0)
  const [promoMessage, setPromoMessage] = useState<string | null>(null)
  const [checkingPromo, setCheckingPromo] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<'paymongo' | 'stripe' | 'cod'>('paymongo')
  const [cardAvailable, setCardAvailable] = useState(false)
  const [gcashLive, setGcashLive] = useState(false)
  const [consent, setConsent] = useState(false)
  const [shippingCentavos, setShippingCentavos] = useState(0)
  const [shippingLabel, setShippingLabel] = useState('Calculated at checkout')
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([])
  const [saveThisAddress, setSaveThisAddress] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const idempotencyKey = useRef(crypto.randomUUID())

  const items = cart?.items ?? []
  const totalCentavos = Math.max(0, subtotalCentavos + shippingCentavos - promoDiscountCentavos)

  useEffect(() => {
    getPaymentMethods()
      .then((methods) => {
        setCardAvailable(methods.some((m) => m.id === 'stripe'))
        setGcashLive(methods.some((m) => m.id === 'paymongo' && m.mode === 'live'))
      })
      .catch(() => setCardAvailable(false))
  }, [])

  useEffect(() => {
    if (!customer) return
    setEmail((value) => value || customer.email)
    setRecipient((value) => value || customer.name || '')
    setPhone((value) => value || customer.phone || '')
    getAddresses().then(setSavedAddresses).catch(() => undefined)
  }, [customer])

  const applySavedAddress = (id: string) => {
    const saved = savedAddresses.find((address) => address.id === id)
    if (!saved) return
    setRecipient(saved.recipient)
    setPhone(saved.phone)
    setStreet(saved.street)
    setPostalCode(saved.postalCode ?? '')
    setLandmark(saved.landmark ?? '')
    setAddress({
      regionCode: saved.regionCode ?? '',
      regionName: saved.region,
      provinceCode: saved.provinceCode ?? '',
      provinceName: saved.province ?? '',
      cityCode: saved.cityCode ?? '',
      cityName: saved.city,
      barangayCode: saved.barangayCode ?? '',
      barangayName: saved.barangay,
    })
  }

  useEffect(() => {
    if (subtotalCentavos <= 0) return
    quoteShipping(subtotalCentavos)
      .then((quote) => {
        setShippingCentavos(quote.feeCentavos)
        setShippingLabel(
          quote.feeCentavos === 0
            ? 'Free delivery'
            : `${formatCurrency(quote.feeCentavos)} · ${quote.eta}`,
        )
      })
      .catch(() => setShippingCentavos(0))
  }, [subtotalCentavos])

  const applyPromo = async () => {
    if (!promoCode.trim()) return
    setCheckingPromo(true)
    setPromoMessage(null)
    try {
      const preview = await previewPromo(promoCode.trim(), subtotalCentavos)
      setPromoDiscountCentavos(preview.discountCentavos)
      setPromoMessage(
        preview.discountCentavos > 0
          ? `Promo applied: ${formatCurrency(preview.discountCentavos)} off`
          : 'Promo code is valid but has no discount for this order.',
      )
    } catch (err) {
      setPromoDiscountCentavos(0)
      setPromoMessage(err instanceof Error ? err.message : 'Promo code is not valid')
    } finally {
      setCheckingPromo(false)
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const result = await checkout({
        email,
        shippingAddress: {
          recipient,
          phone,
          region: address.regionName,
          province: address.provinceName,
          city: address.cityName,
          barangay: address.barangayName,
          street,
          postalCode: postalCode || undefined,
          landmark: landmark || undefined,
        },
        paymentMethod,
        promoCode: promoCode || undefined,
        consent,
        idempotencyKey: idempotencyKey.current,
      })
      if (customer && saveThisAddress) {
        await saveAddress({
          label: 'Checkout address',
          recipient,
          phone,
          region: address.regionName,
          province: address.provinceName,
          city: address.cityName,
          barangay: address.barangayName,
          street,
          postalCode: postalCode || undefined,
          landmark: landmark || undefined,
          regionCode: address.regionCode,
          provinceCode: address.provinceCode,
          cityCode: address.cityCode,
          barangayCode: address.barangayCode,
        }).catch(() => undefined)
      }
      await refreshCart()
      if (result.checkoutUrl) {
        // Hosted payment page (Stripe). It returns to /checkout/return, which verifies the payment.
        rememberOrderToken(result.order.orderNumber, result.accessToken)
        window.location.assign(result.checkoutUrl)
        return
      }
      const params = new URLSearchParams({
        order: result.order.orderNumber,
        token: result.accessToken,
      })
      navigate(`/checkout/return?${params.toString()}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed')
    } finally {
      setSubmitting(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="max-w-[1400px] mx-auto px-6 py-24 text-center">
        <ShoppingBag className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
        <h1 className="text-2xl font-bold mb-4">Your bag is empty</h1>
        <Link to="/">
          <Button>Continue shopping</Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16">
      <h1 className="text-4xl font-bold uppercase tracking-tighter mb-12">Checkout</h1>

      <form onSubmit={submit} className="grid grid-cols-1 lg:grid-cols-12 gap-16">
        <div className="lg:col-span-7 space-y-10">
          <section className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.3em]">Contact</h2>
            <div>
              <Label htmlFor="checkout-email" className="text-[10px] uppercase tracking-widest">
                Email
              </Label>
              <Input
                id="checkout-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-11 rounded-none"
              />
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.3em]">Delivery</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="recipient" className="text-[10px] uppercase tracking-widest">Recipient</Label>
                <Input id="recipient" required value={recipient} onChange={(e) => setRecipient(e.target.value)} className="mt-2 h-11 rounded-none" />
              </div>
              <div>
                <Label htmlFor="phone" className="text-[10px] uppercase tracking-widest">Mobile number</Label>
                <Input id="phone" required placeholder="09xx xxx xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-2 h-11 rounded-none" />
              </div>
            </div>
            {savedAddresses.length > 0 && (
              <div>
                <Label htmlFor="saved-address" className="text-[10px] uppercase tracking-widest">Saved address</Label>
                <select
                  id="saved-address"
                  className="mt-2 h-11 w-full rounded-none border border-border bg-background px-3 text-xs uppercase tracking-widest"
                  defaultValue=""
                  onChange={(event) => applySavedAddress(event.target.value)}
                >
                  <option value="">Use a new address</option>
                  {savedAddresses.map((saved) => (
                    <option key={saved.id} value={saved.id}>
                      {saved.label || saved.recipient} · {saved.city}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <AddressPicker value={address} onChange={setAddress} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Label htmlFor="street" className="text-[10px] uppercase tracking-widest">House / street</Label>
                <Input
                  id="street"
                  required
                  value={street}
                  maxLength={STREET_MAX}
                  aria-describedby="street-hint"
                  onChange={(e) => setStreet(e.target.value)}
                  className="mt-2 h-11 rounded-none"
                />
                <p
                  id="street-hint"
                  role={street.length >= STREET_MAX ? 'alert' : undefined}
                  className={`mt-1 text-[10px] ${street.length >= STREET_MAX ? 'text-destructive' : 'text-muted-foreground'}`}
                >
                  {street.length >= STREET_MAX
                    ? `That is the longest we can take (${STREET_MAX} characters). Put the rest in the landmark field.`
                    : `${street.length}/${STREET_MAX} characters`}
                </p>
              </div>
              <div>
                <Label htmlFor="postal" className="text-[10px] uppercase tracking-widest">Postal code</Label>
                <Input id="postal" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className="mt-2 h-11 rounded-none" />
              </div>
            </div>
            <div>
              <Label htmlFor="landmark" className="text-[10px] uppercase tracking-widest">Landmark (optional)</Label>
              <Input id="landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} className="mt-2 h-11 rounded-none" />
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.3em]">Payment</h2>
            <PaymentOptions cardAvailable={cardAvailable} gcashLive={gcashLive} value={paymentMethod} onChange={setPaymentMethod} />
            <PromoField
              code={promoCode}
              discountCentavos={promoDiscountCentavos}
              message={promoMessage}
              checking={checkingPromo}
              onCodeChange={(value) => {
                setPromoCode(value)
                setPromoDiscountCentavos(0)
                setPromoMessage(null)
              }}
              onApply={applyPromo}
            />
            <label className="flex items-start gap-3 text-[11px] text-muted-foreground leading-relaxed">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" required />
              <span>
                I agree to the{' '}
                <Link to="/privacy" target="_blank" className="underline">Privacy Policy</Link> and the processing of my data for this order, as
                required by the Data Privacy Act.
              </span>
            </label>
            {customer && (
              <label className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={saveThisAddress}
                  onChange={(event) => setSaveThisAddress(event.target.checked)}
                />
                Save this address to my account
              </label>
            )}
          </section>
        </div>

        <CheckoutSummary
          items={items}
          subtotalCentavos={subtotalCentavos}
          shippingLabel={shippingLabel}
          promoCode={promoCode}
          promoDiscountCentavos={promoDiscountCentavos}
          totalCentavos={totalCentavos}
          error={error}
          submitting={submitting}
          paymentMethod={paymentMethod}
        />
      </form>
    </div>
  )
}
