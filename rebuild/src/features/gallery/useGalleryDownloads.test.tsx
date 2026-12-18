import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGalleryDownloads } from './useGalleryDownloads'
import type { QueuedPhoto } from './data'

const encoder = new TextEncoder()

function makeQueue(count: number): QueuedPhoto[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `photo-${index + 1}`,
    url: `/images/engagement/PoradaProposal-${index + 1}.webp`,
    thumbnail: `/images/engagement/PoradaProposal-${index + 1}.webp`,
    caption: `Photo ${index + 1}`,
    downloadUrl: `/images/engagement/PoradaProposal-${index + 1}.webp`,
    collection: 'Proposal',
  }))
}

function stubDownloadEnvironment(): { fetchMock: ReturnType<typeof vi.fn> } {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock/1')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  HTMLAnchorElement.prototype.click = function click() {
    /* jsdom navigation is a no-op */
  }
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    arrayBuffer: () => Promise.resolve(encoder.encode('bytes').buffer),
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useGalleryDownloads', () => {
  it('plans a client zip for <=20 photos and really fetches every photo', async () => {
    const addToast = vi.fn()
    const { fetchMock } = stubDownloadEnvironment()
    const { result } = renderHook(() => useGalleryDownloads({ queue: makeQueue(20), addToast }))

    let plan = null
    await act(async () => {
      plan = await result.current.handleDownloadPack()
    })

    expect(plan).toEqual({ strategy: 'client-zip', count: 20 })
    expect(result.current.batchPlan?.strategy).toBe('client-zip')
    expect(result.current.isDownloadingPack).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(20)
    expect(result.current.progress).toBe(100)
    expect(result.current.progressStatus).toContain('Downloaded 20 photos')
    expect(addToast).toHaveBeenCalledWith('Downloaded 20 photos.', 'success')
  })

  it('warns when some photos in a batch could not be fetched', async () => {
    const addToast = vi.fn()
    stubDownloadEnvironment()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          arrayBuffer: () => Promise.resolve(encoder.encode('bytes').buffer),
        })
        .mockRejectedValueOnce(new Error('CORS'))
    )
    const { result } = renderHook(() => useGalleryDownloads({ queue: makeQueue(2), addToast }))

    await act(async () => {
      await result.current.handleDownloadPack()
    })

    expect(addToast).toHaveBeenCalledWith('Downloaded 1 photo; 1 could not be fetched.', 'warning')
  })

  it('plans the browser ZIP path for 21-50 photos and fetches every photo', async () => {
    const addToast = vi.fn()
    const { fetchMock } = stubDownloadEnvironment()
    const { result } = renderHook(() => useGalleryDownloads({ queue: makeQueue(21), addToast }))

    let plan = null
    await act(async () => {
      plan = await result.current.handleDownloadPack()
    })

    expect(plan).toEqual({ strategy: 'client-zip', count: 21 })
    expect(fetchMock).toHaveBeenCalledTimes(21)
    expect(result.current.progress).toBe(100)
    expect(addToast).toHaveBeenCalledWith('Downloaded 21 photos.', 'success')
  })

  it('rejects an empty queue with a warning toast', async () => {
    const addToast = vi.fn()
    const { result } = renderHook(() => useGalleryDownloads({ queue: [], addToast }))

    let plan = null
    await act(async () => {
      plan = await result.current.handleDownloadPack()
    })

    expect(plan).toEqual({ strategy: 'none', count: 0 })
    expect(addToast).toHaveBeenCalledWith('Select between 1 and 50 photos to download.', 'warning')
  })

  it('builds the frozen share URL and copies it to the clipboard', () => {
    const addToast = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const { result } = renderHook(() =>
      useGalleryDownloads({
        queue: makeQueue(2),
        origin: 'https://www.theporadas.com',
        addToast,
      })
    )

    let url: string | null = null
    act(() => {
      url = result.current.handleShareSelection()
    })

    expect(url).toBe('https://www.theporadas.com/gallery?share=photo-1,photo-2')
    expect(writeText).toHaveBeenCalledWith(
      'https://www.theporadas.com/gallery?share=photo-1,photo-2'
    )
    expect(addToast).toHaveBeenCalledWith('Share link copied to clipboard', 'success')
  })

  it('returns null and does not copy when nothing is selected', () => {
    const addToast = vi.fn()
    const { result } = renderHook(() =>
      useGalleryDownloads({ queue: [], origin: 'https://example.test', addToast })
    )
    expect(result.current.handleShareSelection()).toBeNull()
    expect(addToast).not.toHaveBeenCalled()
  })

  it('downloads a single photo with real bytes and clears the busy state', async () => {
    const addToast = vi.fn()
    const { fetchMock } = stubDownloadEnvironment()
    const { result } = renderHook(() => useGalleryDownloads({ queue: makeQueue(1), addToast }))
    expect(result.current.downloadingId).toBeNull()

    await act(async () => {
      await result.current.handleDownload('photo-1')
    })

    expect(fetchMock).toHaveBeenCalledWith('/images/engagement/PoradaProposal-1.webp', {})
    expect(result.current.downloadingId).toBeNull()
    expect(addToast).not.toHaveBeenCalled()
  })

  it('resolves a single download outside the queue', async () => {
    const addToast = vi.fn()
    const { fetchMock } = stubDownloadEnvironment()
    const outside = makeQueue(1)[0]!
    const { result } = renderHook(() =>
      useGalleryDownloads({
        queue: [],
        addToast,
        resolvePhoto: id => (id === outside.id ? outside : undefined),
      })
    )

    await act(async () => {
      await result.current.handleDownload(outside.id)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports an unknown photo instead of silently doing nothing', async () => {
    const addToast = vi.fn()
    stubDownloadEnvironment()
    const { result } = renderHook(() => useGalleryDownloads({ queue: [], addToast }))

    await act(async () => {
      await result.current.handleDownload('missing')
    })

    expect(addToast).toHaveBeenCalledWith('That photo is no longer available to download.', 'error')
  })
})
