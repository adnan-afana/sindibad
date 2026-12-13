/**
 * Photos the owner changed from his secret edit link. Every page calls initLiveImages():
 *  - fetches the swapped photos once (/api/images) and puts them in place of the originals, also for images
 *    React adds or re-renders later (a MutationObserver);
 *  - with ?edit=KEY in the link (remembered on that phone), loads the small editor: tap any photo → replace it.
 * Photos are matched by their original file path, e.g. "assets/menu/hummus.webp".
 */
type ImageMap = Record<string, string>

const CACHE = 'sindibad-live-images'
const KEY_STORE = 'sindibad-edit-key'
let current: ImageMap = {}

/** The original path of an <img> ("assets/…"), or null for images we don't manage. */
export function originalOf(img: HTMLImageElement): string | null {
  if (img.dataset.orig) return img.dataset.orig
  const raw = img.getAttribute('src')
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null
  try {
    const u = new URL(raw, location.href)
    if (u.origin !== location.origin) return null
    return decodeURIComponent(u.pathname.replace(/^\/+/, ''))
  } catch {
    return null
  }
}

function applyTo(img: HTMLImageElement) {
  const orig = originalOf(img)
  if (!orig) return
  const swap = current[orig]
  if (swap) {
    if (!img.dataset.orig) {
      img.dataset.orig = orig
      const set = img.getAttribute('srcset')
      if (set) img.dataset.origSrcset = set
    }
    if (img.getAttribute('src') !== swap) img.setAttribute('src', swap)
    if (img.hasAttribute('srcset')) img.removeAttribute('srcset')
  } else if (img.dataset.orig) {
    // restored to the original
    const set = img.dataset.origSrcset
    delete img.dataset.orig
    delete img.dataset.origSrcset
    img.setAttribute('src', orig)
    if (set) img.setAttribute('srcset', set)
  }
}

export function applyAll(map: ImageMap) {
  current = map
  try { sessionStorage.setItem(CACHE, JSON.stringify(map)) } catch { /* private mode */ }
  document.querySelectorAll('img').forEach(applyTo)
}
export const currentImages = () => current

function watch() {
  new MutationObserver((records) => {
    if (!Object.keys(current).length) return
    for (const r of records) {
      if (r.type === 'attributes' && r.target instanceof HTMLImageElement) {
        const img = r.target
        // React set a new original src: forget the old swap info and apply again
        if (r.attributeName === 'src' && img.dataset.orig && img.getAttribute('src') !== current[img.dataset.orig]) {
          const now = img.getAttribute('src') ?? ''
          if (!now.startsWith('http') || new URL(now, location.href).origin === location.origin) {
            delete img.dataset.orig
            delete img.dataset.origSrcset
          }
        }
        applyTo(img)
      }
      r.addedNodes.forEach((n) => {
        if (n instanceof HTMLImageElement) applyTo(n)
        else if (n instanceof Element) n.querySelectorAll('img').forEach(applyTo)
      })
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset'] })
}

export function getEditKey() {
  try { return localStorage.getItem(KEY_STORE) } catch { return null }
}
export function forgetEditKey() {
  try { localStorage.removeItem(KEY_STORE) } catch { /* ignore */ }
}

export function initLiveImages() {
  // the last known swaps first (instant on the next page), then the fresh list
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null')
    if (cached && typeof cached === 'object') current = cached
  } catch { /* ignore */ }
  watch()
  const ready = () => applyAll(current)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true })
  else ready()
  fetch('/api/images').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.images) applyAll(d.images) }).catch(() => {})

  // the owner's secret link: ?edit=KEY (kept on this phone until he taps "Exit")
  const params = new URLSearchParams(location.search)
  const fromLink = params.get('edit')
  if (fromLink) {
    try { localStorage.setItem(KEY_STORE, fromLink) } catch { /* ignore */ }
    params.delete('edit')
    const rest = params.toString()
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash)
  }
  const key = fromLink ?? getEditKey()
  if (!key) return
  fetch('/api/images?check=1', { headers: { 'x-edit-key': key }, cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => {
      if (!d?.ok) { forgetEditKey(); return }
      import('../edit/mountEditor').then((m) => m.mountEditor(key))
    })
    .catch(() => {})
}
