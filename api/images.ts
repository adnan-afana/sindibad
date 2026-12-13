/**
 * /api/images — photos the owner swapped from his secret edit link (?edit=KEY), stored in Vercel Blob.
 *
 *   GET                      → { images: { "assets/menu/hummus.webp": "https://…blob…/hummus-….webp", … } }
 *   GET  ?check=1            → { ok } (is the x-edit-key header right?)
 *   POST  (raw image body)   → replaces one photo. Headers: x-edit-key, x-image-key (the original path)
 *   DELETE ?key=<path>       → back to the original photo. Header: x-edit-key
 *
 * Needs BLOB_READ_WRITE_TOKEN (added when the Blob store was connected) and EDIT_KEY (the secret in the link).
 * The map is saved as a new small JSON file each time (config/images-<time>.json) and the newest one wins,
 * so nobody ever gets a stale cached copy of it.
 */
import { del, list, put } from '@vercel/blob'

const CONFIG = 'config/images-'
type Map = Record<string, string>

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } })

function keyOk(request: Request) {
  const want = process.env.EDIT_KEY ?? ''
  const got = request.headers.get('x-edit-key') ?? ''
  if (!want || got.length !== want.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i)
  return diff === 0
}

async function configs() {
  const { blobs } = await list({ prefix: CONFIG, limit: 100 })
  return blobs.sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt))
}
async function readMap(): Promise<Map> {
  const [latest] = await configs()
  if (!latest) return {}
  const r = await fetch(latest.url, { cache: 'no-store' })
  if (!r.ok) return {}
  const d = await r.json().catch(() => ({}))
  return (d && typeof d.images === 'object' ? d.images : {}) as Map
}
async function writeMap(images: Map) {
  await put(`${CONFIG}${Date.now()}.json`, JSON.stringify({ images }), {
    access: 'public', contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 31536000,
  })
  // keep the last few versions only
  const old = (await configs()).slice(3).map((b) => b.url)
  if (old.length) await del(old).catch(() => {})
}
const validKey = (k: string | null): k is string => !!k && k.length <= 200 && /^[\w\-./]+$/.test(k) && !k.includes('..')

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (url.searchParams.get('check')) return json({ ok: keyOk(request) })
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ images: {} })
  try {
    // shared by everyone for a minute at the edge, so the store is only read about once a minute
    return json({ images: await readMap() }, 200, 'public, max-age=0, s-maxage=60, stale-while-revalidate=600')
  } catch (e) {
    console.error('images read failed', e)
    return json({ images: {} }, 200, 'public, max-age=0, s-maxage=10')
  }
}

export async function POST(request: Request) {
  if (!keyOk(request)) return json({ error: 'not-allowed' }, 403)
  const key = request.headers.get('x-image-key')
  if (!validKey(key)) return json({ error: 'bad-key' }, 400)
  const type = (request.headers.get('content-type') ?? '').split(';')[0]
  const ext = ({ 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' } as Record<string, string>)[type]
  if (!ext) return json({ error: 'bad-type' }, 400)
  const body = await request.arrayBuffer()
  if (!body.byteLength || body.byteLength > 4_200_000) return json({ error: 'too-big' }, 413)

  try {
    const name = key.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]/g, '-').slice(0, 60)
    const blob = await put(`images/${name}-${Date.now()}.${ext}`, body, {
      access: 'public', contentType: type, addRandomSuffix: false, cacheControlMaxAge: 31536000,
    })
    const images = await readMap()
    const previous = images[key]
    images[key] = blob.url
    await writeMap(images)
    if (previous && !Object.values(images).includes(previous)) await del(previous).catch(() => {})
    return json({ images })
  } catch (e) {
    console.error('image upload failed', e)
    return json({ error: 'upload-failed' }, 502)
  }
}

export async function DELETE(request: Request) {
  if (!keyOk(request)) return json({ error: 'not-allowed' }, 403)
  const key = new URL(request.url).searchParams.get('key')
  if (!validKey(key)) return json({ error: 'bad-key' }, 400)
  try {
    const images = await readMap()
    const previous = images[key]
    delete images[key]
    await writeMap(images)
    if (previous) await del(previous).catch(() => {})
    return json({ images })
  } catch (e) {
    console.error('image restore failed', e)
    return json({ error: 'restore-failed' }, 502)
  }
}
