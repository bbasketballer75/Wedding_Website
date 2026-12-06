import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BATCH_ARCHIVE_NAME,
  archiveEntryName,
  downloadQueuedPhoto,
  executeBatchDownload,
} from './downloadExecutor'
import type { BatchDownloadPlan, QueuedPhoto } from './data'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function makePhoto(index: number, overrides: Partial<QueuedPhoto> = {}): QueuedPhoto {
  return {
    id: `photo-${index}`,
    url: `/images/engagement/PoradaProposal-${index}.webp`,
    thumbnail: `/images/engagement/PoradaProposal-${index}.webp`,
    caption: `Photo ${index}`,
    downloadUrl: `/images/engagement/PoradaProposal-${index}.webp`,
    collection: 'Proposal',
    ...overrides,
  }
}

function okResponse(body: string) {
  return { ok: true, status: 200, arrayBuffer: () => Promise.resolve(encoder.encode(body).buffer) }
}

function captureDownloads(): { bytes: () => Promise<Uint8Array[]>; names: string[] } {
  const blobs: Blob[] = []
  const names: string[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((value: Blob | MediaSource) => {
    blobs.push(value as Blob)
    return `blob:mock/${blobs.length}`
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    names.push(this.download)
  })
  return {
    names,
    bytes: async () =>
      Promise.all(blobs.map(async blob => new Uint8Array(await blob.arrayBuffer()))),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('archiveEntryName', () => {
  it('uses the frozen NN-caption.ext shape', () => {
    expect(archiveEntryName(makePhoto(1), 0)).toBe('01-Photo-1.webp')
  })

  it('falls back to photo-NN.ext without a caption', () => {
    expect(archiveEntryName(makePhoto(2, { caption: undefined }), 4)).toBe('photo-05.webp')
  })

  it('prefers the download URL extension', () => {
    const photo = makePhoto(3, { downloadUrl: '/media/full/PoradaProposal-3.jpg' })
    expect(archiveEntryName(photo, 0)).toBe('01-Photo-3.jpg')
  })
})

describe('executeBatchDownload', () => {
  const clientPlan: BatchDownloadPlan = { strategy: 'client-zip', count: 2, endpoint: null }

  it('zips the queued photos in the browser and saves a real archive', async () => {
    const captured = captureDownloads()
    const fetchMock = vi.fn().mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    const progress: number[] = []
    const result = await executeBatchDownload({
      plan: clientPlan,
      photos: [makePhoto(1), makePhoto(2)],
      onProgress: value => progress.push(value),
    })

    expect(result).toEqual({ delivered: 2, failed: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(captured.names).toEqual([BATCH_ARCHIVE_NAME])

    const archives = await captured.bytes()
    const archive = archives[0]
    expect(archive).toBeDefined()
    if (!archive) throw new Error('no archive was captured')
    // PK\u0003\u0004 local file header signature.
    expect(Array.from(archive.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04])
    expect(decoder.decode(archive)).toContain('01-Photo-1.webp')
    expect(decoder.decode(archive)).toContain('02-Photo-2.webp')
    expect(progress.at(-1)).toBe(100)
  })

  it('still delivers the photos that downloaded when some fail', async () => {
    captureDownloads()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse('bytes'))
      .mockRejectedValueOnce(new Error('CORS'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      executeBatchDownload({ plan: clientPlan, photos: [makePhoto(1), makePhoto(2)] })
    ).resolves.toEqual({ delivered: 1, failed: 1 })
  })

  it('rejects when not a single photo could be fetched', async () => {
    captureDownloads()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    await expect(
      executeBatchDownload({ plan: clientPlan, photos: [makePhoto(1)] })
    ).rejects.toThrow('None of the selected photos could be downloaded')
  })

  it('posts the ids to the server endpoint for the server-pack strategy', async () => {
    const captured = captureDownloads()
    const fetchMock = vi.fn().mockResolvedValue(okResponse('zip-bytes'))
    vi.stubGlobal('fetch', fetchMock)

    const result = await executeBatchDownload({
      plan: {
        strategy: 'server-pack',
        count: 2,
        endpoint: '/.netlify/functions/download-pack',
      },
      photos: [makePhoto(1), makePhoto(2)],
    })

    expect(result).toEqual({ delivered: 2, failed: 0 })
    const firstCall = (fetchMock.mock.calls as Array<[string, { body: string }]>)[0]
    expect(firstCall?.[0]).toBe('/.netlify/functions/download-pack')
    expect(JSON.parse(firstCall?.[1].body ?? '{}')).toEqual({ photoIds: ['photo-1', 'photo-2'] })
    expect(captured.names).toEqual([BATCH_ARCHIVE_NAME])
  })

  it('falls back to an in-browser zip when the server endpoint is unavailable', async () => {
    const captured = captureDownloads()
    // The function does not exist until the next deploy, so a 404 here must not
    // strand a guest who selected 21-50 photos.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    const result = await executeBatchDownload({
      plan: {
        strategy: 'server-pack',
        count: 1,
        endpoint: '/.netlify/functions/download-pack',
      },
      photos: [makePhoto(1)],
    })

    expect(result).toEqual({ delivered: 1, failed: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(captured.names).toEqual([BATCH_ARCHIVE_NAME])
  })

  it('falls back when the endpoint request throws outright', async () => {
    captureDownloads()
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      executeBatchDownload({
        plan: {
          strategy: 'server-pack',
          count: 1,
          endpoint: '/.netlify/functions/download-pack',
        },
        photos: [makePhoto(1)],
      })
    ).resolves.toEqual({ delivered: 1, failed: 0 })
  })

  it('rejects an invalid plan and an empty queue', async () => {
    await expect(
      executeBatchDownload({
        plan: { strategy: 'none', count: 0, endpoint: null },
        photos: [],
      })
    ).rejects.toThrow('Select between 1 and 50 photos')

    await expect(
      executeBatchDownload({ plan: clientPlan, photos: [] })
    ).rejects.toThrow('Select between 1 and 50 photos')
  })
})

describe('downloadQueuedPhoto', () => {
  it('saves the photo using its caption and extension', async () => {
    const captured = captureDownloads()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('img')))

    await expect(downloadQueuedPhoto(makePhoto(7))).resolves.toBe('bytes')
    expect(captured.names).toEqual(['Photo-7.webp'])
  })

  it('prefers the dedicated download URL', async () => {
    captureDownloads()
    const fetchMock = vi.fn().mockResolvedValue(okResponse('img'))
    vi.stubGlobal('fetch', fetchMock)

    await downloadQueuedPhoto(makePhoto(8, { downloadUrl: '/media/full/PoradaProposal-8.jpg' }))
    expect(fetchMock.mock.calls[0]![0]).toBe('/media/full/PoradaProposal-8.jpg')
  })
})
