import type { ImgHTMLAttributes } from 'react'
import {
  defaultMediaManifest,
  getResponsiveImageSources,
  resolveSizes,
  type RuntimeMediaManifest,
} from '@/shared/media/responsive-image'

export interface ResponsivePictureProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string
  /** `sizes` attribute, or one of the `IMAGE_SIZES` presets. */
  sizes?: string
  /** Manifest injection for tests; defaults to the generated one. */
  manifest?: RuntimeMediaManifest
  /** Set false to force a plain `<img>` even when the manifest owns the URL. */
  responsive?: boolean
}

/**
 * Manifest-driven `<picture>` that is layout-neutral.
 *
 * The `<picture>` element uses `display: contents`, so it generates no box and
 * the `<img>` keeps participating in its parent's layout exactly as it did as a
 * direct child. That is what makes this safe to drop into the frozen hero, where
 * the `<img>` is a flex item with its own max-height/width classes.
 *
 * The original file stays the `<img src>`: browsers without AVIF/WebP support
 * and sources with an alpha channel (which have no JPEG derivative) still get
 * the byte-identical original, and the rendered `src` attribute does not change.
 *
 * When the media pipeline does not own the URL (`/media/**`, absolute R2 URLs,
 * non-rasters) this renders a plain `<img>` with no invented sources.
 */
export function ResponsivePicture({
  src,
  alt = '',
  sizes,
  manifest = defaultMediaManifest,
  responsive = true,
  ...imgProps
}: ResponsivePictureProps) {
  const sources = responsive ? getResponsiveImageSources(src, manifest) : null
  if (!sources) return <img src={src} alt={alt} {...imgProps} />

  const resolvedSizes = resolveSizes(sizes)
  return (
    <picture className='contents'>
      {sources.avif && <source type='image/avif' srcSet={sources.avif} sizes={resolvedSizes} />}
      {sources.webp && <source type='image/webp' srcSet={sources.webp} sizes={resolvedSizes} />}
      <img
        src={src}
        alt={alt}
        srcSet={sources.jpg || undefined}
        sizes={resolvedSizes}
        {...imgProps}
      />
    </picture>
  )
}

export default ResponsivePicture
