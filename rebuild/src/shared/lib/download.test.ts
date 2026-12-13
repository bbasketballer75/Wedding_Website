import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  downloadSingleFile,
  extensionFromUrl,
  fetchBinary,
  mapWithProgress,
  sanitizeFileName,
  triggerBlobDownload,
} from './download'

const encoder = new TextEncoder()

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function stubObjectUrl(): { blobs: Blob[]; urls: string[] } {
  const blobs: Blob[] = []
  const urls: string[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((value: Blob | MediaSource) => {
    blobs.push(value as Blob)
    const url = `blob:mock/${urls.length}`
    urls.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  return { blobs, urls }
}

describe('sanitizeFileName', () => {
  it.each([
    ['Dinner with the Poradas', 'Dinner-with-the-Poradas'],
    ['a/b\\c:d*e?f"g<h>i|j', 'a-b-c-d-e-f-g-h-i-j'],
    ['   spaced   out   ', 'spaced-out'],
    ['---leading-and-trailing---', 'leading-and-trailing'],
    ['.hidden.', 'hidden'],
  ])('cleans %s', (input, expected) => {
    expect(sanitizeFileName(input)).toBe(expected)
  })

  it('falls back for empty or whitespace-only input', () => {
    expect(sanitizeFileName('')).toBe('photo')
    expect(sanitizeFileName('   ')).toBe('photo')
    expect(sanitizeFileName(null, 'fallback')).toBe('fallback')
    expect(sanitizeFileName(undefined, 'fallback')).toBe('fallback')
  })

  it('caps the length', () => {
    expect(sanitizeFileName('x'.repeat(200))).toHaveLength(60)
  })
})

describe('extensionFromUrl', () => {
  it.each([
    ['/images/a.webp', 'webp'],
    ['/images/a.JPEG', 'jpg'],
    ['https://cdn.test/a.png?w=640&q=80', 'png'],
    ['https://cdn.test/a.avif#frag', 'avif'],
    ['/images/no-extension', 'jpg'],
    ['/images/a.toolong', 'jpg'],
  ])('reads %s', (url, expected) => {
    expect(extensionFromUrl(url)).toBe(expected)
  })
})

describe('fetchBinary', () => {
  it('returns the response bytes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(encoder.encode('ok').buffer),
      })
    )
    const bytes = await fetchBinary('/a.webp')
    expect(Array.from(bytes)).toEqual(Array.from(encoder.encode('ok')))
  })

  it('rejects on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    await expect(fetchBinary('/missing.webp')).rejects.toThrow('status 404')
  })
})

describe('triggerBlobDownload', () => {
  it('clicks a hidden anchor carrying the filename and cleans up', () => {
    const { urls } = stubObjectUrl()
    const clicks: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicks.push(this.download)
    })

    triggerBlobDownload(new Blob(['x']), 'theporadas.zip')

    expect(clicks).toEqual(['theporadas.zip'])
    expect(urls).toHaveLength(1)
    expect(document.querySelector('a')).toBeNull()
  })
})

describe('downloadSingleFile', () => {
  it('saves bytes when the fetch succeeds', async () => {
    stubObjectUrl()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(encoder.encode('img').buffer),
      })
    )
    await expect(downloadSingleFile({ url: '/a.webp', filename: 'a.webp' })).resolves.toBe('bytes')
  })

  it('falls back to a direct link when the fetch is blocked', async () => {
    stubObjectUrl()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('CORS')))
    const clicks: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicks.push(this.href)
    })

    await expect(
      downloadSingleFile({ url: 'https://cdn.test/a.webp', filename: 'a.webp' })
    ).resolves.toBe('link')
    expect(clicks).toEqual(['https://cdn.test/a.webp'])
  })
})

describe('mapWithProgress', () => {
  it('preserves input order and reports progress for every item', async () => {
    const progress: number[] = []
    const { results, failures } = await mapWithProgress(
      [1, 2, 3, 4, 5],
      value => Promise.resolve(value * 2),
      { concurrency: 2, onProgress: report => progress.push(report.completed) }
    )
    expect(results.map(item => item.value)).toEqual([2, 4, 6, 8, 10])
    expect(failures).toEqual([])
    expect(progress).toEqual([1, 2, 3, 4, 5])
  })

  it('collects failures without losing the successes', async () => {
    const { results, failures } = await mapWithProgress(
      ['ok', 'bad', 'ok2'],
      value => {
        if (value === 'bad') return Promise.reject(new Error('nope'))
        return Promise.resolve(value.toUpperCase())
      },
      { concurrency: 1 }
    )
    expect(results.map(item => item.value)).toEqual(['OK', 'OK2'])
    expect(failures).toHaveLength(1)
    expect(failures[0]!.error.message).toBe('nope')
  })

  it('marks remaining items as cancelled when the signal aborts', async () => {
    const controller = new AbortController()
    const { results, failures } = await mapWithProgress(
      [1, 2, 3],
      value => {
        if (value === 1) controller.abort()
        return Promise.resolve(value)
      },
      { concurrency: 1, signal: controller.signal }
    )
    expect(results.map(item => item.value)).toEqual([1])
    expect(failures).toHaveLength(2)
    expect(failures[0]!.error.message).toBe('Download cancelled')
  })

  it('handles an empty list', async () => {
    await expect(mapWithProgress([], () => Promise.resolve(1))).resolves.toEqual({
      results: [],
      failures: [],
    })
  })
})
