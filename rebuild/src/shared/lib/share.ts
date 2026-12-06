/**
 * Native share with an attached image, degrading to a link-only share and then
 * to `unsupported` so the caller can fall back to its clipboard flow.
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

/** True when this browser can share at all. */
export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof (navigator as ShareCapableNavigator).share === 'function'
}

/**
 * Share a photo. Prefers a real file attachment, then a link, and reports
 * `unsupported` when the browser has no Web Share API at all.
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
  } catch {
    // Fall through to the link share below.
  }

  // 2. Link-only share.
  const withLink: ShareData = { ...base }
  if (options.pageUrl !== undefined) withLink.url = options.pageUrl
  try {
    await nav.share(withLink)
    return 'link'
  } catch (error) {
    // A user dismissing the share sheet is not a failure.
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unsupported'
  }
}
