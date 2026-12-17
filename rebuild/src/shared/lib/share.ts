/**
 * Native share with an attached image, degrading to a link-only share and then
 * to `unsupported` so the caller can fall back to its clipboard flow.
 * Dismissing either share sheet is reported as `cancelled` and never opens a
 * second sheet.
 *
 * On a phone, sharing a real photo file is far better than pasting a URL: the
 * guest's messaging app receives the picture itself.
 */

export type ShareOutcome = 'file' | 'link' | 'unsupported' | 'cancelled'

export interface SharePhotoOptions {
  url: string
  filename: string
  title?: string
  text?: string
  /** Page URL shared alongside the photo (link fallback). */
  pageUrl?: string
  signal?: AbortSignal
}

interface ShareCapableNavigator {
  share?: (data: ShareData) => Promise<void>
  canShare?: (data?: ShareData) => boolean
}

/** Web Share rejects with `AbortError` when the visitor dismisses the sheet. */
function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

/** True when this browser can share at all. */
export function canNativeShare(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof (navigator as ShareCapableNavigator).share === 'function'
  )
}

/**
 * Whether a share action should prefer the native sheet over the in-page modal.
 *
 * Only on touch devices: there the OS share sheet is the expected surface and
 * attaching the real image is the whole point. On desktop the existing share
 * modal stays the single UI, so clicking Share never opens two sheets at once.
 */
export function shouldPreferNativeShare(): boolean {
  if (!canNativeShare()) return false
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(pointer: coarse)').matches
}

/**
 * Share a photo. Prefers a real file attachment, then a link, and reports
 * `unsupported` when the browser has no Web Share API at all. A dismissed
 * share sheet (or an aborted image fetch) stops the fallback chain and returns
 * `cancelled`.
 */
export async function sharePhoto(options: SharePhotoOptions): Promise<ShareOutcome> {
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as ShareCapableNavigator
  if (typeof nav.share !== 'function') return 'unsupported'

  const base: ShareData = {}
  if (options.title !== undefined) base.title = options.title
  if (options.text !== undefined) base.text = options.text

  // 1. Try to attach the image itself.
  try {
    const response = await fetch(options.url, options.signal ? { signal: options.signal } : {})
    if (response.ok) {
      const blob = await response.blob()
      const file = new File([blob], options.filename, { type: blob.type || 'image/jpeg' })
      const withFile: ShareData = { ...base, files: [file] }
      if (nav.canShare === undefined || nav.canShare(withFile)) {
        await nav.share(withFile)
        return 'file'
      }
    }
  } catch (error) {
    // Dismissing the file-share sheet is a cancellation, not an attachment
    // failure: never reopen the sheet as a link-only share. An aborted fetch
    // (options.signal) is a cancellation too.
    if (isAbortError(error)) return 'cancelled'
    // Any other failure falls through to the link share below.
  }

  // 2. Link-only share.
  const withLink: ShareData = { ...base }
  if (options.pageUrl !== undefined) withLink.url = options.pageUrl
  try {
    await nav.share(withLink)
    return 'link'
  } catch (error) {
    // A user dismissing the share sheet is not a failure.
    return isAbortError(error) ? 'cancelled' : 'unsupported'
  }
}
