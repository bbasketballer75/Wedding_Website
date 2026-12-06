/**
 * Browser download primitives shared by the gallery, the lightbox and the
 * guest-share album.
 *
 * Every helper degrades instead of throwing at the user: when a byte fetch is
 * blocked (CORS on the media CDN, offline, a revoked URL) the caller still gets
 * a direct link download so the guest is never left with a dead button.
 */

/**
 * Characters Windows/macOS reject, or that would let a name escape a folder.
 * The backslash is built from its code point so the source stays readable.
 */
const UNSAFE_FILENAME_CHARS = [
  '<',
  '>',
  ':',
  '"',
  '/',
  String.fromCharCode(92),
  '|',
  '?',
  '*',
]

function isUnsafeFileNameChar(character: string): boolean {
  return character.charCodeAt(0) < 0x20 || UNSAFE_FILENAME_CHARS.includes(character)
}

/**
 * Turn arbitrary caption text into a safe, readable file name stem.
 * Never returns an empty string and never returns a path separator.
 */
export function sanitizeFileName(value: string | null | undefined, fallback = 'photo'): string {
  const cleaned = (value ?? '')
    .normalize('NFKD')
    .split('')
    .map(character => (isUnsafeFileNameChar(character) ? '-' : character))
    .join('')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 60)
  return cleaned.length > 0 ? cleaned : fallback
}

/** Best-effort extension from a URL path, ignoring query strings and hashes. */
export function extensionFromUrl(url: string, fallback = 'jpg'): string {
  const withoutQuery = url.split(/[?#]/)[0] ?? ''
  const match = /\.([a-z0-9]{2,5})$/i.exec(withoutQuery)
  const extension = match?.[1]?.toLowerCase()
  if (!extension) return fallback
  if (extension === 'jpeg') return 'jpg'
  return extension
}

/** Save an in-memory blob through a temporary object URL. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Revoke on the next tick so Safari/Firefox finish reading the blob.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
}

/** Save bytes as a file, choosing the MIME type from the extension. */
export function triggerBytesDownload(bytes: Uint8Array, filename: string, type?: string): void {
  const mime = type ?? (filename.endsWith('.zip') ? 'application/zip' : 'application/octet-stream')
  triggerBlobDownload(new Blob([bytes as BlobPart], { type: mime }), filename)
}

/** Fetch a URL as bytes, rejecting on any non-2xx response. */
export async function fetchBinary(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(url, signal ? { signal } : {})
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

export interface SingleDownloadOptions {
  url: string
  filename: string
  signal?: AbortSignal
}

/**
 * Download one file. Returns `'bytes'` when the blob path worked and
 * `'link'` when the caller should fall back to a plain navigation.
 */
export async function downloadSingleFile(
  options: SingleDownloadOptions
): Promise<'bytes' | 'link'> {
  try {
    const bytes = await fetchBinary(options.url, options.signal)
    triggerBytesDownload(bytes, options.filename)
    return 'bytes'
  } catch {
    // Cross-origin or blocked: hand the URL to the browser directly.
    const anchor = document.createElement('a')
    anchor.href = options.url
    anchor.download = options.filename
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    return 'link'
  }
}

export interface ProgressReport {
  /** Completed item count. */
  completed: number
  /** Total item count. */
  total: number
}

/**
 * Run `worker` over `items` with a bounded concurrency, reporting progress
 * after every settled item. Individual failures are collected, never thrown:
 * a batch download that loses two photos must still deliver the other 18.
 */
export async function mapWithProgress<T, R>(
  items: readonly T[],
  worker: (item: T, index: number) => Promise<R>,
  options: {
    concurrency?: number
    onProgress?: (report: ProgressReport) => void
    signal?: AbortSignal
  } = {}
): Promise<{ results: Array<{ index: number; value: R }>; failures: Array<{ index: number; error: Error }> }> {
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, items.length || 1))
  const results: Array<{ index: number; value: R }> = []
  const failures: Array<{ index: number; error: Error }> = []
  let completed = 0
  let cursor = 0

  const runLane = async (): Promise<void> => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      const item = items[index]
      if (item === undefined) continue
      if (options.signal?.aborted) {
        failures.push({ index, error: new Error('Download cancelled') })
        completed += 1
        options.onProgress?.({ completed, total: items.length })
        continue
      }
      try {
        results.push({ index, value: await worker(item, index) })
      } catch (error) {
        failures.push({ index, error: error instanceof Error ? error : new Error(String(error)) })
      }
      completed += 1
      options.onProgress?.({ completed, total: items.length })
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runLane()))
  results.sort((a, b) => a.index - b.index)
  failures.sort((a, b) => a.index - b.index)
  return { results, failures }
}
