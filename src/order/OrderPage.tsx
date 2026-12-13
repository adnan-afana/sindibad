import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { assets, imageSize } from '../data/scene'
import { contact } from '../data/sections'
import { findItem, imageOf, menu, money, priceLine, type MenuItem, type Selection } from '../data/menu'
import { openStatus } from '../lib/opening-hours'
import { orderSlots, slotText } from '../lib/order-times'
import { ordering, readyIn, type OrderMode } from '../data/ordering'
import { catering } from '../data/sections'
import qrcode from 'qrcode-generator'

/** who: the person this dish is for, in a group order */
interface CartLine { key: string; id: string; qty: number; sel: Selection; who?: string }
/** A group order: the organiser shares a link; everyone adds their own items; the organiser pays. */
interface Group { on: boolean; id: string; people: string[]; current: string; limit: number | null; closesAt: number | null }

const STORE = 'sindibad-cart-v1'
const loadCart = (): CartLine[] => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(v) ? v.filter((l) => findItem(l.id) && l.qty > 0) : []
  } catch {
    return []
  }
}
const lineKey = (id: string, sel: Selection, who?: string) => `${id}|${JSON.stringify(sel)}${who ? `|${who}` : ''}`
const load = <T,>(k: string, fallback: T): T => {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback }
}
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }
const NO_GROUP: Group = { on: false, id: '', people: [], current: '', limit: null, closesAt: null }
/** Default selection: first choice of every "pick one" option, no extras. */
/** Drop empty extras so "no extras" always matches the same cart line. */
const clean = (raw: Selection): Selection =>
  Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' || Object.keys(v).length))
/** Short label for one version of a dish ("No extras" when nothing was added). */
const variantLabel = (item: MenuItem, sel: Selection) => priceLine(item, sel).summary || (item.options?.some((o) => o.kind === 'extras') ? 'No extras' : 'Standard')
const defaultSel = (item: MenuItem): Selection =>
  Object.fromEntries((item.options ?? []).filter((o) => o.kind === 'one').map((o) => [o.id, o.choices[0].id]))

