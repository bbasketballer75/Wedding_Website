import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GUEST_ALBUM_ARCHIVE_NAME,
  albumEntryName,
  downloadAlbumPhoto,
  downloadGuestAlbum,
} from './downloadAlbum'
import type { GuestSharePhoto } from './types'

const encoder = new TextEncoder()

function makePhoto(index: number, overrides: Partial<GuestSharePhoto> = {}): GuestSharePhoto {
  return {
    id: `guest-photo-${index}`,
    url: `/media/Guest Uploads/photo-${index}.jpg`,
    thumbnail: `/media/Guest Uploads/photo-${index}.jpg`,
    caption: `Photo ${index}`,
    likes: 0,
    ...overrides,
  }
}

function okResponse(body: string) {
  return { ok: true, status: 200, arrayBuffer: () => Promise.resolve(encoder.encode(body).buffer) }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('albumEntryName', () => {
  it('uses the NN-caption.ext shape', () => {
    expect(albumEntryName(makePhoto(1), 0)).toBe('01-Photo-1.jpg')
  })

  it('falls back to photo-NN.ext without a caption', () => {
    expect(albumEntryName(makePhoto(2, { caption: null }), 3)).toBe('photo-04.jpg')
  })
})

describe('downloadGuestAlbum', () => {
  it('zips every album photo and saves a real archive', async () => {
    const blobs: Blob[] = []
    const names: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((value: Blob | MediaSource) => {
      blobs.push(value as Blob)
      return 'blob:mock/1'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      names.push(this.download)
    })
    const fetchMock = vi.fn().mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    const progress: number[] = []
    const result = await downloadGuestAlbum([makePhoto(1), makePhoto(2)], {
      onProgress: percent => progress.push(percent),
    })

    expect(result).toEqual({ delivered: 2, failed: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(names).toEqual([GUEST_ALBUM_ARCHIVE_NAME])
    expect(progress.at(-1)).toBe(100)

    const archive = new Uint8Array(await blobs[0]!.arrayBuffer())
    expect(Array.from(archive.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it('still delivers the photos that downloaded when some fail', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock/1')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(okResponse('bytes')).mockRejectedValueOnce(new Error('CORS'))
    )

    await expect(downloadGuestAlbum([makePhoto(1), makePhoto(2)])).resolves.toEqual({
      delivered: 1,
      failed: 1,
    })
  })

  it('rejects an empty album and a total failure', async () => {
    await expect(downloadGuestAlbum([])).rejects.toThrow('no photos to download')

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock/1')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(downloadGuestAlbum([makePhoto(1)])).rejects.toThrow(
      'None of these photos could be downloaded'
    )
  })
})

describe('downloadAlbumPhoto', () => {
  it('saves one photo using its caption and extension', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock/1')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      names.push(this.download)
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('img')))

    await expect(downloadAlbumPhoto(makePhoto(7))).resolves.toBe('bytes')
    expect(names).toEqual(['Photo-7.jpg'])
  })
})
