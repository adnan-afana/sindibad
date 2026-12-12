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

interface CartLine { id: string; qty: number; sel?: Selection }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export async function POST(request: Request) {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return json({ error: 'payments-not-configured' }, 503)

  let body: { lines?: CartLine[]; note?: string }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'bad-request' }, 400)
  }
  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 60) : []
  if (!lines.length) return json({ error: 'empty-cart' }, 400)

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
    summary.push(`${qty}× ${item.name}${priced.summary ? ` (${priced.summary})` : ''}`)
  }

  const origin = new URL(request.url).origin
  const note = String(body.note ?? '').slice(0, 450)
  const stripe = new Stripe(key)
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: items,
      phone_number_collection: { enabled: true },
      custom_fields: [
        { key: 'pickup_name', label: { type: 'custom', custom: 'Name for pickup' }, type: 'text' },
      ],
      payment_intent_data: { description: 'Sindibad pickup order' },
      metadata: { order: summary.join('; ').slice(0, 490), note },
      success_url: `${origin}/order?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/order?cancelled=1`,
    })
    return json({ url: session.url })
  } catch (e) {
    console.error('checkout failed', e)
    return json({ error: 'stripe-error' }, 502)
  }
}
