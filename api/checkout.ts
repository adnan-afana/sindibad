/**
 * POST /api/checkout — turns the customer's cart into a Stripe Checkout page (card, Apple Pay, Google Pay).
 *
 * Prices are never taken from the browser: every line is re-priced here from src/data/menu.ts.
 * Needs these Vercel environment variables (Project → Settings → Environment Variables):
 *   STRIPE_SECRET_KEY   the restaurant's Stripe secret key (sk_live_… or sk_test_… for testing)
 *   STRIPE_TAX_RATE_ID  optional — a Stripe tax rate for 13% HST (txr_…), added to every line
 * Without STRIPE_SECRET_KEY the page shows "online payment is coming soon" instead of failing.
 */
import Stripe from 'stripe'
import { findItem, priceLine, type Selection } from '../src/data/menu'
import { ordering, readyIn, type OrderMode } from '../src/data/ordering'
import { orderSlots, slotText } from '../src/lib/order-times'
import { openStatus } from '../src/lib/opening-hours'

interface CartLine { id: string; qty: number; sel?: Selection; who?: string }
interface Fulfillment { mode?: OrderMode; when?: string; table?: string }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export async function POST(request: Request) {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return json({ error: 'payments-not-configured' }, 503)

  let body: { lines?: CartLine[]; note?: string; fulfillment?: Fulfillment }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'bad-request' }, 400)
  }
  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 60) : []
  if (!lines.length) return json({ error: 'empty-cart' }, 400)

  // pickup / delivery / dine-in, and ASAP (only while open) or one of today's/tomorrow's slots
  const f = body.fulfillment ?? {}
  const mode: OrderMode = ordering.modes.some((m) => m.id === f.mode) ? f.mode! : 'pickup'
  const when = String(f.when ?? 'asap')
  const slots = orderSlots(mode)
  if (when === 'asap') {
    if (!openStatus().open || !slots[0] || slots[0].label !== 'Today') return json({ error: 'closed' }, 400)
  } else if (!slots.some((d) => d.slots.some((x) => x.value === when))) {
    return json({ error: 'bad-time' }, 400)
  }
  const whenText = when === 'asap' ? `ASAP (~${readyIn(mode)} min)` : slotText(when, mode)
  const table = mode === 'dinein' ? String(f.table ?? '').slice(0, 10) : ''

  const taxRate = process.env.STRIPE_TAX_RATE_ID
  const items: Stripe.Checkout.SessionCreateParams.LineItem[] = []
  const summary: string[] = []
  for (const line of lines) {
    const item = findItem(String(line.id))
    const qty = Math.floor(Number(line.qty))
    if (!item || !(qty >= 1 && qty <= 30)) return json({ error: 'bad-item' }, 400)
    const priced = priceLine(item, line.sel ?? {})
    if (!priced.valid) return json({ error: 'bad-option' }, 400)
    items.push({
      quantity: qty,
      price_data: {
        currency: 'cad',
        unit_amount: Math.round(priced.unit * 100),
        product_data: { name: item.name, ...(priced.summary ? { description: priced.summary } : {}) },
      },
      ...(taxRate ? { tax_rates: [taxRate] } : {}),
    })
    const who = String(line.who ?? '').trim().slice(0, 24)
    summary.push(`${who ? `[${who}] ` : ''}${qty}× ${item.name}${priced.summary ? ` (${priced.summary})` : ''}`)
  }
  if (mode === 'delivery' && ordering.deliveryFee > 0) {
    items.push({
      quantity: 1,
      price_data: { currency: 'cad', unit_amount: Math.round(ordering.deliveryFee * 100), product_data: { name: 'Delivery fee' } },
      ...(taxRate ? { tax_rates: [taxRate] } : {}),
    })
  }
  const modeName = ordering.modes.find((m) => m.id === mode)!.label

  const origin = new URL(request.url).origin
  const note = String(body.note ?? '').slice(0, 450)
  const stripe = new Stripe(key)
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: items,
      phone_number_collection: { enabled: true },
      ...(mode === 'delivery' ? { shipping_address_collection: { allowed_countries: ['CA'] } } : {}),
      custom_fields: [
        { key: 'order_name', label: { type: 'custom', custom: mode === 'dinein' ? 'Name for the order' : mode === 'delivery' ? 'Name for delivery' : 'Name for pickup' }, type: 'text' },
      ],
      custom_text: { submit: { message: `${modeName} · ${whenText}${table ? ` · Table ${table}` : ''}` } },
      payment_intent_data: { description: `Sindibad ${modeName.toLowerCase()} order · ${whenText}` },
      metadata: { mode: modeName, when: whenText, table, order: summary.join('; ').slice(0, 490), note },
      success_url: `${origin}/order?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/order?cancelled=1`,
    })
    return json({ url: session.url })
  } catch (e) {
    console.error('checkout failed', e)
    return json({ error: 'stripe-error' }, 502)
  }
}
