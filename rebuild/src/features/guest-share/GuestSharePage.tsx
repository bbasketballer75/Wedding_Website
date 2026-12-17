/**
 * `/guest/$token` page — parity port of the frozen `src/pages/GuestShare.tsx`
 * (549 lines; the frozen page was one component, here the composition lives in
 * this page while the frozen markup is split into tab/header/panel/state
 * components).
 *
 * Wave-6 scope:
 *  - token → guest album resolution with the frozen `invalid` vs `network` split
 *    ("Album Link Unresolved" / "Connection Trouble" + retry);
 *  - identity header (back link, eyebrow, `<h1>{name}'s Showcase`, stats,
 *    copy-link with Clipboard API + execCommand fallback + 2 s "copied" state);
 *  - photos tab (1/2/3-col grid, hover overlay, deduped photos) and guestbook-note
 *    tab, with the frozen auto-switch to the note tab when the album has notes
 *    but no photos;
 *  - lightbox trigger seam for the W5-2 `PhotoLightbox` (no second lightbox);
 *  - noindex metadata for every state (privacy improvement: the frozen page only
 *    set it after a successful load).
 *
 * The data seam (`GuestShareApi`) is the Lead's wiring point for
 * `shared/data/claims.fetchGuestContributionsByToken`.
 */
import { useCallback, useMemo, useState } from 'react'
import { usePageMeta } from '@/app/seo/usePageMeta'
import type { PhotoEngagementView } from '@/features/gallery/data'
import type { PhotoViewerEngagement, ViewerPhoto } from '@/features/photo-viewer'
import { copyAlbumLink, createBrowserClipboardAdapter, type ClipboardAdapter } from './clipboard'
import { COPY_FEEDBACK_MS, GUEST_SHARE_COPY } from './constants'
import { useGuestShareAlbum } from './data'
import { downloadAlbumPhoto, downloadGuestAlbum } from './downloadAlbum'
import { GuestShareIdentityHeader } from './GuestShareIdentityHeader'
import { GuestShareLightboxSlot } from './GuestShareLightboxSlot'
import { GuestShareNotesPanel, GuestSharePhotosPanel } from './GuestSharePanels'
import { GuestShareErrorState, GuestShareLoadingState } from './GuestShareStates'
import { GuestShareTabs } from './GuestShareTabs'
import type { GuestShareApi } from './types'

export interface GuestSharePageProps {
  /** Route param (`/guest/$token`). Empty behaves like an unresolved link. */
  token: string | null | undefined
  /** Data seam (Lead swaps for the `shared/data/claims` adapter). */
  api?: GuestShareApi
  /** Clipboard seam (tests / older-browser simulation). */
  clipboard?: ClipboardAdapter
  /** URL copied by the share button (tests); defaults to `window.location.href`. */
  pageUrl?: string
  /** Notification seam (Wave 8 can wire the global toast here). */
  onNotify?: (message: string, kind: 'success' | 'warning') => void
  /** Scheduler seam for the 2 s "Copied Album Link" reset. */
  schedule?: (callback: () => void, delayMs: number) => unknown
  /**
   * Injected engagement hook for the photo the lightbox is showing. The app
   * layer passes the live one; the default returns an inert view so the page
   * stays renderable without a QueryClient. Called unconditionally, as a hook.
   */
  usePhotoEngagement?: (photoId: string | null) => PhotoEngagementView
}

const INERT_PHOTO_ENGAGEMENT: PhotoEngagementView = {
  liked: false,
  likeCount: 0,
  comments: [],
  isLoading: false,
  isSubmittingComment: false,
  toggleLike: () => undefined,
  submitComment: () => Promise.resolve(false),
}

const inertPhotoEngagement = (): PhotoEngagementView => INERT_PHOTO_ENGAGEMENT

