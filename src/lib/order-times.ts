/** Time slots for scheduled orders, in the restaurant's own time zone. Shared by the page and the server. */
import { openingHours } from '../data/scene'
import { ordering, readyIn, type OrderMode } from '../data/ordering'

export interface Slot { value: string; label: string }
export interface SlotDay { id: string; label: string; slots: Slot[] }

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
const label = (min: number) => {
  const h = Math.floor(min / 60) % 24
  const m = min % 60
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Today's date, weekday and minutes since midnight where the restaurant is. */
function localNow(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: openingHours.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    day: DAY.indexOf(get('weekday').replace('.', '')),
    min: Number(get('hour')) * 60 + Number(get('minute')),
  }
}
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Ready-time choices for today and the next days. A slot's value is "YYYY-MM-DD HH:MM" local time. */
export function orderSlots(mode: OrderMode, now = new Date()): SlotDay[] {
  const { date, day, min } = localNow(now)
  const step = ordering.slotMinutes
  const earliest = Math.ceil((min + readyIn(mode)) / step) * step
  const out: SlotDay[] = []
  for (let i = 0; i <= ordering.daysAhead; i++) {
    const h = openingHours.days[(day + i) % 7]
    if (!h) continue
    const open = toMin(h.open)
    let close = toMin(h.close)
    if (close <= open) close += 24 * 60 // closes after midnight
    // the first slot is when the kitchen could have it ready after opening
    let from = Math.ceil((open + readyIn(mode)) / step) * step
    if (i === 0) from = Math.max(from, earliest)
    const slots: Slot[] = []
    for (let t = from; t <= close - step; t += step) {
      const d = addDays(date, i + Math.floor(t / 1440))
      const tt = t % 1440
      slots.push({ value: `${d} ${String(Math.floor(tt / 60)).padStart(2, '0')}:${String(tt % 60).padStart(2, '0')}`, label: label(t) })
    }
    if (slots.length) out.push({ id: addDays(date, i), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY[(day + i) % 7], slots })
  }
  return out
}

/** "Today 6:30 PM" style text for a slot value. */
export function slotText(value: string, mode: OrderMode, now = new Date()) {
  for (const d of orderSlots(mode, now)) {
    const s = d.slots.find((x) => x.value === value)
    if (s) return `${d.label} ${s.label}`
  }
  return ''
}