/** A bottom sheet whose content does not fit opens straight to full screen; it also expands when scrolled. */
function useFullSheet(active: boolean, deps: unknown[]) {
  const body = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  useLayoutEffect(() => {
    if (!active) { setFull(false); return }
    const el = body.current
    if (el && el.scrollHeight > el.clientHeight + 4) setFull(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ...deps])
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => { if (e.currentTarget.scrollTop > 8) setFull(true) }
  return { body, full, onScroll }
}

export default function OrderPage() {
  const params = new URLSearchParams(location.search)
  const [paid] = useState(params.get('paid') === '1')
  const [cart, setCart] = useState<CartLine[]>(() => (paid ? [] : loadCart()))
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState<{ item: MenuItem; note?: string; editKey?: string } | null>(null)
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [active, setActive] = useState(menu[0].id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [bump, setBump] = useState(0)
  const [navOpen, setNavOpen] = useState(false)
  const [status, setStatus] = useState(openStatus)
  // how and when: pickup / delivery / dine-in, ASAP or a scheduled time
  const [mode, setMode] = useState<OrderMode>(() => load<OrderMode>('sindibad-mode', 'pickup'))
  const [when, setWhen] = useState('asap')
  const [table, setTable] = useState('')
  const [group, setGroup] = useState<Group>(() => (paid ? NO_GROUP : { ...NO_GROUP, ...load<Partial<Group>>('sindibad-group', {}) }))
  const [panel, setPanel] = useState<null | 'when' | 'group' | 'catering'>(null)
  useEffect(() => save('sindibad-mode', mode), [mode])
  useEffect(() => save('sindibad-group', group), [group])
  const slots = useMemo(() => orderSlots(mode), [mode, status]) // eslint-disable-line react-hooks/exhaustive-deps
  // ASAP only while the kitchen is open and can still finish before closing
  const asapOk = status.open && slots[0]?.slots.length > 0 && slots[0].label === 'Today'
  useEffect(() => {
    const all = slots.flatMap((d) => d.slots.map((x) => x.value))
    if (when === 'asap' ? !asapOk : !all.includes(when)) setWhen(asapOk ? 'asap' : all[0] ?? 'asap')
  }, [slots, asapOk, when])
  const whenLabel = when === 'asap' ? `ASAP · ${readyIn(mode)} min` : slotText(when, mode) || 'Choose a time'
  const modeLabel = ordering.modes.find((m) => m.id === mode)!.label
  useEffect(() => {
    const id = window.setInterval(() => setStatus(openStatus()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(cart)) } catch { /* private mode: cart lives in memory */ }
  }, [cart])
  // a returning customer who paid: clear the stored cart and tidy the URL
  useEffect(() => {
    if (paid) history.replaceState(null, '', location.pathname)
  }, [paid])

  const who = group.on && group.current ? group.current : undefined
  const add = useCallback((item: MenuItem, raw: Selection, qty = 1) => {
    const sel = clean(raw)
    const key = lineKey(item.id, sel, who)
    setCart((c) => {
      const i = c.findIndex((l) => l.key === key)
      if (i < 0) return [...c, { key, id: item.id, qty, sel, ...(who ? { who } : {}) }]
      const next = [...c]
      next[i] = { ...next[i], qty: Math.min(30, next[i].qty + qty) }
      return next
    })
    setBump((b) => b + 1)
    setError('')
  }, [who])
  /** − on a card: takes one off the most recently added version of that dish */
  const removeOne = (id: string) => setCart((c) => {
    const i = c.map((l) => l.id).lastIndexOf(id)
    if (i < 0) return c
    const next = [...c]
    if (next[i].qty > 1) next[i] = { ...next[i], qty: next[i].qty - 1 }
    else next.splice(i, 1)
    return next
  })
  /** Edit one version of a dish: it keeps its place in the order (merges if it now matches another version). */
  const replaceLine = (oldKey: string, item: MenuItem, raw: Selection, qty: number) => {
    const sel = clean(raw)
    setCart((c) => {
      const at = c.findIndex((l) => l.key === oldKey)
      const lw = c[at]?.who
      const key = lineKey(item.id, sel, lw)
      const rest = c.filter((l) => l.key !== oldKey)
      const same = rest.findIndex((l) => l.key === key)
      if (same >= 0) { rest[same] = { ...rest[same], qty: Math.min(30, rest[same].qty + qty) }; return rest }
      rest.splice(at < 0 ? rest.length : at, 0, { key, id: item.id, qty, sel, ...(lw ? { who: lw } : {}) })
      return rest
    })
  }
  const setQty = (key: string, qty: number) =>
    setCart((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty: Math.min(30, qty) } : l))))

  const priced = useMemo(() => cart.map((l) => {
    const item = findItem(l.id)!
    const p = priceLine(item, l.sel)
    return { ...l, item, unit: p.unit, summary: p.summary, total: p.unit * l.qty }
  }), [cart])
  const count = cart.reduce((n, l) => n + l.qty, 0)
  const cartSheet = useFullSheet(open, [cart.length])
  // how many of each dish are already in the order (all option variants together)
  const qtyOf = useMemo(() => cart.reduce<Record<string, number>>((m, l) => ({ ...m, [l.id]: (m[l.id] ?? 0) + l.qty }), {}), [cart])
  const subtotal = priced.reduce((s, l) => s + l.total, 0)
  const fee = mode === 'delivery' && count > 0 ? ordering.deliveryFee : 0
  const total = subtotal + fee
  // the order split by person when it is a group order
  const people = useMemo(() => {
    if (!priced.some((l) => l.who)) return [{ who: '', lines: priced }]
    const names = [...group.people, ...priced.map((l) => l.who ?? '').filter((n) => n && !group.people.includes(n))]
    const out = names.map((n) => ({ who: n, lines: priced.filter((l) => l.who === n) }))
    out.push({ who: '', lines: priced.filter((l) => !l.who) })
    return out.filter((g) => g.lines.length)
  }, [priced, group.people])

  // category tabs follow the scroll
  const tabsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // the active tab is the last category whose title has passed under the sticky bars
    let raf = 0
    const update = () => {
      raf = 0
      let cur = menu[0].id
      for (const c of menu) {
        const el = document.getElementById(c.id)
        if (el && el.getBoundingClientRect().top <= 150) cur = c.id
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = menu[menu.length - 1].id
      setActive(cur)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    window.addEventListener('scroll', onScroll, { passive: true })
    update()
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [])
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [active])

  // deep links from the home page (e.g. /order#half-chicken-platter)
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1))
    if (!id) return
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ block: 'center' })
    el.classList.add('is-flash')
    window.setTimeout(() => el.classList.remove('is-flash'), 1800)
  }, [])

  // lock the page behind the cart / options sheet
  useEffect(() => {
    document.documentElement.style.overflow = open || picking || panel ? 'hidden' : ''
  }, [open, picking, panel])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setPicking(null); setPanel(null) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const checkout = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          lines: cart.map(({ id, qty, sel, who }) => ({ id, qty, sel, who })),
          note,
          fulfillment: { mode, when, table: mode === 'dinein' ? table : '' },
        }),
      })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.url) {
        location.href = data.url
        return
      }
      setError(data.error === 'payments-not-configured'
        ? 'Online payment is opening soon. For now, please call us to place this order.'
        : data.error === 'closed' || data.error === 'bad-time'
          ? 'That time isn’t available any more. Tap “Change” to pick another time.'
          : 'We couldn’t start the payment. Please try again, or call us to order.')
    } catch {
      setError('We couldn’t reach the payment page. Check your connection, or call us to order.')
    }
    setBusy(false)
  }

  return (
    <div className="op">
      <header className="op-bar">
        <a className="op-bar__logo" href="./" aria-label="Sindibad BBQ & Grill home">
          <img src={assets.logo} alt="" width={imageSize.logo[0]} height={imageSize.logo[1]} />
        </a>
        <nav className="op-bar__links" aria-label="Site">
          <a href="./">Home</a>
          <a href="./story">Our Story</a>
          <a className="nav-phone" href={contact.phoneHref}><svg className="phone-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>{contact.phone}</a>
        </nav>
        {/* only when there is something in the order (the full-width bar at the bottom does the same) */}
        {count > 0 && (
          <button type="button" className="op-cart-btn" onClick={() => setOpen(true)} aria-label={`Your order, ${count} items`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7z" /><path d="M9 7a3 3 0 0 1 6 0" /></svg>
            <span key={bump} className={`op-cart-btn__count ${bump ? 'is-bump' : ''}`}>{count}</span>
          </button>
        )}
        <button type="button" className="op-burger" aria-expanded={navOpen} aria-label={navOpen ? 'Close menu' : 'Open menu'} onClick={() => setNavOpen((v) => !v)}>
          <span /><span /><span />
        </button>
        {navOpen && (
          <nav className="op-drop" aria-label="Site">
            <a href="./">Home</a>
            <a href="./story">Our Story</a>
            <a className="nav-phone" href={contact.phoneHref}><svg className="phone-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>{contact.phone}</a>
          </nav>
        )}
      </header>

      {paid && (
        <div className="op-paid" role="status">
          <strong>Thank you, your order is in!</strong>
          <span>We’ve emailed your receipt. We’ll have it hot off the grill for pickup.</span>
        </div>
      )}

      {/* one calm row: how + when in a single button (opens the chooser), group and catering as quiet links */}
      <div className="op-tools">
        <button type="button" className={`op-when-btn ${status.open ? 'is-open' : 'is-closed'}`} onClick={() => setPanel('when')}
          aria-label={`${modeLabel}, ${whenLabel}. ${status.label}. Change`}>
          <span className="op-status__dot" aria-hidden="true" />
          <span><strong>{modeLabel}</strong> · {whenLabel}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
        </button>
        {!status.open && <span className="op-closed">{status.label} · {status.detail}</span>}
        <div className="op-links">
          <button type="button" className={group.on ? 'is-on' : ''} onClick={() => setPanel('group')} aria-label="Group order">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.5" cy="9.5" r="2.4" /><path d="M15.5 14.2a4.6 4.6 0 0 1 5 4.8" /></svg>
            <span>{group.on ? `Group · ${group.people.length}${group.closesAt ? ` · ${closesIn(group.closesAt)}` : ''}` : 'Group order'}</span>
          </button>
          <button type="button" onClick={() => setPanel('catering')} aria-label="Catering and events">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16h16M5.5 16a6.5 6.5 0 0 1 13 0M12 7.5V6M10.5 6h3M3 19h18" /></svg>
            <span>Catering</span>
          </button>
        </div>
      </div>

      <h1 className="visually-hidden">Order online at Sindibad BBQ &amp; Grill</h1>

      <nav className="op-tabs" ref={tabsRef} aria-label="Menu categories">
        {menu.map((c) => (
          <a key={c.id} href={`#${c.id}`} data-tab={c.id} className={c.id === active ? 'is-active' : ''}
            onClick={(e) => { e.preventDefault(); document.getElementById(c.id)?.scrollIntoView({ behavior: 'smooth' }) }}>
            {c.title}
          </a>
        ))}
      </nav>

      <main className="op-menu">
        {menu.map((c) => (
          <section key={c.id} id={c.id} className="op-cat" aria-labelledby={`${c.id}-t`}>
            <h2 id={`${c.id}-t`}>{c.title}</h2>
            <div className="op-grid">
              {c.items.map((item) => {
                  const n = qtyOf[item.id] ?? 0
                  // several different versions of this dish: manage them in its sheet, not with a blind −
                  const versions = cart.filter((l) => l.id === item.id).length
                  // dishes with choices (extras, sides…) open their sheet first; plain ones go straight in
                  const plus = () => (item.options?.length ? setPicking({ item, note: c.note }) : add(item, defaultSel(item)))
                  return (
                    // tapping the card opens its details; + / − change the quantity straight away
                    <article key={item.id} id={item.id} className={`op-item op-item--photo ${n ? 'is-in' : ''}`}
                      onClick={(e) => { if (!(e.target as Element).closest('button')) setPicking({ item, note: c.note }) }}>
                      <img className="op-item__img" src={imageOf(item)} alt="" width={440} height={382} loading="lazy" decoding="async" />
                      <div className="op-item__text">
                        <h3><button type="button" className="op-item__open" onClick={() => setPicking({ item, note: c.note })}>{item.name}</button></h3>
                        {item.description && <p>{item.description}</p>}
                        <span className="op-item__price">{money(item.price)}</span>
                      </div>
                      {versions > 1 ? (
                        <button type="button" className="op-manage" onClick={() => setPicking({ item, note: c.note })} aria-label={`${n} ${item.name} in your order, see or change them`}>
                          {n} in order <span aria-hidden="true">›</span>
                        </button>
                      ) : n > 0 ? (
                        <div className="op-step" role="group" aria-label={`${item.name} quantity`}>
                          <button type="button" onClick={() => removeOne(item.id)} aria-label={`One less ${item.name}`}>−</button>
                          <span aria-live="polite">{n}</span>
                          <button type="button" onClick={plus} aria-label={`One more ${item.name}`}>+</button>
                        </div>
                      ) : (
                        <button type="button" className="op-add" aria-label={`Add ${item.name}`} onClick={plus}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                        </button>
                      )}
                    </article>
                  )
              })}
            </div>
          </section>
        ))}
      </main>

      {count > 0 && !open && (
        <button type="button" className="op-float" onClick={() => setOpen(true)}>
          <span className="op-float__count">{count}</span>
          View your order
          <span className="op-float__total">{money(total)}</span>
        </button>
      )}

      

      <div className={`op-scrim ${open ? 'is-open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className={`op-cart ${open ? 'is-open' : ''} ${cartSheet.full ? 'is-full' : ''}`} aria-label="Your order" aria-hidden={!open} inert={!open}>
        <div className="op-cart__head">
          <h2>Your order</h2>
          <button type="button" className="op-x" onClick={() => setOpen(false)} aria-label="Close">×</button>
        </div>
        {priced.length === 0 ? (
          <p className="op-cart__empty">Nothing here yet. Tap + on any dish to add it.</p>
        ) : (
          <>
          <div className="op-body" ref={cartSheet.body} onScroll={cartSheet.onScroll}>
            {people.map((g) => (
            <div key={g.who || '-'} className="op-person">
            {people.length > 1 ? (
              <h3 className="op-person__head"><span>{g.who || 'Not assigned'}</span><span>{money(g.lines.reduce((s, l) => s + l.total, 0))}</span></h3>
            ) : null}
            <ul className="op-lines">
              {g.lines.map((l) => (
                <li key={l.key}>
                  <div className="op-line__text">
                    <strong>{l.item.name}</strong>
                    {l.summary && <span>{l.summary}</span>}
                    {l.item.options?.length ? (
                      <button type="button" className="op-line__edit" onClick={() => setPicking({ item: l.item, editKey: l.key })}>Edit</button>
                    ) : null}
                  </div>
                  <div className="op-qty">
                    <button type="button" onClick={() => setQty(l.key, l.qty - 1)} aria-label={`One less ${l.item.name}`}>−</button>
                    <span>{l.qty}</span>
                    <button type="button" onClick={() => setQty(l.key, l.qty + 1)} aria-label={`One more ${l.item.name}`}>+</button>
                  </div>
                  <span className="op-line__total">{money(l.total)}</span>
                </li>
              ))}
            </ul>
            </div>
            ))}
            {mode === 'dinein' && (
              <label className="op-note">
                <span>Table number (optional)</span>
                <input value={table} maxLength={10} inputMode="numeric" onChange={(e) => setTable(e.target.value)} placeholder="e.g. 7" />
              </label>
            )}
            {/* the note stays out of the way until someone wants it */}
            {noteOpen || note ? (
              <textarea className="op-note-box" value={note} maxLength={300} rows={2} autoFocus={noteOpen && !note}
                onChange={(e) => setNote(e.target.value)} placeholder="Note for the kitchen" aria-label="Note for the kitchen" />
            ) : (
              <button type="button" className="op-add-note" onClick={() => setNoteOpen(true)}>+ Add a note</button>
            )}
          </div>
          {/* always visible: total + pay, no scrolling needed */}
          <div className="op-foot-bar">
            <button type="button" className="op-fulfil" onClick={() => setPanel('when')} aria-label={`${modeLabel}, ${whenLabel}. Change`}>
              <span>{modeLabel} · {whenLabel}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            {fee > 0 && (
              <div className="op-sum op-sum--small"><span>Delivery</span><span>{money(fee)}</span></div>
            )}
            {error && <p className="op-error" role="alert">{error} <a className="nav-phone" href={contact.phoneHref}><svg className="phone-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>{contact.phone}</a></p>}
            <button type="button" className="order-button op-pay" onClick={checkout} disabled={busy}>
              {busy ? 'Opening payment…' : `Pay ${money(total)}`}
            </button>
          </div>
          </>
        )}
      </aside>

      {/* after the cart, so editing from the cart opens on top of it */}
      {picking && (
        <ItemSheet key={`${picking.item.id}|${picking.editKey ?? ''}`} item={picking.item} note={picking.note} editKey={picking.editKey}
          lines={cart.filter((l) => l.id === picking.item.id)}
          onClose={() => setPicking(null)}
          onSetQty={setQty}
          onAdd={(sel, qty) => { add(picking.item, sel, qty); setPicking(null) }}
          onUpdate={(oldKey, sel, qty) => { replaceLine(oldKey, picking.item, sel, qty); setPicking(null) }} />
      )}

      {panel === 'when' && (
        <WhenSheet mode={mode} setMode={setMode} when={when} asapOk={asapOk} slots={slots} onClose={() => setPanel(null)}
          onPick={(v) => { setWhen(v); setPanel(null) }} />
      )}
      {panel === 'group' && (
        <GroupSheet group={group} onClose={() => setPanel(null)}
          onChange={(g) => {
            setGroup(g)
            // ending a group order keeps the dishes, just without names
            if (!g.on) setCart((c) => {
              const out: CartLine[] = []
              for (const l of c) {
                const key = lineKey(l.id, l.sel)
                const same = out.find((x) => x.key === key)
                if (same) same.qty = Math.min(30, same.qty + l.qty)
                else out.push({ key, id: l.id, qty: l.qty, sel: l.sel })
              }
              return out
            })
            // starting one: what's already in the order is the organiser's
            else if (!group.on) setCart((c) => c.map((l) => ({ ...l, who: g.current, key: lineKey(l.id, l.sel, g.current) })))
          }}
          spent={(n) => priced.filter((l) => l.who === n).reduce((s, l) => s + l.total, 0)}
          count={(n) => cart.filter((l) => l.who === n).reduce((s, l) => s + l.qty, 0)} />
      )}
      {panel === 'catering' && <CateringSheet onClose={() => setPanel(null)} />}
    </div>
  )
}

/** The choices for one dish (radio groups + extras with quantities). */
function OptionsForm({ item, sel, setSel, name }: { item: MenuItem; sel: Selection; setSel: (f: (s: Selection) => Selection) => void; name: string }) {
  const extraQty = (optId: string, cid: string) => ((sel[optId] as Record<string, number> | undefined)?.[cid] ?? 0)
  const setExtra = (optId: string, cid: string, n: number) => setSel((s) => {
    const cur = { ...((s[optId] as Record<string, number>) ?? {}) }
    if (n <= 0) delete cur[cid]
    else cur[cid] = Math.min(10, n)
    return { ...s, [optId]: cur }
  })
  return (
    <>
      {item.options?.map((o) => (
        <fieldset key={o.id} className="op-opt">
          <legend>{o.label}</legend>
          {o.choices.map((c) => o.kind === 'one' ? (
            <label key={c.id} className="op-choice">
              <input type="radio" name={`${name}-${o.id}`} checked={sel[o.id] === c.id} onChange={() => setSel((s) => ({ ...s, [o.id]: c.id }))} />
              <span>{c.label}</span>
              {c.price ? <em>+{money(c.price)}</em> : null}
            </label>
          ) : (
            <div key={c.id} className="op-choice op-choice--extra">
              <span>{c.label}</span>
              <em>+{money(c.price ?? 0)}</em>
              <div className="op-qty">
                <button type="button" onClick={() => setExtra(o.id, c.id, extraQty(o.id, c.id) - 1)} aria-label={`Fewer ${c.label}`}>−</button>
                <span>{extraQty(o.id, c.id)}</span>
                <button type="button" onClick={() => setExtra(o.id, c.id, extraQty(o.id, c.id) + 1)} aria-label={`More ${c.label}`}>+</button>
              </div>
            </div>
          ))}
        </fieldset>
      ))}
    </>
  )
}

function ItemSheet({ item, note, editKey, lines, onClose, onAdd, onUpdate, onSetQty }: {
  item: MenuItem; note?: string; editKey?: string; lines: CartLine[]
  onClose: () => void; onAdd: (sel: Selection, qty: number) => void
  onUpdate: (oldKey: string, sel: Selection, qty: number) => void; onSetQty: (key: string, qty: number) => void
}) {
  const hasOptions = !!item.options?.length
  // the version being edited opens up in place, with its own choices already picked
  const [editing, setEditing] = useState<string | null>(lines.some((l) => l.key === editKey) ? editKey! : null)
  const [editSel, setEditSel] = useState<Selection>(() => {
    const l = lines.find((x) => x.key === editKey)
    return l ? { ...defaultSel(item), ...l.sel } : {}
  })
  // a new version, added from the bottom
  const [sel, setSel] = useState<Selection>(() => defaultSel(item))
  const [qty, setQty] = useState(1)
  const rowRef = useRef<HTMLLIElement>(null)
  const sheet = useFullSheet(true, [item.id])
  const startEdit = (l: CartLine) => { setEditing(l.key); setEditSel({ ...defaultSel(item), ...l.sel }) }
  useEffect(() => { if (editing) rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [editing])
  // the edited version was removed (− to 0): close the editor
  useEffect(() => { if (editing && !lines.some((l) => l.key === editing)) setEditing(null) })
  const p = priceLine(item, sel)

  return (
    <>
      <div className="op-scrim op-scrim--top is-open" onClick={onClose} aria-hidden="true" />
      <div className={`op-sheet ${sheet.full ? 'is-full' : ''}`} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div className="op-cart__head">
          <h2 id="sheet-title">{item.name}</h2>
          <button type="button" className="op-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="op-body" ref={sheet.body} onScroll={sheet.onScroll}>
          <img className="op-sheet__img" src={imageOf(item)} alt="" width={440} height={382} />
          <p className="op-sheet__price">{money(item.price)}</p>
          {item.description && <p className="op-sheet__desc">{item.description}</p>}
          {note && <p className="op-sheet__desc">{note}</p>}

          {lines.length > 0 && (
            <section className="op-versions" aria-label="Already in your order">
              <h3>In your order</h3>
              <ul>
                {lines.map((l) => {
                  const open = l.key === editing
                  const label = variantLabel(item, open ? editSel : l.sel)
                  return (
                    <li key={l.key} ref={open ? rowRef : undefined} className={open ? 'is-editing' : ''}>
                      <div className="op-versions__row">
                        <div className="op-versions__text">
                          <strong>{l.who ? `${l.who} · ` : ''}{variantLabel(item, l.sel)}</strong>
                          <span>{money(priceLine(item, l.sel).unit)} each</span>
                        </div>
                        <div className="op-qty">
                          <button type="button" onClick={() => onSetQty(l.key, l.qty - 1)} aria-label={`One less (${label})`}>−</button>
                          <span>{l.qty}</span>
                          <button type="button" onClick={() => onSetQty(l.key, l.qty + 1)} aria-label={`One more (${label})`}>+</button>
                        </div>
                        {hasOptions && !open && <button type="button" className="op-line__edit" onClick={() => startEdit(l)}>Edit</button>}
                      </div>
                      {open && (
                        <div className="op-versions__edit">
                          <OptionsForm item={item} sel={editSel} setSel={setEditSel} name={`edit-${l.key}`} />
                          <div className="op-versions__actions">
                            <button type="button" className="op-btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
                            <button type="button" className="order-button op-versions__save" onClick={() => onUpdate(l.key, editSel, l.qty)}>
                              Update · {money(priceLine(item, editSel).unit * l.qty)}
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {!editing && hasOptions && (
            <div className="op-new">
              {lines.length > 0 && <p className="op-new__title">Add another one</p>}
              <OptionsForm item={item} sel={sel} setSel={setSel} name="new" />
            </div>
          )}
        </div>
        {/* hidden while editing: then the only quantity and button are inside the open card */}
        {!editing && (
          <div className="op-sheet__foot">
            <div className="op-qty op-qty--big">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="One less">−</button>
              <span>{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(30, q + 1))} aria-label="One more">+</button>
            </div>
            <button type="button" className="order-button op-sheet__add" onClick={() => onAdd(sel, qty)}>
              {lines.length ? 'Add another' : 'Add'} · {money(p.unit * qty)}
            </button>
          </div>
        )}
      </div>
    </>
  )
}

/** A plain bottom sheet (full screen when its content needs it). */
function Panel({ title, onClose, children, foot }: { title: string; onClose: () => void; children: React.ReactNode; foot?: React.ReactNode }) {
  const sheet = useFullSheet(true, [title])
  return (
    <>
      <div className="op-scrim op-scrim--top is-open" onClick={onClose} aria-hidden="true" />
      <div className={`op-sheet ${sheet.full ? 'is-full' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="op-cart__head">
          <h2>{title}</h2>
          <button type="button" className="op-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="op-body" ref={sheet.body} onScroll={sheet.onScroll}>{children}</div>
        {foot && <div className="op-sheet__foot">{foot}</div>}
      </div>
    </>
  )
}

/** Pickup / delivery / dine-in and the ready time: ASAP by default, or a scheduled slot. */
function WhenSheet({ mode, setMode, when, asapOk, slots, onClose, onPick }: {
  mode: OrderMode; setMode: (m: OrderMode) => void; when: string; asapOk: boolean
  slots: ReturnType<typeof orderSlots>; onClose: () => void; onPick: (v: string) => void
}) {
  const startDay = slots.find((d) => d.slots.some((x) => x.value === when))?.id ?? slots[0]?.id
  const [day, setDay] = useState(startDay)
  const d = slots.find((x) => x.id === day) ?? slots[0]
  const [schedule, setSchedule] = useState(when !== 'asap' || !asapOk)
  const [slot, setSlot] = useState(when !== 'asap' ? when : d?.slots[0]?.value ?? '')
  const word = mode === 'delivery' ? 'Delivered' : mode === 'dinein' ? 'Ready at your table' : 'Ready for pickup'
  return (
    <Panel title="When do you want it?" onClose={onClose}
      foot={<button type="button" className="order-button op-sheet__add" disabled={schedule && !slot} onClick={() => onPick(schedule ? slot : 'asap')}>Done</button>}>
      <div className="op-seg op-seg--wide" role="radiogroup" aria-label="How do you want it?">
        {ordering.modes.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? 'is-on' : ''} onClick={() => setMode(m.id)}>{m.label}</button>
        ))}
      </div>
      {mode === 'delivery' && <p className="op-sheet__desc">{ordering.deliveryFee > 0 ? `Delivery fee ${money(ordering.deliveryFee)}. ` : ''}You’ll enter your address at payment.</p>}
      {mode === 'dinein' && <p className="op-sheet__desc">Order and pay now; we’ll bring it to your table when it’s ready.</p>}
      <div className="op-when">
        <label className={`op-choice ${!asapOk ? 'is-disabled' : ''}`}>
          <input type="radio" name="when" checked={!schedule} disabled={!asapOk} onChange={() => setSchedule(false)} />
          <span>As soon as possible<small>{asapOk ? `${word} in about ${readyIn(mode)} min` : 'We’re closed right now. Pick a time below'}</small></span>
        </label>
        <label className="op-choice">
          <input type="radio" name="when" checked={schedule} disabled={!slots.length} onChange={() => setSchedule(true)} />
          <span>Schedule for later<small>{slots.length ? 'Pick a day and time' : 'No times available'}</small></span>
        </label>
      </div>
      {schedule && d && (
        <div className="op-slots">
          {slots.length > 1 && (
            <div className="op-seg op-seg--wide" role="radiogroup" aria-label="Day">
              {slots.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={x.id === d.id} className={x.id === d.id ? 'is-on' : ''}
                  onClick={() => { setDay(x.id); setSlot(x.slots[0].value) }}>{x.label}</button>
              ))}
            </div>
          )}
          {/* one dropdown: the phone's own time wheel on iPhone / Android */}
          <label className="op-time">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
            <select value={d.slots.some((x) => x.value === slot) ? slot : d.slots[0].value} onChange={(e) => setSlot(e.target.value)} aria-label="Time">
              {d.slots.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
            </select>
            <svg className="op-time__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
          </label>
          <p className="op-time__hint">
            {d.label === 'Today' ? `Earliest ${d.slots[0].label}` : `From ${d.slots[0].label}`} · includes {mode === 'delivery' ? 'cooking and delivery' : 'cooking'} time
          </p>
        </div>
      )}
    </Panel>
  )
}

