import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePageMeta } from './usePageMeta'

describe('route social images', () => {
  it('updates prerendered tags on navigation and clears dimensions for unknown images', () => {
    document.head.innerHTML = `
      <meta property="og:image" content="/images/og-image.webp">
      <meta property="og:image:width" content="1200">
      <meta property="og:image:height" content="630">
      <meta property="twitter:image" content="/images/og-image.webp">
      <meta name="twitter:image" content="/previous">
    `
    const { rerender } = renderHook(
      ({ image }: { image?: string }) => usePageMeta({ title: 'Route', description: '', image }),
      { initialProps: {} }
    )

    function expectImage(url: string, size?: [number, number]) {
      const meta = (property: string) =>
        document.head.querySelector<HTMLMetaElement>(`meta[property="${property}"]`)
      expect(meta('og:image')?.content).toBe(url)
      expect(meta('twitter:image')?.content).toBe(url)
      expect(
        document.head.querySelectorAll('meta[name="twitter:image"], meta[property="twitter:image"]')
      ).toHaveLength(1)
      if (size) {
        expect(meta('og:image:width')?.content).toBe(String(size[0]))
        expect(meta('og:image:height')?.content).toBe(String(size[1]))
      } else {
        expect(meta('og:image:width')).toBeNull()
        expect(meta('og:image:height')).toBeNull()
      }
    }

    const origin = 'https://www.theporadas.com'
    expectImage(`${origin}/images/home/intro-video-poster.png`, [1920, 1080])
    rerender({ image: '/images/film/main-film-poster.png' })
    expectImage(`${origin}/images/film/main-film-poster.png`, [1920, 1080])
    rerender({ image: '/images/og-image.webp' })
    expectImage(`${origin}/images/og-image.webp`, [1200, 630])
    const thumbnail = 'https://example.org/images/home/intro-video-poster.png'
    rerender({ image: thumbnail })
    expectImage(thumbnail)
    rerender({ image: '/images/film/main-film-poster.png?w=320' })
    expectImage(`${origin}/images/film/main-film-poster.png?w=320`)
    rerender({})
    expectImage(`${origin}/images/home/intro-video-poster.png`, [1920, 1080])
  })
})
