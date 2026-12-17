/**
 * `POST /.netlify/functions/download-pack` — server-side ZIP for 21-50 photos.
 *
 * Port of the frozen `netlify/functions/download-pack.ts` with the fixes the
 * frozen version needed in production:
 *
 * 1. Photo URLs in the archive database are **relative** (`media/Bach+ette/...`),
 *    so a bare `fetch(url)` fails in Node. They are normalised to absolute here.
 * 2. The ZIP is built with the app's dependency-free writer instead of JSZip, so
 *    the deploy does not need a server-side zip dependency.
 * 3. A 200 ZIP can be partial: `X-Photos-Delivered` and `X-Photos-Failed` report
 *    how many of the requested photos made it into the archive.
 *
 * Runtime env (Netlify site environment, not build-time):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_MEDIA_BASE_URL
 */
import { createClient } from '@supabase/supabase-js'
import { createZipArchive, type ZipEntry } from '../../src/shared/lib/zip'

const MAX_PHOTOS = 50
const FETCH_CONCURRENCY = 5

/**
 * Partial-success counts on a 200 ZIP. The body is binary, so the browser
 * (`downloadExecutor.ts`) reads them from headers; keep the names in sync.
 */
export const DELIVERED_COUNT_HEADER = 'X-Photos-Delivered'
export const FAILED_COUNT_HEADER = 'X-Photos-Failed'

interface NetlifyEvent {
  httpMethod: string
  body: string | null
}

/** The `photos` columns this function reads. */
interface PhotoRow {
  id: string
  url: string | null
  download_url: string | null
  caption: string | null
}

interface NetlifyResponse {
  statusCode: number
  headers?: Record<string, string>
  body: string
  isBase64Encoded?: boolean
}

type Handler = (event: NetlifyEvent) => Promise<NetlifyResponse>

function jsonResponse(statusCode: number, message: string): NetlifyResponse {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ error: message }),
  }
}

/**
 * Normalise a stored photo path to an absolute URL.
 * Absolute URLs pass through; `media/...` and `/media/...` go to the media CDN;
 * `/images/...` stays on the site origin.
 */
function toAbsoluteUrl(value: string, siteOrigin: string, mediaBase: string): string {
  if (/^https?:\/\//i.test(value)) return value
  const withSlash = value.startsWith('/') ? value : `/${value}`
  if (withSlash.startsWith('/media/') || withSlash.startsWith('/video/')) {
    return `${mediaBase.replace(/\/+$/, '')}${withSlash}`
  }
  return `${siteOrigin.replace(/\/+$/, '')}${withSlash}`
}

function safeName(caption: string | null, index: number, extension: string): string {
  const position = String(index + 1).padStart(2, '0')
  const slug = (caption ?? '')
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug ? `${position}-${slug}.${extension}` : `photo-${position}.${extension}`
}

function extensionOf(url: string): string {
  const match = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url)
  const extension = match?.[1]?.toLowerCase()
  if (!extension) return 'jpg'
  return extension === 'jpeg' ? 'jpg' : extension
}

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' }
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse(500, 'Server configuration error')
  }
  const siteOrigin = process.env.VITE_SITE_URL ?? 'https://www.theporadas.com'
  const mediaBase = process.env.VITE_MEDIA_BASE_URL ?? siteOrigin

  let photoIds: string[]
  try {
    const body = JSON.parse(event.body ?? '{}') as { photoIds?: unknown }
    photoIds = Array.isArray(body.photoIds)
      ? body.photoIds.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return jsonResponse(400, 'Invalid request body')
  }

  if (photoIds.length === 0) return jsonResponse(400, 'No photo IDs provided')
  if (photoIds.length > MAX_PHOTOS) {
    return jsonResponse(400, `Maximum ${MAX_PHOTOS} photos per download`)
  }

  const supabase = createClient(supabaseUrl, supabaseKey)
  const { data, error } = await supabase
    .from('photos')
    .select('id, url, download_url, caption')
    .in('id', photoIds)

  if (error || !data) {
    return jsonResponse(500, 'Failed to fetch photos')
  }

  // The anon client is untyped here; narrow to the columns actually selected.
  const photos = data as PhotoRow[]

  const entries: Array<{ index: number; entry: ZipEntry }> = []
  let cursor = 0

  const lane = async (): Promise<void> => {
    while (cursor < photos.length) {
      const index = cursor
      cursor += 1
      const photo = photos[index]
      if (!photo) continue
      const raw = photo.download_url || photo.url
      if (typeof raw !== 'string' || raw.length === 0) continue
      const url = toAbsoluteUrl(raw, siteOrigin, mediaBase)
      try {
        const response = await fetch(url)
        if (!response.ok) continue
        const data = new Uint8Array(await response.arrayBuffer())
        entries.push({
          index,
          entry: {
            name: safeName(photo.caption ?? null, index, extensionOf(url)),
            data,
          },
        })
      } catch {
        // Skip a photo that cannot be fetched; the rest still ship.
      }
    }
  }

  await Promise.all(Array.from({ length: FETCH_CONCURRENCY }, () => lane()))

  if (entries.length === 0) {
    return jsonResponse(502, 'None of the requested photos could be fetched')
  }

  entries.sort((a, b) => a.index - b.index)
  const archive = createZipArchive(entries.map(item => item.entry))
  // Every requested id without a ZIP entry failed: missing DB rows, rows with
  // no usable URL, non-2xx responses and thrown fetches all land here.
  const delivered = entries.length
  const failed = Math.max(0, photoIds.length - delivered)

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="theporadas-photos.zip"',
      'Content-Length': String(archive.length),
      'Cache-Control': 'no-store',
      [DELIVERED_COUNT_HEADER]: String(delivered),
      [FAILED_COUNT_HEADER]: String(failed),
    },
    body: Buffer.from(archive).toString('base64'),
    isBase64Encoded: true,
  }
}