const LIMITS = [null, 20, 35, 50] as const
const DEADLINES = [null, 15, 30, 60, 120] as const
const minsLabel = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`)
function closesIn(at: number) {
  const m = Math.ceil((at - Date.now()) / 60000)
  return m <= 0 ? 'closed' : m < 60 ? `${m} min left` : `${Math.floor(m / 60)} h ${m % 60} min left`
}
/** Where the invite link and QR code send people (our AI ordering assistant). */
const inviteUrl = (g: Group) => {
  const base = ordering.groupInviteUrl || `${location.origin}${location.pathname}`
  const u = new URL(base, location.href)
  u.searchParams.set('group', g.id)
  u.searchParams.set('host', g.current)
  return u.toString()
}

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true })
  }, [text])
  return <div className="op-qr" role="img" aria-label="QR code for the group order link" dangerouslySetInnerHTML={{ __html: svg }} />
}

/** Start a group order (name, spend limit, deadline), then invite people with a link or QR code. */
function GroupSheet({ group, onClose, onChange, count, spent }: {
  group: Group; onClose: () => void; onChange: (g: Group) => void; count: (name: string) => number; spent: (name: string) => number
}) {
  const [name, setName] = useState(group.current)
  const [limit, setLimit] = useState<number | null>(null)
  const [custom, setCustom] = useState('')
  const [useCustom, setUseCustom] = useState(false)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)

  if (!group.on) {
    const lim = useCustom ? (Number(custom) > 0 ? Math.round(Number(custom) * 100) / 100 : null) : limit
    return (
      <Panel title="Start a group order" onClose={onClose}
        foot={(
          <button type="button" className="order-button op-sheet__add" disabled={!name.trim()}
            onClick={() => onChange({
              on: true, id: Math.random().toString(36).slice(2, 10), people: [name.trim()], current: name.trim(),
              limit: lim, closesAt: deadline ? Date.now() + deadline * 60000 : null,
            })}>
            Start group order
          </button>
        )}>
        <p className="op-sheet__desc">Invite friends, family or the office to add their own items. You pay for everyone at checkout.</p>
        <label className="op-field">
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Your name" autoComplete="given-name" />
        </label>
        <div className="op-field">
          <span>Spend limit per person</span>
          <div className="op-pills">
            {LIMITS.map((v) => (
              <button key={String(v)} type="button" className={!useCustom && limit === v ? 'is-on' : ''} onClick={() => { setUseCustom(false); setLimit(v) }}>
                {v === null ? 'No limit' : money(v)}
              </button>
            ))}
            <button type="button" className={useCustom ? 'is-on' : ''} onClick={() => setUseCustom(true)}>Custom</button>
          </div>
          {useCustom && (
            <input className="op-field__custom" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="$ amount per person" autoFocus />
          )}
        </div>
        <div className="op-field">
          <span>Close orders after</span>
          <div className="op-pills">
            {DEADLINES.map((v) => (
              <button key={String(v)} type="button" className={deadline === v ? 'is-on' : ''} onClick={() => setDeadline(v)}>
                {v === null ? 'No deadline' : minsLabel(v)}
              </button>
            ))}
          </div>
        </div>
      </Panel>
    )
  }

  const link = inviteUrl(group)
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Sindibad group order', text: `${group.current} is ordering from Sindibad. Add what you’d like:`, url: link })
      else { await navigator.clipboard.writeText(link); setCopied(true) }
    } catch { /* closed the share sheet */ }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000) } catch { /* no clipboard */ }
  }
  return (
    <Panel title="Invite your group" onClose={onClose}
      foot={(
        <>
          <button type="button" className="op-btn-ghost" onClick={() => { onChange(NO_GROUP); onClose() }}>End group</button>
          <button type="button" className="order-button op-sheet__add" onClick={onClose}>Add my items</button>
        </>
      )}>
      <p className="op-sheet__desc">Send this link to everyone who’s ordering. They add their own items, and you pay for it all at checkout.</p>
      <Qr text={link} />
      <div className="op-share">
        <button type="button" className="op-btn-ghost" onClick={copy}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" /><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></svg>
          {copied ? 'Copied!' : 'Copy link'}
        </button>
        <button type="button" className="op-btn-ghost" onClick={share}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" /></svg>
          Share link
        </button>
      </div>
      {(group.limit || group.closesAt) && (
        <p className="op-group-rules">
          {group.limit ? `Up to ${money(group.limit)} per person` : 'No spend limit'}
          {group.closesAt ? ` · ${closesIn(group.closesAt) === 'closed' ? 'orders closed' : `closes in ${closesIn(group.closesAt).replace(' left', '')}`}` : ''}
        </p>
      )}
      <div className="op-field">
        <span>Who’s in</span>
        <ul className="op-people">
          {group.people.map((n) => (
            <li key={n}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.5" cy="9.5" r="2.4" /><path d="M15.5 14.2a4.6 4.6 0 0 1 5 4.8" /></svg>
              <div>
                <strong>{n}</strong>
                <small>{count(n) ? `${count(n)} item${count(n) > 1 ? 's' : ''} · ${money(spent(n))}` : 'Nothing yet'}
                  {group.limit && spent(n) > group.limit ? ' · over the limit' : ''}</small>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}

function CateringSheet({ onClose }: { onClose: () => void }) {
  return (
    <Panel title="Catering & Events" onClose={onClose}
      foot={(
        <>
          <a className="op-btn-ghost" href={catering.secondary.href}>Email</a>
          <a className="order-button op-sheet__add" href={catering.cta.href}>Call us</a>
        </>
      )}>
      <p className="op-sheet__desc">Office lunches, weddings, family gatherings. We bring the grill to you. Tell us the date and how many guests.</p>
    </Panel>
  )
}
