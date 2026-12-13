import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ResponsivePicture } from './ResponsivePicture'
import type { MediaManifest } from '@/shared/media/responsive-image'

const manifest: MediaManifest = {
  schemaVersion: 1,
  config: {
    widths: [320, 1024],
    formats: ['avif', 'webp', 'jpg'],
    quality: { avif: 55, webp: 80, jpg: 82 },
    generator: 'test',
  },
  images: {
    '/images/home/intro-video-poster.png': {
      source: '/images/home/intro-video-poster.png',
      width: 1920,
      height: 1080,
      aspectRatio: 1.7778,
      dominantColor: '#101010',
      sourceSha256: 'a'.repeat(64),
      configHash: 'b'.repeat(64),
      derivatives: {
        '320': {
          avif: {
            path: '/images/optimized/home/intro-video-poster-png-320.avif',
            bytes: 1,
            sha256: 'c',
          },
          webp: {
            path: '/images/optimized/home/intro-video-poster-png-320.webp',
            bytes: 1,
            sha256: 'c',
          },
        },
        '1024': {
          avif: {
            path: '/images/optimized/home/intro-video-poster-png-1024.avif',
            bytes: 1,
            sha256: 'c',
          },
          webp: {
            path: '/images/optimized/home/intro-video-poster-png-1024.webp',
            bytes: 1,
            sha256: 'c',
          },
        },
      },
    },
  },
}

describe('ResponsivePicture', () => {
  it('emits AVIF and WebP sources and keeps the original as the img src', () => {
    render(
      <ResponsivePicture src='/images/home/intro-video-poster.png' alt='' manifest={manifest} />
    )

    const img = screen.getByRole('presentation', { hidden: true })
    expect(img).toHaveAttribute('src', '/images/home/intro-video-poster.png')
    expect(img).toHaveAttribute('sizes', '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw')

    const sources = document.querySelectorAll('picture source')
    expect(sources).toHaveLength(2)
    expect(sources[0]).toHaveAttribute('type', 'image/avif')
    expect(sources[0]?.getAttribute('srcset')).toContain('intro-video-poster-png-1024.avif 1024w')
    expect(sources[1]).toHaveAttribute('type', 'image/webp')
  })

  it('omits the JPEG srcset when the source has no jpg derivative', () => {
    render(
      <ResponsivePicture src='/images/home/intro-video-poster.png' alt='' manifest={manifest} />
    )
    expect(screen.getByRole('presentation', { hidden: true })).not.toHaveAttribute('srcset')
  })

  it('is layout-neutral so the img keeps its own classes', () => {
    render(
      <ResponsivePicture
        src='/images/home/intro-video-poster.png'
        alt=''
        manifest={manifest}
        className='max-h-[66svh] w-[min(92vw,72rem)] object-contain'
      />
    )
    const picture = document.querySelector('picture')
    expect(picture).toHaveClass('contents')
    expect(screen.getByRole('presentation', { hidden: true })).toHaveClass(
      'max-h-[66svh]',
      'w-[min(92vw,72rem)]',
      'object-contain'
    )
  })

  it('renders a plain img for URLs the pipeline does not own', () => {
    render(<ResponsivePicture src='https://cdn.test/a.webp' alt='CDN' manifest={manifest} />)
    expect(document.querySelector('picture')).toBeNull()
    expect(screen.getByRole('img', { name: 'CDN' })).toHaveAttribute(
      'src',
      'https://cdn.test/a.webp'
    )
  })

  it('can be forced to a plain img', () => {
    render(
      <ResponsivePicture
        src='/images/home/intro-video-poster.png'
        alt=''
        manifest={manifest}
        responsive={false}
      />
    )
    expect(document.querySelector('picture')).toBeNull()
  })
})
