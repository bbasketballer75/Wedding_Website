import { useCallback, useState } from 'react'
import {
  buildSelectionShareUrl,
  planBatchDownload,
  type BatchDownloadPlan,
  type QueuedPhoto,
} from './data'
import { downloadQueuedPhoto, executeBatchDownload } from './downloadExecutor'

export type GalleryToastKind = 'success' | 'warning' | 'error'

export interface GalleryDownloadsOptions {
  queue: QueuedPhoto[]
  /** Injectable for tests; defaults to the browser origin. */
  origin?: string
  addToast: (message: string, kind?: GalleryToastKind) => void
  /**
   * Resolve a photo id to a downloadable entry. The lightbox can download a
   * photo that is not in the selection queue, so the hook cannot rely on
   * `queue` alone. Defaults to searching `queue`.
   */
  resolvePhoto?: (photoId: string) => QueuedPhoto | undefined
}

export interface GalleryDownloadsResult {
  downloadingId: string | null
  isDownloadingPack: boolean
  progress: number
  progressStatus: string
  batchPlan: BatchDownloadPlan | null
  handleDownload: (photoId: string) => Promise<void>
  handleDownloadPack: () => Promise<BatchDownloadPlan | null>
  handleShareSelection: () => string | null
}

/**
 * Port of the frozen `useGalleryDownloads`: single-photo download state, batch
 * download plan/state and the clipboard share link.
 *
 * Unlike the Wave-5 port, every path here delivers real bytes: the client ZIP
 * (<=20) and the `download-pack` server function (21-50) both produce a file,
 * and a single download saves the photo instead of resolving a no-op promise.
 */
export function useGalleryDownloads({
  queue,
  origin,
  addToast,
  resolvePhoto,
}: GalleryDownloadsOptions): GalleryDownloadsResult {
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [isDownloadingPack, setIsDownloadingPack] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressStatus, setProgressStatus] = useState('')
  const [batchPlan, setBatchPlan] = useState<BatchDownloadPlan | null>(null)

  const findPhoto = useCallback(
    (photoId: string): QueuedPhoto | undefined =>
      resolvePhoto?.(photoId) ?? queue.find(entry => entry.id === photoId),
    [queue, resolvePhoto]
  )

  const handleDownload = useCallback(
    async (photoId: string) => {
      const photo = findPhoto(photoId)
      if (!photo) {
        addToast('That photo is no longer available to download.', 'error')
        return
      }
      setDownloadingId(photoId)
      try {
        await downloadQueuedPhoto(photo)
      } catch {
        addToast('That photo could not be downloaded. Please try again.', 'error')
      } finally {
        setDownloadingId(null)
      }
    },
    [addToast, findPhoto]
  )

  const handleDownloadPack = useCallback(async (): Promise<BatchDownloadPlan | null> => {
    const plan = planBatchDownload(queue.map(entry => entry.id))
    setBatchPlan(plan)
    if (plan.strategy === 'none') {
      addToast('Select between 1 and 50 photos to download.', 'warning')
      return plan
    }
    setIsDownloadingPack(true)
    setProgress(0)
    setProgressStatus('Initializing downloads...')
    try {
      const result = await executeBatchDownload({
        plan,
        photos: queue,
        onProgress: (nextProgress, status) => {
          setProgress(nextProgress)
          setProgressStatus(status)
        },
      })
      if (result.failed > 0) {
        addToast(
          `Downloaded ${result.delivered} photo${result.delivered === 1 ? '' : 's'}; ${result.failed} could not be fetched.`,
          'warning'
        )
      } else {
        addToast(`Downloaded ${result.delivered} photos.`, 'success')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Download failed'
      setProgressStatus(message)
      addToast(message, 'error')
    } finally {
      setIsDownloadingPack(false)
    }
    return plan
  }, [addToast, queue])

  const handleShareSelection = useCallback((): string | null => {
    if (queue.length === 0) return null
    const shareOrigin = origin ?? window.location.origin
    const url = buildSelectionShareUrl(
      shareOrigin,
      queue.map(entry => entry.id)
    )
    void navigator.clipboard?.writeText(url)
    addToast('Share link copied to clipboard', 'success')
    return url
  }, [addToast, origin, queue])

  return {
    downloadingId,
    isDownloadingPack,
    progress,
    progressStatus,
    batchPlan,
    handleDownload,
    handleDownloadPack,
    handleShareSelection,
  }
}
