import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
} from 'react'
import { cn } from '@/shared/lib/cn'
import { ResponsivePicture } from './ResponsivePicture'

export interface AvatarProps extends HTMLAttributes<HTMLDivElement> {
  src?: string
  alt?: string
  fallback?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  imgClassName?: string
  imgStyle?: CSSProperties
  /**
   * `sizes` for the responsive picture. Defaults to the largest avatar the
   * family tree renders (160 CSS px), so a DPR-2 card picks the 320w tier.
   */
  sizes?: string
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-lg',
} as const

const getInitials = (name: string) => {
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

/**
 * Frozen `Avatar` port (`src/components/ui/Avatar.tsx`): initials fallback,
 * one automatic retry with a cache-busting `?retry=` token on load error, and
 * reset-on-src-change. Class strings and markup are the oracle's.
 *
 * The image is rendered through `ResponsivePicture`, so a portrait the media
 * pipeline owns (wedding party, parents, couple) is served as AVIF/WebP at the
 * right width instead of a 20 MiB PNG original. The `picture` element uses
 * `display: contents`, so the wrapper's rounded-full/overflow-hidden styling is
 * unchanged, and URLs the pipeline does not own still render a plain `<img>`.
 *
 * The retry drops the responsive sources (`responsive={retryToken === 0}`):
 * `getResponsiveImageSources` strips the query before resolving the manifest,
 * so keeping the `srcset` would let the browser ignore the cache-busted `src`
 * and re-request the same derivative. A plain `<img>` pins the retry to its
 * `?retry=` URL; `key={retryToken}` remounts it so the request is reissued.
 */
export const Avatar = forwardRef<HTMLDivElement, AvatarProps>(
  (
    {
      className,
      imgClassName,
      imgStyle,
      src,
      alt,
      fallback,
      size = 'md',
      sizes = '160px',
      ...props
    },
    ref
  ) => {
    const [error, setError] = useState(false)
    const [retryToken, setRetryToken] = useState(0)
    const hasRetriedRef = useRef(false)

    useEffect(() => {
      setError(false)
      setRetryToken(0)
      hasRetriedRef.current = false
    }, [src])

    const resolvedSrc = useMemo(() => {
      if (!src || retryToken === 0) {
        return src
      }

      const separator = src.includes('?') ? '&' : '?'
      return `${src}${separator}retry=${retryToken}`
    }, [src, retryToken])

    return (
      <div
        ref={ref}
        className={cn(
          'relative inline-flex items-center justify-center rounded-full overflow-hidden',
          'bg-gradient-to-br from-gold-100 to-gold-200 text-gold-800 font-medium',
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {resolvedSrc && !error ? (
          <ResponsivePicture
            key={retryToken}
            responsive={retryToken === 0}
            src={resolvedSrc}
            alt={alt}
            sizes={sizes}
            className={cn('h-full w-full object-cover object-center', imgClassName)}
            style={imgStyle}
            onLoad={() => setError(false)}
            onError={() => {
              if (src && !hasRetriedRef.current) {
                hasRetriedRef.current = true
                setRetryToken(Date.now())
                return
              }

              setError(true)
            }}
          />
        ) : (
          <span>{fallback ? getInitials(fallback) : '?'}</span>
        )}
      </div>
    )
  }
)
Avatar.displayName = 'Avatar'