export function GuestSharePage({
  token,
  api,
  clipboard,
  pageUrl,
  onNotify,
  schedule,
  usePhotoEngagement = inertPhotoEngagement,
}: GuestSharePageProps) {
  const {
    status,
    guestName,
    photos,
    notes,
    photoCount,
    noteCount,
    errorKind,
    activeTab,
    setActiveTab,
    retry,
  } = useGuestShareAlbum(api === undefined ? { token } : { token, api })

  const [copied, setCopied] = useState(false)
  const [liveMessage, setLiveMessage] = useState('')
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [albumDownload, setAlbumDownload] = useState<{ percent: number; status: string } | null>(
    null
  )
  const [openPhoto, setOpenPhoto] = useState<{ albumKey: string; index: number } | null>(null)
  const [engagementPhotoId, setEngagementPhotoId] = useState<string | null>(null)

  // Derive the open lightbox index from the album identity so a token/album
  // change closes the viewer without a setState-in-effect.
  const albumKey = `${token ?? ''}:${guestName}:${photoCount}`
  const activePhotoIndex = openPhoto?.albumKey === albumKey ? openPhoto.index : null
  // Live engagement for the photo the viewer is displaying; null while closed.
  const displayedEngagementPhotoId = activePhotoIndex === null ? null : engagementPhotoId
  const photoEngagement = usePhotoEngagement(displayedEngagementPhotoId)

  // Overlay live like/comment state onto the displayed viewer photo.
  const viewerPhotosWithEngagement = useMemo<ViewerPhoto[]>(() => {
    if (displayedEngagementPhotoId === null) return photos
    return photos.map(photo =>
      photo.id === displayedEngagementPhotoId
        ? {
            ...photo,
            liked: photoEngagement.liked,
            likes: photoEngagement.likeCount,
            comments: photoEngagement.comments,
            commentCount: photoEngagement.comments.length,
          }
        : photo
    )
  }, [displayedEngagementPhotoId, photoEngagement, photos])

  const lightboxEngagement = useMemo<PhotoViewerEngagement>(
    () => ({
      onToggleLike: photoEngagement.toggleLike,
      onSubmitComment: photoEngagement.submitComment,
      isSubmittingComment: photoEngagement.isSubmittingComment,
    }),
    [photoEngagement]
  )

  usePageMeta({
    title: guestName ? `${guestName}${GUEST_SHARE_COPY.metaTitleSuffix}` : 'Guest Album',
    description: guestName
      ? GUEST_SHARE_COPY.metaDescription(guestName)
      : 'Explore the photo uploads, photo claims, and handwritten guestbook notes contributed to our wedding archive.',
    noIndex: true,
  })

  const clipboardAdapter = useMemo(() => clipboard ?? createBrowserClipboardAdapter(), [clipboard])

  const handleCopy = useCallback(() => {
    const url = pageUrl ?? (typeof window === 'undefined' ? '' : window.location.href)
    void copyAlbumLink(url, clipboardAdapter).then(result => {
      if (result === 'copied') {
        setCopied(true)
        setLiveMessage(GUEST_SHARE_COPY.copySuccessMessage)
        onNotify?.(GUEST_SHARE_COPY.copySuccessMessage, 'success')
        const scheduler =
          schedule ??
          ((callback: () => void, delayMs: number) => {
            if (typeof window === 'undefined') return undefined
            return window.setTimeout(callback, delayMs)
          })
        scheduler(() => setCopied(false), COPY_FEEDBACK_MS)
        return
      }

      setLiveMessage(GUEST_SHARE_COPY.copyFailureMessage)
      onNotify?.(GUEST_SHARE_COPY.copyFailureMessage, 'warning')
    })
  }, [clipboardAdapter, onNotify, pageUrl, schedule])

  const handlePhotoOpen = useCallback(
    (index: number) => {
      const photo = photos[index]
      if (!photo) return
      setOpenPhoto({ albumKey, index })
      setEngagementPhotoId(photo.id)
    },
    [albumKey, photos]
  )

  const handleLightboxClose = useCallback(() => {
    setOpenPhoto(null)
    setEngagementPhotoId(null)
  }, [])

  const handleDownloadPhoto = useCallback(
    async (photoId: string) => {
      const photo = photos.find(candidate => candidate.id === photoId)
      if (!photo) return
      setDownloadingId(photoId)
      try {
        await downloadAlbumPhoto(photo)
      } catch {
        setLiveMessage('That photo could not be downloaded. Please try again.')
        onNotify?.('That photo could not be downloaded. Please try again.', 'warning')
      } finally {
        setDownloadingId(null)
      }
    },
    [onNotify, photos]
  )

  const handleDownloadAlbum = useCallback(async () => {
    setAlbumDownload({ percent: 0, status: 'Preparing your album...' })
    try {
      const result = await downloadGuestAlbum(photos, {
        onProgress: (percent, status) => setAlbumDownload({ percent, status }),
      })
      const message =
        result.failed > 0
          ? `Downloaded ${result.delivered} photo${result.delivered === 1 ? '' : 's'}; ${result.failed} could not be fetched.`
          : `Downloaded ${result.delivered} photo${result.delivered === 1 ? '' : 's'}.`
      setLiveMessage(message)
      onNotify?.(message, result.failed > 0 ? 'warning' : 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Download failed'
      setLiveMessage(message)
      onNotify?.(message, 'warning')
    } finally {
      setAlbumDownload(null)
    }
  }, [onNotify, photos])

  if (status === 'loading') return <GuestShareLoadingState />
  if (errorKind) return <GuestShareErrorState kind={errorKind} onRetry={retry} />

  return (
    <div className='min-h-screen bg-cream-50 pb-24 pt-28 sm:pt-32' data-testid='guest-share-page'>
      <div className='mx-auto max-w-5xl px-4 sm:px-6'>
        <GuestShareIdentityHeader
          guestName={guestName}
          photoCount={photoCount}
          noteCount={noteCount}
          copied={copied}
          onCopy={handleCopy}
        />

        {photoCount > 0 && (
          <div className='mb-6 flex flex-wrap items-center gap-3'>
            <button
              type='button'
              data-testid='guest-album-download'
              onClick={() => void handleDownloadAlbum()}
              disabled={albumDownload !== null}
              className='inline-flex min-h-11 items-center justify-center rounded-full bg-gold-500 px-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-900 transition hover:bg-gold-400 disabled:pointer-events-none disabled:opacity-50'
            >
              {albumDownload ? albumDownload.status : `Download all ${photoCount} photos`}
            </button>
          </div>
        )}

        <GuestShareTabs
          activeTab={activeTab}
          photoCount={photoCount}
          noteCount={noteCount}
          onChange={setActiveTab}
        />

        <div className='relative'>
          {activeTab === 'photos' ? (
            <GuestSharePhotosPanel photos={photos} onPhotoOpen={handlePhotoOpen} />
          ) : (
            <GuestShareNotesPanel notes={notes} />
          )}
        </div>
      </div>

      <GuestShareLightboxSlot
        photos={viewerPhotosWithEngagement}
        isOpen={activePhotoIndex !== null}
        initialIndex={activePhotoIndex ?? 0}
        onClose={handleLightboxClose}
        onPhotoChange={setEngagementPhotoId}
        engagement={lightboxEngagement}
        onDownload={photoId => void handleDownloadPhoto(photoId)}
        isDownloading={downloadingId !== null}
      />

      <div role='status' aria-live='polite' className='sr-only'>
        {liveMessage}
      </div>
    </div>
  )
}

export default GuestSharePage
