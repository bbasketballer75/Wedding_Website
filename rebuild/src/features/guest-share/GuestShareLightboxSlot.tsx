/**
 * Typed mount point for the W5-2 `PhotoLightbox` (do NOT implement a second
 * lightbox here — the frozen page mounted exactly one page-level viewer).
 *
 * W9-3 wiring: the slot now renders the real `PhotoLightbox` from
 * `@/features/photo-viewer` with the album photos / open index / engagement
 * handlers the page already owns. When closed the viewer renders nothing, so
 * the frozen DOM/copy are unchanged.
 */
import { Suspense, lazy } from 'react'

// Loaded on first open only; keeps the guest-share route chunk small.
const PhotoLightbox = lazy(() =>
  import('@/features/photo-viewer').then(module => ({ default: module.PhotoLightbox }))
)
import type { GuestShareLightboxSlotProps } from './types'

export function GuestShareLightboxSlot({
  photos,
  isOpen,
  initialIndex,
  onClose,
  onPhotoChange,
  engagement,
  verifiedNames,
  onDownload,
  isDownloading = false,
}: GuestShareLightboxSlotProps) {
  return (
    <Suspense fallback={null}>
      <PhotoLightbox
        photos={photos}
        isOpen={isOpen}
        initialIndex={initialIndex}
        onClose={onClose}
        {...(onPhotoChange ? { onPhotoChange } : {})}
        {...(engagement ? { engagement } : {})}
        {...(verifiedNames ? { verifiedNames } : {})}
        {...(onDownload ? { onDownload } : {})}
        isDownloading={isDownloading}
      />
    </Suspense>
  )
}
