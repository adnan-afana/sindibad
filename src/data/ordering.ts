/**
 * How online orders are fulfilled. Everything marked PLACEHOLDER is the owner's call.
 * Used by the order page and by api/checkout.ts (the server checks the same rules).
 */
export type OrderMode = 'pickup' | 'delivery' | 'dinein'

export const ordering = {
  /** minutes the kitchen needs to get an order ready — shown as "ASAP · 25 min" */
  prepMinutes: 25, // PLACEHOLDER
  /** extra minutes on the road for delivery orders */
  deliveryMinutes: 20, // PLACEHOLDER
  /** delivery fee in CAD, added as its own line at payment (0 = no fee, nothing is shown) */
  deliveryFee: 0,
  /** scheduled orders: slots every N minutes, up to this many days ahead (0 = today only) */
  slotMinutes: 15,
  /** PLACEHOLDER — the AI ordering assistant the group-order link / QR code opens (gets ?group=…&host=…).
   *  Empty = the link opens this order page. */
  groupInviteUrl: '',
  daysAhead: 1,
  modes: [
    { id: 'pickup', label: 'Pickup' },
    { id: 'delivery', label: 'Delivery' },
    { id: 'dinein', label: 'Dine-in' },
  ] as { id: OrderMode; label: string }[],
}

/** Minutes from now until an ASAP order is ready for this mode. */
export const readyIn = (mode: OrderMode) => ordering.prepMinutes + (mode === 'delivery' ? ordering.deliveryMinutes : 0)
