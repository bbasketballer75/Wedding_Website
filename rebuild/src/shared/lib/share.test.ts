import { afterEach, describe, expect, it, vi } from 'vitest'
import { canNativeShare, sharePhoto, shouldPreferNativeShare } from './share'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function stubNavigator(value: unknown) {
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value })
}

/** jsdom does not implement matchMedia, so it has to be installed explicitly. */
function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue({ matches }),
  })
}

describe('canNativeShare', () => {
  it('is false without the Web Share API', () => {
    stubNavigator(undefined)
    expect(canNativeShare()).toBe(false)
  })

  it('is true when navigator.share exists', () => {
    stubNavigator(vi.fn())
    expect(canNativeShare()).toBe(true)
  })
})

describe('shouldPreferNativeShare', () => {
  it('is false without the Web Share API', () => {
    stubNavigator(undefined)
    expect(shouldPreferNativeShare()).toBe(false)
  })

  it('is false on a desktop pointer', () => {
    stubNavigator(vi.fn())
    stubMatchMedia(false)
    expect(shouldPreferNativeShare()).toBe(false)
  })

  it('is true on a touch pointer with the API available', () => {
    stubNavigator(vi.fn())
    stubMatchMedia(true)
    expect(shouldPreferNativeShare()).toBe(true)
  })
})

describe('sharePhoto', () => {
  it('reports unsupported without the API', async () => {
    stubNavigator(undefined)
    await expect(sharePhoto({ url: '/a.webp', filename: 'a.webp' })).resolves.toBe('unsupported')
  })

  it('attaches the image as a file when the browser allows it', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stubNavigator(share)
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: () => true,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(new Blob(['img'], { type: 'image/webp' })),
      })
    )

    await expect(
      sharePhoto({ url: '/a.webp', filename: 'a.webp', title: 'Our wedding' })
    ).resolves.toBe('file')

    const payload = share.mock.calls[0]?.[0] as ShareData
    expect(payload.title).toBe('Our wedding')
    expect(payload.files).toHaveLength(1)
    expect(payload.files?.[0]?.name).toBe('a.webp')
  })

  it('falls back to a link share when files are not shareable', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stubNavigator(share)
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: () => false,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['img'])) })
    )

    await expect(
      sharePhoto({
        url: '/a.webp',
        filename: 'a.webp',
        pageUrl: 'https://www.theporadas.com/gallery',
      })
    ).resolves.toBe('link')
    expect((share.mock.calls[0]?.[0] as ShareData).url).toBe('https://www.theporadas.com/gallery')
  })

  it('falls back to a link share when the image cannot be fetched', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stubNavigator(share)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('CORS')))

    await expect(sharePhoto({ url: '/a.webp', filename: 'a.webp' })).resolves.toBe('link')
  })

  it('treats a dismissed share sheet as cancelled', async () => {
    stubNavigator(vi.fn().mockRejectedValue(new DOMException('dismissed', 'AbortError')))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('CORS')))

    await expect(sharePhoto({ url: '/a.webp', filename: 'a.webp' })).resolves.toBe('cancelled')
  })
})
