import { Suspense, lazy, useEffect, useRef } from 'react'
import type { PhotoViewerEngagement, ViewerPhoto } from '@/features/photo-viewer'

// The viewer is a heavy modal (faces, comments, print/share); keep it out of the
// gallery route chunk so /gallery stays inside the 120 KiB per-route budget.
const PhotoLightbox = lazy(() =>
  import('@/features/photo-viewer').then(module => ({ default: module.PhotoLightbox }))
)

export interface GalleryLightboxSlotProps {
  /** Photo id requested through `?photo=` (or the resolved `?shared=` row). */
  requestedPhotoId: string | null
  /** The page opens the viewer for that id (URL contract). */
  onOpen: (photoId: string) => void
  /** Viewer photos (the filtered gallery collection, frozen lightbox source). */
  photos?: ViewerPhoto[]
  isOpen?: boolean
  initialIndex?: number
  onClose?: () => void
  /** Reports the photo that is actually displayed (mount + in-viewer navigation). */
  onPhotoChange?: (photoId: string) => void
  engagement?: PhotoViewerEngagement
  verifiedNames?: string[]
  /** Download handler for the viewer toolbar (real bytes, not a no-op). */
  onDownload?: (photoId: string) => void
  /**
   * Native-share handler for the viewer toolbar (touch devices only). Resolve
   * `true` when the OS share sheet handled it, so the in-page dialog stays shut.
   */
  onShare?: (photoId: string) => boolean | void | Promise<boolean | void>
  /** A single-photo download is in flight. */
  isDownloading?: boolean
}

/**
 * Mount point for the W5-2 `PhotoLightbox` (one implementation only — the
 * gallery page never renders a second viewer).
 *
 * The slot keeps the Wave-5 URL bridge (`?photo=` / `?shared=` request ->
 * `onOpen` once per requested id) and renders the real viewer for the page-owned
 * open state. When closed the viewer renders nothing, so the frozen DOM is
 * unchanged.
 */
export function GalleryLightboxSlot({
  requestedPhotoId,
  onOpen,
  photos = [],
  isOpen = false,
  initialIndex = 0,
  onClose,
  onPhotoChange,
  engagement,
  verifiedNames,
  onDownload,
  onShare,
  isDownloading = false,
}: GalleryLightboxSlotProps) {
  const lastOpenedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!requestedPhotoId) {
      lastOpenedRef.current = null
      return
    }
    if (lastOpenedRef.current === requestedPhotoId) return
    lastOpenedRef.current = requestedPhotoId
    onOpen(requestedPhotoId)
  }, [onOpen, requestedPhotoId])

  return (
    <Suspense fallback={null}>
      <PhotoLightbox
        photos={photos}
        isOpen={isOpen}
        initialIndex={initialIndex}
        onClose={onClose ?? (() => undefined)}
        {...(onPhotoChange ? { onPhotoChange } : {})}
        {...(engagement ? { engagement } : {})}
        {...(verifiedNames ? { verifiedNames } : {})}
        {...(onDownload ? { onDownload } : {})}
        {...(onShare ? { onShare } : {})}
        isDownloading={isDownloading}
      />
    </Suspense>
  )
}
