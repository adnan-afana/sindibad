import { useEffect, useRef, useState } from 'react'
import { applyAll, currentImages, forgetEditKey, originalOf } from '../lib/live-images'
import { findItem } from '../data/menu'

interface Spot { orig: string; src: string; el: HTMLImageElement; area: number }

/** Every visible photo under a point, smallest (most specific) first. */
function photosAt(x: number, y: number): Spot[] {
  const seen = new Set<string>()
  const out: Spot[] = []
  for (const el of document.querySelectorAll<HTMLImageElement>('img')) {
    if (el.closest('#live-editor')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 14 || r.height < 14 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue
    const orig = originalOf(el)
    if (!orig || seen.has(orig)) continue
    seen.add(orig)
    out.push({ orig, src: el.currentSrc || el.src, el, area: r.width * r.height })
  }
  return out.sort((a, b) => a.area - b.area).slice(0, 5)
}

const DISH: Record<string, string> = { kebab: 'Kebab', tawook: 'Shish tawook', chicken: 'Chicken' }
/** A plain name for a photo, e.g. "Kebab skewer 3 (meat)" or the menu item's name. */
function nameOf(path: string) {
  const file = path.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/-\d+$/, (m) => (/-(360|440|720)$/.test(m) ? '' : m))
  let m: RegExpMatchArray | null
  if (path.includes('/menu/')) return findItem(file)?.name ?? file
  if ((m = file.match(/^(kebab|tawook)-(\d)-metal/))) return `${DISH[m[1]]} skewer ${m[2]} (metal)`
  if ((m = file.match(/^kebab-(\d)-(food|piece)/))) return `Kebab skewer ${m[1]} (meat)`
  if ((m = file.match(/^tawook-(\d)-(?:piece-(\d)|food)/))) return `Shish tawook ${m[1]}${m[2] ? `, piece ${m[2]}` : ''}`
  if (file.startsWith('chicken-piece')) return 'Chicken on the grill'
  if ((m = file.match(/^(kebab|tawook|chicken)-(base|full)/))) return `${DISH[m[1]]} plate`
  if (file.startsWith('basket')) return file.includes('lid') ? 'Grill basket (lid)' : 'Grill basket (bottom)'
  const named: Record<string, string> = { 'grill-hero': 'Grill (background photo)', flames: 'Fire effect', smoke: 'Smoke effect', logo: 'Logo', 'logo-flame': 'Logo flame' }
  return named[file] ?? file.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Make big phone photos a sensible size before upload; small images go up exactly as they are. */
async function prepare(file: File): Promise<Blob> {
  const ok = ['image/webp', 'image/png', 'image/jpeg'].includes(file.type)
  const bmp = await createImageBitmap(file)
  const max = 1800
  if (ok && file.size < 1_500_000 && bmp.width <= max && bmp.height <= max) { bmp.close(); return file }
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s)
  c.height = Math.round(bmp.height * s)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const keepAlpha = file.type !== 'image/jpeg'
  const as = (type: string, q?: number) => new Promise<Blob | null>((res) => c.toBlob(res, type, q))
  let out = await as('image/webp', 0.86)
  if (!out || out.type !== 'image/webp') out = keepAlpha ? await as('image/png') : await as('image/jpeg', 0.86)
  if (!out) throw new Error('resize')
  return out
}

export default function LiveEditor({ editKey }: { editKey: string }) {
  const [spots, setSpots] = useState<Spot[] | null>(null)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [, force] = useState(0)
  const marked = useRef<HTMLElement[]>([])

  // tap a photo anywhere on the page → choose it here (links and buttons on photos don't fire in edit mode)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest('#live-editor')) return
      const found = photosAt(e.clientX, e.clientY)
      if (!found.length) return
      e.preventDefault()
      e.stopPropagation()
      setSpots(found)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  // outline the photos being offered
  useEffect(() => {
    marked.current.forEach((el) => el.removeAttribute('data-live-pick'))
    marked.current = (spots ?? []).map((s) => s.el)
    marked.current.forEach((el, i) => el.setAttribute('data-live-pick', i === 0 ? 'first' : 'more'))
  }, [spots])

  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(''), 3500) }

  const replace = async (spot: Spot, file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return flash('Please choose a photo.')
    setBusy(spot.orig)
    try {
      const body = await prepare(file)
      const r = await fetch('/api/images', {
        method: 'POST', body,
        headers: { 'content-type': body.type || file.type, 'x-edit-key': editKey, 'x-image-key': spot.orig },
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.images) throw new Error(d.error || 'upload')
      applyAll(d.images)
      setSpots(null)
      flash('Saved. Everyone sees the new photo now.')
    } catch {
      flash('That didn’t upload. Check the connection and try again.')
    }
    setBusy('')
  }
  const restore = async (spot: Spot) => {
    setBusy(spot.orig)
    try {
      const r = await fetch(`/api/images?key=${encodeURIComponent(spot.orig)}`, { method: 'DELETE', headers: { 'x-edit-key': editKey } })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.images) throw new Error()
      applyAll(d.images)
      setSpots(null)
      flash('Back to the original photo.')
    } catch {
      flash('That didn’t work. Try again.')
    }
    setBusy('')
  }
  const exit = () => {
    forgetEditKey()
    document.documentElement.removeAttribute('data-live-edit')
    marked.current.forEach((el) => el.removeAttribute('data-live-pick'))
    document.getElementById('live-editor')?.remove()
  }

  const changed = currentImages()
  return (
    <>
      <div className="le-bar" role="status">
        <span className="le-bar__dot" aria-hidden="true" />
        <span>Edit mode · tap any photo to change it</span>
        <button type="button" onClick={exit}>Exit</button>
      </div>

      {spots && (
        <>
          <div className="le-scrim" onClick={() => setSpots(null)} aria-hidden="true" />
          <div className="le-sheet" role="dialog" aria-modal="true" aria-label="Change a photo">
            <div className="le-sheet__head">
              <h2>{spots.length > 1 ? 'Which photo?' : 'Change this photo'}</h2>
              <button type="button" className="le-x" onClick={() => setSpots(null)} aria-label="Close">×</button>
            </div>
            <ul className="le-list">
              {spots.map((s) => (
                <li key={s.orig}>
                  <img src={s.src} alt="" />
                  <div className="le-list__text">
                    <strong>{nameOf(s.orig)}</strong>
                    <small>{changed[s.orig] ? 'Your photo' : 'Original photo'}</small>
                  </div>
                  <div className="le-list__actions">
                    <label className={`le-btn ${busy ? 'is-off' : ''}`}>
                      {busy === s.orig ? 'Uploading…' : 'Replace'}
                      <input type="file" accept="image/*" disabled={!!busy}
                        onChange={(e) => { replace(s, e.target.files?.[0]); e.target.value = ''; force((n) => n + 1) }} />
                    </label>
                    {changed[s.orig] && (
                      <button type="button" className="le-btn le-btn--quiet" disabled={!!busy} onClick={() => restore(s)}>Original</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className="le-tip">Tip: for the food on the grill, use a photo of the food alone on a transparent background (PNG), so the grill shows around it.</p>
          </div>
        </>
      )}

      {toast && <p className="le-toast" role="status">{toast}</p>}
    </>
  )
}
