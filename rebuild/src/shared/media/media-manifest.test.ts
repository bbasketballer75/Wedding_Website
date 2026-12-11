import { describe, expect, it } from 'vitest'
import {
  parseRuntimeManifest,
  serializeRuntimeManifest,
  toRuntimeManifest,
  type MediaManifest,
} from './media-manifest'

const manifest: MediaManifest = {
  schemaVersion: 1,
  config: {
    widths: [320, 640],
    formats: ['avif', 'webp', 'jpg'],
    quality: { avif: 55, webp: 80, jpg: 82 },
    generator: 'test',
  },
  images: {
    '/images/b/second.png': {
      source: '/images/b/second.png',
      width: 640,
      height: 480,
      aspectRatio: 1.3333,
      dominantColor: '#102030',
      sourceSha256: 'a'.repeat(64),
      configHash: 'b'.repeat(64),
      derivatives: {
        '320': {
          avif: { path: '/images/optimized/b/second-png-320.avif', bytes: 11, sha256: 'c' },
          webp: { path: '/images/optimized/b/second-png-320.webp', bytes: 12, sha256: 'd' },
        },
        '640': {
          avif: { path: '/images/optimized/b/second-png-640.avif', bytes: 13, sha256: 'e' },
        },
      },
    },
    '/images/a/first.png': {
      source: '/images/a/first.png',
      width: 320,
      height: 320,
      aspectRatio: 1,
      dominantColor: '#ffffff',
      sourceSha256: 'f'.repeat(64),
      configHash: 'b'.repeat(64),
      derivatives: {
        '320': {
          avif: { path: '/images/optimized/a/first-png-320.avif', bytes: 14, sha256: 'g' },
        },
      },
    },
  },
}

describe('toRuntimeManifest', () => {
  it('drops every verification-only field', () => {
    const runtime = toRuntimeManifest(manifest)
    const serialised = JSON.stringify(runtime)

    // These exist only so `--check` can prove the derivative set has not
    // drifted. Carrying them into the bundle is defect D4.
    expect(serialised).not.toContain('sha256')
    expect(serialised).not.toContain('configHash')
    expect(serialised).not.toContain('bytes')
    expect(serialised).not.toContain('config')
  })

  it('keeps everything the renderer needs', () => {
    const runtime = toRuntimeManifest(manifest)
    const entry = runtime.images['/images/b/second.png']
    expect(entry).toBeDefined()
    expect(entry?.width).toBe(640)
    expect(entry?.height).toBe(480)
    expect(entry?.aspectRatio).toBe(1.3333)
    expect(entry?.dominantColor).toBe('#102030')
    expect(entry?.derivatives['320']?.avif).toEqual({
      path: '/images/optimized/b/second-png-320.avif',
    })
  })

  it('is materially smaller than the full manifest', () => {
    const full = JSON.stringify(manifest).length
    const runtime = JSON.stringify(toRuntimeManifest(manifest)).length
    expect(runtime).toBeLessThan(full)
  })
})

describe('serializeRuntimeManifest', () => {
  it('is deterministic and round-trips through the parser', () => {
    const runtime = toRuntimeManifest(manifest)
    const first = serializeRuntimeManifest(runtime)
    expect(serializeRuntimeManifest(runtime)).toBe(first)
    expect(first.endsWith('\n')).toBe(true)

    const parsed = parseRuntimeManifest(JSON.parse(first))
    expect(Object.keys(parsed.images)).toEqual(['/images/a/first.png', '/images/b/second.png'])
    expect(parsed.images['/images/b/second.png']?.derivatives['640']?.avif?.path).toBe(
      '/images/optimized/b/second-png-640.avif'
    )
  })

  it('rejects a malformed runtime manifest', () => {
    expect(() => parseRuntimeManifest({ schemaVersion: 2, images: {} })).toThrow(/schemaVersion/)
    expect(() => parseRuntimeManifest({ schemaVersion: 1, images: [] })).toThrow(/images/)
    expect(() =>
      parseRuntimeManifest({
        schemaVersion: 1,
        images: { '/x.png': { derivatives: { '320': { avif: {} } } } },
      })
    ).toThrow()
  })
})
