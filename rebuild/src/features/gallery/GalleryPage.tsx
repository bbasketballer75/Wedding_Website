import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { usePageMeta } from '@/app/seo/usePageMeta'
import type { PhotoViewerEngagement } from '@/features/photo-viewer'
import { extensionFromUrl, sanitizeFileName } from '@/shared/lib/download'
import { sharePhoto, shouldPreferNativeShare } from '@/shared/lib/share'
import { PAGE_SIZE, type CollectionTab } from './constants'
import {
  parseGallerySearch,
  queuedPhotosForIds,
  useDownloadQueue,
  EMPTY_PHOTO_ENGAGEMENT,
  type PhotoEngagementView,
  useGalleryPhotos,
  type GalleryPhotosSource,
  type GalleryPhoto,
} from './data'
import { GalleryControlPanel } from './GalleryControlPanel'
import { GalleryGrid } from './GalleryGrid'
import { GalleryHeader } from './GalleryHeader'
import { GalleryLightboxSlot } from './GalleryLightboxSlot'
import { mapGalleryPhotoToViewerPhoto } from './mapGalleryPhotoToViewerPhoto'
import { GallerySelectionActionsBar } from './GallerySelectionActionsBar'
import { DownloadQueuePanel } from './DownloadQueuePanel'
import { ProgressModal } from './ProgressModal'
import { useGalleryDownloads, type GalleryToastKind } from './useGalleryDownloads'
import { useGallerySearchFilters } from './useGallerySearchFilters'
import { useGalleryToolbar } from './useGalleryToolbar'
import { useInfiniteScroll } from './useInfiniteScroll'

const SHARE_DESCRIPTION = "Check out these wedding photos from Austin & Jordyn's special day."
const GALLERY_DESCRIPTION =
  'Browse our wedding photos and share your own. A collection of memories from our special day.'

export interface GalleryPageProps {
  /**
   * Route search params. TanStack Router passes `Route.useSearch()` here once the
   * `/gallery` route is wired (`validateGallerySearch` in ./data.ts is the
   * matching `validateSearch`). Defaults to the current `window.location.search`
   * so the page is mountable in isolation.
   */
  search?: Record<string, unknown>
  /** Data source seam: the Lead swaps this for `shared/data` hooks after Wave 3. */
  source?: GalleryPhotosSource
  /** Share-link origin (tests); defaults to `window.location.origin`. */
  shareOrigin?: string
  /**
   * Injected engagement hook for the photo the lightbox is showing. The app
   * layer passes the real one; the default returns an inert view so the page
   * stays renderable in isolation. Called unconditionally, as a hook.
   */
  usePhotoEngagement?: (photoId: string | null) => PhotoEngagementView
}

/**
 * `/gallery` page — parity port of the frozen `src/pages/Gallery.tsx`
 * composition layer (the frozen file was 447 lines; all logic lives in the
 * hooks/components of this feature folder).
 *
 * Wave-5 scope: page shell, collection tabs, search, 3 view modes, selection
 * queue + cap, batch-download strategy/progress, share link, upload-status
 * lookup, curated fallback, infinite paging, query-param handling and the
 * lightbox slot seam (lightbox itself is W5-2).
 */
const inertPhotoEngagement = (): PhotoEngagementView => EMPTY_PHOTO_ENGAGEMENT

