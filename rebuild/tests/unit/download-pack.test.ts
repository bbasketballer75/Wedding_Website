import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface PhotoRow {
  id: string
  url: string | null
  download_url: string | null
  caption: string | null
}

interface PhotoQueryResult {
  data: PhotoRow[] | null
  error: unknown
}

const selectIn = vi.fn<(ids: string[]) => Promise<PhotoQueryResult>>()

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        in: (ids: string[]) => selectIn(ids),
      }),
    }),
  }),
}))

const { handler } = await import('../../netlify/functions/download-pack')

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function post(body: unknown) {
  return { httpMethod: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }
}

function okResponse(body: string) {
  return { ok: true, status: 200, arrayBuffer: () => Promise.resolve(encoder.encode(body).buffer) }
}

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
  vi.stubEnv('VITE_SITE_URL', 'https://www.theporadas.com')
  vi.stubEnv('VITE_MEDIA_BASE_URL', 'https://media.wedding.theporadas.com')
  selectIn.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('download-pack handler', () => {
  it('rejects non-POST requests', async () => {
    await expect(handler({ httpMethod: 'GET', body: null })).resolves.toMatchObject({
      statusCode: 405,
    })
  })

  it('rejects an unparsable body', async () => {
    await expect(handler(post('{not json'))).resolves.toMatchObject({ statusCode: 400 })
  })

  it('rejects an empty id list and an oversized one', async () => {
    await expect(handler(post({ photoIds: [] }))).resolves.toMatchObject({ statusCode: 400 })
    await expect(
      handler(post({ photoIds: Array.from({ length: 51 }, (_, i) => `p${i}`) }))
    ).resolves.toMatchObject({ statusCode: 400 })
  })

  it('reports a server configuration error without env', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    await expect(handler(post({ photoIds: ['a'] }))).resolves.toMatchObject({ statusCode: 500 })
  })

  it('surfaces a database failure', async () => {
    selectIn.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(handler(post({ photoIds: ['a'] }))).resolves.toMatchObject({ statusCode: 500 })
  })

  it('normalises relative DB media paths to absolute URLs and returns a zip', async () => {
    selectIn.mockResolvedValue({
      data: [
        {
          id: 'a',
          url: 'media/Bach+ette/Photos/a.jpg',
          download_url: null,
          caption: 'First dance',
        },
        { id: 'b', url: '/images/couple/austin.png', download_url: null, caption: null },
      ],
      error: null,
    })
    const fetchMock = vi.fn().mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler(post({ photoIds: ['a', 'b'] }))
    expect(response.statusCode).toBe(200)
    expect(response.isBase64Encoded).toBe(true)
    expect(response.headers?.['Content-Type']).toBe('application/zip')
    expect(response.headers?.['X-Photos-Delivered']).toBe('2')
    expect(response.headers?.['X-Photos-Failed']).toBe('0')

    // `media/...` goes to the CDN; `/images/...` stays on the site origin.
    const requested = fetchMock.mock.calls.map(call => String(call[0]))
    expect(requested).toContain('https://media.wedding.theporadas.com/media/Bach+ette/Photos/a.jpg')
    expect(requested).toContain('https://www.theporadas.com/images/couple/austin.png')

    const archive = new Uint8Array(Buffer.from(response.body, 'base64'))
    expect(Array.from(archive.subarray(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04])
    const text = decoder.decode(archive)
    expect(text).toContain('01-First-dance.jpg')
    // No caption, so the frozen fallback name is used.
    expect(text).toContain('photo-02.png')
  })

  it('prefers download_url over url', async () => {
    selectIn.mockResolvedValue({
      data: [
        {
          id: 'a',
          url: 'media/original.jpg',
          download_url: 'media/full-res.jpg',
          caption: null,
        },
      ],
      error: null,
    })
    const fetchMock = vi.fn().mockResolvedValue(okResponse('bytes'))
    vi.stubGlobal('fetch', fetchMock)

    await handler(post({ photoIds: ['a'] }))
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('full-res.jpg')
  })

  it('skips photos that cannot be fetched and reports when none survive', async () => {
    selectIn.mockResolvedValue({
      data: [{ id: 'a', url: 'media/a.jpg', download_url: null, caption: null }],
      error: null,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    await expect(handler(post({ photoIds: ['a'] }))).resolves.toMatchObject({ statusCode: 502 })
  })

  it('still packs the photos that downloaded when one fails', async () => {
    selectIn.mockResolvedValue({
      data: [
        { id: 'a', url: 'media/a.jpg', download_url: null, caption: null },
        { id: 'b', url: 'media/b.jpg', download_url: null, caption: null },
      ],
      error: null,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(okResponse('bytes')).mockRejectedValueOnce(new Error('CORS'))
    )

    const response = await handler(post({ photoIds: ['a', 'b'] }))
    expect(response.statusCode).toBe(200)
    expect(response.headers?.['X-Photos-Delivered']).toBe('1')
    expect(response.headers?.['X-Photos-Failed']).toBe('1')
    const text = decoder.decode(new Uint8Array(Buffer.from(response.body, 'base64')))
    expect(text).toContain('photo-01.jpg')
    expect(text).not.toContain('photo-02.jpg')
  })

  it('counts requested ids that are missing from the database as failed', async () => {
    selectIn.mockResolvedValue({
      data: [
        { id: 'a', url: 'media/a.jpg', download_url: null, caption: null },
        { id: 'b', url: 'media/b.jpg', download_url: null, caption: null },
      ],
      error: null,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse('bytes')))

    const response = await handler(post({ photoIds: ['a', 'b', 'missing'] }))
    expect(response.statusCode).toBe(200)
    expect(response.headers?.['X-Photos-Delivered']).toBe('2')
    expect(response.headers?.['X-Photos-Failed']).toBe('1')
    const text = decoder.decode(new Uint8Array(Buffer.from(response.body, 'base64')))
    expect(text).toContain('photo-01.jpg')
    expect(text).toContain('photo-02.jpg')
  })

  it('counts missing database ids and failed fetches together', async () => {
    selectIn.mockResolvedValue({
      data: [
        { id: 'a', url: 'media/a.jpg', download_url: null, caption: null },
        { id: 'b', url: 'media/b.jpg', download_url: null, caption: null },
      ],
      error: null,
    })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(okResponse('bytes'))
        .mockResolvedValueOnce({ ok: false, status: 404 })
    )

    const response = await handler(post({ photoIds: ['a', 'b', 'missing'] }))
    expect(response.statusCode).toBe(200)
    expect(response.headers?.['X-Photos-Delivered']).toBe('1')
    expect(response.headers?.['X-Photos-Failed']).toBe('2')
  })

  it('returns 502 when none of the requested ids resolve to a photo', async () => {
    selectIn.mockResolvedValue({ data: [], error: null })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await handler(post({ photoIds: ['a', 'b'] }))
    expect(response.statusCode).toBe(502)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
