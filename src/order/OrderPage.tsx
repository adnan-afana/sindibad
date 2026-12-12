import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { assets, imageSize } from '../data/scene'
import { contact } from '../data/sections'
import { findItem, imageOf, menu, money, priceLine, type MenuItem, type Selection } from '../data/menu'
import { openStatus } from '../lib/opening-hours'

interface CartLine { key: string; id: string; qty: number; sel: Selection }

const STORE = 'sindibad-cart-v1'
const loadCart = (): CartLine[] => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(v) ? v.filter((l) => findItem(l.id) && l.qty > 0) : []
  } catch {
    return []
  }
}
const lineKey = (id: string, sel: Selection) => `${id}|${JSON.stringify(sel)}`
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
  const [active, setActive] = useState(menu[0].id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [bump, setBump] = useState(0)
  const [navOpen, setNavOpen] = useState(false)
  const [status, setStatus] = useState(openStatus)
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

  const add = useCallback((item: MenuItem, raw: Selection, qty = 1) => {
    const sel = clean(raw)
    const key = lineKey(item.id, sel)
    setCart((c) => {
      const i = c.findIndex((l) => l.key === key)
      if (i < 0) return [...c, { key, id: item.id, qty, sel }]
      const next = [...c]
      next[i] = { ...next[i], qty: Math.min(30, next[i].qty + qty) }
      return next
    })
    setBump((b) => b + 1)
    setError('')
  }, [])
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
    const key = lineKey(item.id, sel)
    setCart((c) => {
      const at = c.findIndex((l) => l.key === oldKey)
      const rest = c.filter((l) => l.key !== oldKey)
      const same = rest.findIndex((l) => l.key === key)
      if (same >= 0) { rest[same] = { ...rest[same], qty: Math.min(30, rest[same].qty + qty) }; return rest }
      rest.splice(at < 0 ? rest.length : at, 0, { key, id: item.id, qty, sel })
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
    document.documentElement.style.overflow = open || picking ? 'hidden' : ''
  }, [open, picking])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setPicking(null) } }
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
        body: JSON.stringify({ lines: cart.map(({ id, qty, sel }) => ({ id, qty, sel })), note }),
      })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.url) {
        location.href = data.url
        return
      }
      setError(data.error === 'payments-not-configured'
        ? 'Online payment is opening soon. For now, please call us to place this order.'
        : 'We couldn’t start the payment. Please try again, or call us to order.')
    } catch {
      setError('We couldn’t reach the payment page. Check your connection, or call us to order.')
    }
    setBusy(false)
  }

  return (
    <div className="op">
      <header className="op-bar">
        <a className="op-bar__logo" href="./" aria-label="Sindibad BBQ & Grill — home">
          <img src={assets.logo} alt="" width={imageSize.logo[0]} height={imageSize.logo[1]} />
        </a>
        <nav className="op-bar__links" aria-label="Site">
          <a href="./">Home</a>
          <a href="./#contact">Our Story</a>
          <a href={contact.phoneHref}>{contact.phone}</a>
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
            <a href="./#contact">Our Story</a>
            <a href={contact.phoneHref}>{contact.phone}</a>
          </nav>
        )}
      </header>

      {paid && (
        <div className="op-paid" role="status">
          <strong>Thank you — your order is in!</strong>
          <span>We’ve emailed your receipt. We’ll have it hot off the grill for pickup.</span>
        </div>
      )}

      {/* one quiet line: pickup + live open/closed, so the menu starts at the top of the screen */}
      <p className={`op-status ${status.open ? 'is-open' : 'is-closed'}`} role="status">
        <span className="op-status__dot" aria-hidden="true" />
        <span>Pickup · {status.label}{status.detail ? ` ${status.detail}` : ''}</span>
      </p>
      <h1 className="visually-hidden">Order online — Sindibad BBQ &amp; Grill</h1>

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
            {c.note && <p className="op-cat__note">{c.note}</p>}
            <div className="op-grid">
              {c.items.map((item) => {
                  const n = qtyOf[item.id] ?? 0
                  // several different versions of this dish: manage them in its sheet, not with a blind −
                  const versions = cart.filter((l) => l.id === item.id).length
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
                          <button type="button" onClick={() => add(item, defaultSel(item))} aria-label={`One more ${item.name}`}>+</button>
                        </div>
                      ) : (
                        <button type="button" className="op-add" aria-label={`Add ${item.name}`} onClick={() => add(item, defaultSel(item))}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                        </button>
                      )}
                    </article>
                  )
              })}
            </div>
          </section>
        ))}
        <p className="op-foot">Prices in CAD, before tax. Questions about your order? Call <a href={contact.phoneHref}>{contact.phone}</a>.</p>
      </main>

      {count > 0 && !open && (
        <button type="button" className="op-float" onClick={() => setOpen(true)}>
          <span className="op-float__count">{count}</span>
          View your order
          <span className="op-float__total">{money(subtotal)}</span>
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
            <ul className="op-lines">
              {priced.map((l) => (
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
            <label className="op-note">
              <span>Note for the kitchen (optional)</span>
              <textarea value={note} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="Extra garlic sauce, pickup time…" />
            </label>
          </div>
          {/* always visible: total + pay, no scrolling needed */}
          <div className="op-foot-bar">
            <div className="op-sum">
              <span>Subtotal <small>· tax added at payment</small></span><strong>{money(subtotal)}</strong>
            </div>
            {error && <p className="op-error" role="alert">{error} <a href={contact.phoneHref}>{contact.phone}</a></p>}
            <button type="button" className="order-button op-pay" onClick={checkout} disabled={busy}>
              {busy ? 'Opening secure payment…' : `Pay ${money(subtotal)} securely`}
            </button>
            <p className="op-secure">Card, Apple Pay or Google Pay · secured by Stripe</p>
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
                          <strong>{variantLabel(item, l.sel)}</strong>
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