export function GalleryPage({
  search,
  source,
  shareOrigin,
  usePhotoEngagement = inertPhotoEngagement,
}: GalleryPageProps) {
  const rawSearch = useMemo(() => {
    if (search) return search
    if (typeof window === 'undefined') return {}
    return Object.fromEntries(new URLSearchParams(window.location.search).entries())
  }, [search])
  const parsed = useMemo(() => parseGallerySearch(rawSearch), [rawSearch])

  const { photos, isLoading, loadError } = useGalleryPhotos(source)
  const initialQueue = useMemo(
    () => queuedPhotosForIds(photos, parsed.shareIds),
    [photos, parsed.shareIds]
  )

  const {
    viewMode,
    setViewMode,
    selectMode,
    setSelectMode,
    selectedCollection,
    handleCollectionChange,
    collectionSwitchDirection,
    emptyStateTitle,
    emptyStateBody,
  } = useGalleryToolbar({
    initialCollection: parsed.collection ?? 'Proposal',
    initialSelectMode: parsed.shareIds.length > 0,
  })

  const { searchQuery, setSearchQuery, filteredPhotos, clearAllFilters, hasActiveFilters } =
    useGallerySearchFilters({
      photos,
      selectedCollection,
      initialQuery: parsed.q,
    })

  const selection = useDownloadQueue(initialQueue)

  const [toasts, setToasts] = useState<
    Array<{ id: number; message: string; kind: GalleryToastKind }>
  >([])
  const toastIdRef = useRef(0)
  const pushToast = useCallback((message: string, kind: GalleryToastKind = 'success') => {
    toastIdRef.current += 1
    const id = toastIdRef.current
    setToasts(previous => [...previous.slice(-2), { id, message, kind }])
  }, [])

  // The lightbox can download a photo that is not in the selection queue, so
  // the downloads hook resolves ids against the full photo set.
  const resolveDownloadablePhoto = useCallback(
    (photoId: string) => queuedPhotosForIds(photos, [photoId])[0],
    [photos]
  )

  const downloads = useGalleryDownloads({
    queue: selection.queue,
    ...(shareOrigin === undefined ? {} : { origin: shareOrigin }),
    addToast: pushToast,
    resolvePhoto: resolveDownloadablePhoto,
  })

  const [isQueuePanelOpen, setQueuePanelOpen] = useState(false)
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null)
  // The photo the viewer is currently showing. It starts as the opened photo and
  // follows in-lightbox navigation via `onPhotoChange`, unlike `lightboxPhotoId`
  // (the initial open request, which keeps the session/initialIndex stable).
  const [engagementPhotoId, setEngagementPhotoId] = useState<string | null>(null)
  // Live engagement for the displayed photo; `null` while the lightbox is closed.
  const photoEngagement = usePhotoEngagement(engagementPhotoId)
  const openLightbox = useCallback((photoId: string) => {
    setLightboxPhotoId(photoId)
    setEngagementPhotoId(photoId)
  }, [])
  const closeLightbox = useCallback(() => {
    setLightboxPhotoId(null)
    setEngagementPhotoId(null)
  }, [])

  // The frozen gallery preloads the whole (already fetched) first page below the
  // lg breakpoint: its scroll container is taller than the viewport there, so the
  // infinite-scroll loop dumps every page immediately (observed 30/30 photos at
  // 390-768px, 12 at >=1024px). Reproduce that observable behaviour: narrow
  // viewports show the loaded rows without a LOAD MORE gate.
  const [narrowViewport, setNarrowViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  )
  useEffect(() => {
    const onResize = () => setNarrowViewport(window.innerWidth < 1024)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const {
    displayedItems,
    hasMore,
    isLoading: isLoadingMore,
    loadMore,
    observerRef,
  } = useInfiniteScroll({
    items: filteredPhotos,
    itemsPerPage: narrowViewport ? Math.max(filteredPhotos.length, 1) : PAGE_SIZE[viewMode],
  })

  const collectionCounts = useMemo(() => {
    const counts: Record<CollectionTab, number> = {
      Proposal: 0,
      'Bach+ette': 0,
      'Wedding Photos': 0,
      'Guest Photos': 0,
    }
    for (const photo of photos) counts[photo.collection] += 1
    return counts
  }, [photos])

  const handleToggleSelectMode = useCallback(() => {
    if (selectMode) {
      setSelectMode(false)
      selection.clear()
      setQueuePanelOpen(false)
    } else {
      setSelectMode(true)
    }
  }, [selectMode, selection, setSelectMode])

  const handleTogglePhotoSelection = useCallback(
    (photoId: string) => {
      const photo = photos.find(candidate => candidate.id === photoId)
      if (photo) selection.toggle(photo)
    },
    [photos, selection]
  )

  const handleSelectAllVisible = useCallback(() => {
    const notYetSelected = filteredPhotos.filter(photo => !selection.selectedIds.has(photo.id))
    const added = selection.selectAll(filteredPhotos)
    if (added < notYetSelected.length) {
      pushToast('Maximum 50 photos can be downloaded as a batch.', 'warning')
    } else if (added > 0) {
      pushToast(`${added} photo${added === 1 ? '' : 's'} added to the download queue.`, 'success')
    }
  }, [filteredPhotos, pushToast, selection])

  const handleDownloadPack = useCallback(async () => {
    const plan = await downloads.handleDownloadPack()
    if (plan && plan.strategy !== 'none') setQueuePanelOpen(false)
  }, [downloads])

  const handleClearQueue = useCallback(() => {
    selection.clear()
    setQueuePanelOpen(false)
  }, [selection])

  const viewerPhotos = useMemo(
    () => filteredPhotos.map(mapGalleryPhotoToViewerPhoto),
    [filteredPhotos]
  )

  // Live like/comment state for the photo the lightbox is showing.
  const viewerPhotosWithEngagement = useMemo(() => {
    if (engagementPhotoId === null) return viewerPhotos
    return viewerPhotos.map(photo =>
      photo.id === engagementPhotoId
        ? {
            ...photo,
            liked: photoEngagement.liked,
            likes: photoEngagement.likeCount,
            comments: photoEngagement.comments,
            commentCount: photoEngagement.comments.length,
          }
        : photo
    )
  }, [viewerPhotos, engagementPhotoId, photoEngagement])

  const lightboxIndex = useMemo(
    () =>
      lightboxPhotoId === null
        ? -1
        : filteredPhotos.findIndex(photo => photo.id === lightboxPhotoId),
    [filteredPhotos, lightboxPhotoId]
  )

  const lightboxEngagement = useMemo<PhotoViewerEngagement>(
    () => ({
      onToggleLike: photoEngagement.toggleLike,
      onSubmitComment: photoEngagement.submitComment,
      isSubmittingComment: photoEngagement.isSubmittingComment,
    }),
    [photoEngagement]
  )

  // On touch devices the lightbox Share button hands the real image to the OS
  // share sheet; on desktop the existing share modal stays the only surface.
  const handleSharePhoto = useCallback(
    async (photoId: string): Promise<boolean> => {
      if (!shouldPreferNativeShare()) return false
      const photo = photos.find(candidate => candidate.id === photoId)
      if (!photo) return false
      const url = photo.downloadUrl ?? photo.url
      // The viewer pushes ?shared= before calling us; build the URL from this
      // photo id as well so a link fallback can never point at a stale photo.
      const pageUrl = new URL(window.location.href)
      pageUrl.searchParams.set('shared', photoId)
      const outcome = await sharePhoto({
        url,
        filename: `${sanitizeFileName(photo.caption, 'theporadas-photo')}.${extensionFromUrl(url)}`,
        title: 'Austin & Jordyn',
        text: "Check out this photo from Austin & Jordyn's wedding.",
        pageUrl: pageUrl.toString(),
      })
      // A native share sheet handled it (including the visitor dismissing it);
      // only fall back to the in-page dialog when native sharing is unavailable.
      return outcome !== 'unsupported'
    },
    [photos]
  )

  const requestedPhotoId = useMemo(() => {
    if (parsed.photoId) return parsed.photoId
    if (parsed.sharedId && photos.some(photo => photo.id === parsed.sharedId))
      return parsed.sharedId
    return null
  }, [parsed.photoId, parsed.sharedId, photos])

  usePageMeta({
    title: parsed.shareIds.length > 0 ? 'Shared Wedding Photos' : 'Photo Gallery',
    description: parsed.shareIds.length > 0 ? SHARE_DESCRIPTION : GALLERY_DESCRIPTION,
    canonical: '/gallery',
    ...(parsed.shareIds.length > 0
      ? { image: photos.find(photo => photo.id === parsed.shareIds[0])?.thumbnail }
      : {}),
  })

  return (
    <div className='min-h-screen bg-cream-50 pt-24 pb-20'>
      <section className='px-4 pb-6'>
        <div className='mx-auto max-w-7xl'>
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className='space-y-4'
          >
            <GalleryHeader visibleCount={filteredPhotos.length} />

            <GalleryControlPanel
              collectionCounts={collectionCounts}
              selectedCollection={selectedCollection}
              onCollectionChange={handleCollectionChange}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              selectMode={selectMode}
              onToggleSelectMode={handleToggleSelectMode}
              selectedPhotoIdsCount={selection.count}
              onSelectAllVisible={handleSelectAllVisible}
              onClearQueue={handleClearQueue}
              hasActiveFilters={hasActiveFilters}
              onClearAllFilters={clearAllFilters}
            />
          </motion.div>
        </div>
      </section>

      {selectMode && selection.count > 0 && (
        <GallerySelectionActionsBar
          selectedCount={selection.count}
          isDownloadingPack={downloads.isDownloadingPack}
          onShare={downloads.handleShareSelection}
          onDownload={() => void handleDownloadPack()}
        />
      )}

      <section className='flex-1 min-h-0 px-4 pb-8'>
        <div className='mx-auto max-w-7xl'>
          {loadError && (
            <div
              role='alert'
              className='mb-4 rounded-[1.25rem] border border-amber-200/80 bg-amber-50/90 p-4 text-sm text-amber-700'
            >
              {loadError}
            </div>
          )}

          <div className='mb-5'>
            <h2 className='font-display text-3xl text-charcoal-900 sm:text-4xl'>
              {selectedCollection}
            </h2>
          </div>

          <div
            data-testid='gallery-results'
            className='rounded-[2rem] border border-white/80 bg-white/72 p-4 shadow-[0_28px_70px_-48px_rgba(46,33,13,0.38)] backdrop-blur-sm sm:p-6'
          >
            <div className='overflow-hidden lg:h-[calc(100vh-18rem)] lg:min-h-[32rem] lg:overflow-y-auto lg:pr-2 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-gold-100/40 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gold-400/50 hover:[&::-webkit-scrollbar-thumb]:bg-gold-500/70'>
              <GalleryGrid
                photos={displayedItems}
                isLoading={isLoading}
                viewMode={viewMode}
                selectedCollection={selectedCollection}
                collectionSwitchDirection={collectionSwitchDirection}
                hasMore={hasMore}
                isLoadingMore={isLoadingMore}
                observerRef={observerRef}
                selectMode={selectMode}
                selectedIds={selection.selectedIds}
                onPhotoClick={(_, index) => {
                  const photo = displayedItems[index]
                  if (photo) openLightbox(photo.id)
                }}
                onToggleSelect={handleTogglePhotoSelection}
                onLoadMore={loadMore}
                emptyStateTitle={emptyStateTitle}
                emptyStateBody={emptyStateBody}
                onClearFilters={clearAllFilters}
              />
            </div>
          </div>
        </div>
      </section>

      <GalleryLightboxSlot
        requestedPhotoId={requestedPhotoId}
        onOpen={openLightbox}
        photos={viewerPhotosWithEngagement}
        isOpen={lightboxIndex >= 0}
        initialIndex={lightboxIndex < 0 ? 0 : lightboxIndex}
        onClose={closeLightbox}
        onPhotoChange={setEngagementPhotoId}
        engagement={lightboxEngagement}
        onDownload={photoId => void downloads.handleDownload(photoId)}
        onShare={handleSharePhoto}
        isDownloading={downloads.downloadingId !== null}
      />
      {lightboxPhotoId && (
        <span data-testid='gallery-lightbox-request' className='sr-only'>
          {lightboxPhotoId}
        </span>
      )}

      <DownloadQueuePanel
        queue={selection.queue}
        isPanelOpen={isQueuePanelOpen}
        isDownloading={downloads.isDownloadingPack}
        onTogglePanel={() => setQueuePanelOpen(true)}
        onClosePanel={() => setQueuePanelOpen(false)}
        onRemove={selection.remove}
        onClearQueue={handleClearQueue}
        onDownloadAll={() => void handleDownloadPack()}
      />
      <ProgressModal
        isOpen={downloads.isDownloadingPack}
        progress={downloads.progress}
        status={downloads.progressStatus}
      />

      <div role='status' aria-live='polite' className='sr-only'>
        {toasts.map(toast => (
          <p key={toast.id}>{toast.message}</p>
        ))}
      </div>
    </div>
  )
}

export default GalleryPage

// Re-export the selection type surface so callers (router/Lead wiring) have a
// single import site for the page contract.
export type { GalleryPhoto, GalleryPhotosSource }
