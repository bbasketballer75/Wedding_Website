/**
 * Real batch/single download execution for the gallery.
 *
 * Replaces the Wave-5 `runBatchDownloadStub`, which drove a progress bar to
 * 100% and then wrote no bytes at all — the production gallery told guests a
 * download had succeeded and delivered nothing.
 *
 * Every valid batch (1-50 photos) is zipped in the browser. The earlier
 * 21-50 `download-pack` Netlify function could never work: synchronous
 * functions cap the response at 6 MiB, while a real 21-photo ZIP is >14 MB
 * (and base64 makes it larger still).
 */
import {
  downloadSingleFile,
  extensionFromUrl,
  fetchBinary,
  mapWithProgress,
  sanitizeFileName,
  triggerBytesDownload,
} from '@/shared/lib/download'
import { createZipArchive, type ZipEntry } from '@/shared/lib/zip'
import type { BatchDownloadPlan, QueuedPhoto } from './data'

/** Archive filename shown to the guest for every batch size. */
export const BATCH_ARCHIVE_NAME = 'theporadas-photos.zip'

/** Bytes are fetched a few at a time so a large pack does not stall the UI. */
const FETCH_CONCURRENCY = 4

export interface BatchDownloadOptions {
  plan: BatchDownloadPlan
  photos: readonly QueuedPhoto[]
  onProgress?: (progress: number, status: string) => void
  signal?: AbortSignal
}

export interface BatchDownloadResult {
  /** Photos that made it into the archive. */
  delivered: number
  /** Photos that could not be fetched (the rest are still delivered). */
  failed: number
}

/** Frozen server naming: `NN-caption-slug.ext`, falling back to `photo-NN.ext`. */
export function archiveEntryName(photo: QueuedPhoto, index: number): string {
  const position = String(index + 1).padStart(2, '0')
  const extension = extensionFromUrl(photo.downloadUrl ?? photo.url)
  const caption = photo.caption ? sanitizeFileName(photo.caption) : ''
  return caption ? `${position}-${caption}.${extension}` : `photo-${position}.${extension}`
}

function completionMessage(result: BatchDownloadResult): string {
  const noun = result.delivered === 1 ? 'photo' : 'photos'
  if (result.failed > 0) {
    return `Downloaded ${result.delivered} ${noun}; ${result.failed} could not be fetched.`
  }
  return `Downloaded ${result.delivered} ${noun}.`
}

async function runClientZip(options: BatchDownloadOptions): Promise<BatchDownloadResult> {
  const { photos, onProgress, signal } = options
  const total = photos.length
  onProgress?.(0, `Preparing ${total} photo${total === 1 ? '' : 's'}...`)

  const { results, failures } = await mapWithProgress(
    photos,
    async (photo, index) => {
      const bytes = await fetchBinary(photo.downloadUrl ?? photo.url, signal)
      return { name: archiveEntryName(photo, index), data: bytes } satisfies ZipEntry
    },
    {
      concurrency: FETCH_CONCURRENCY,
      ...(signal ? { signal } : {}),
      onProgress: ({ completed }) => {
        const percent = total === 0 ? 100 : Math.round((completed / total) * 90)
        onProgress?.(percent, `Downloading photos (${completed}/${total})...`)
      },
    }
  )

  if (results.length === 0) {
    throw new Error(
      failures.length > 0
        ? 'None of the selected photos could be downloaded. Please try again.'
        : 'No photos were selected.'
    )
  }

  onProgress?.(92, 'Building your ZIP file...')
  const archive = createZipArchive(results.map(result => result.value))
  triggerBytesDownload(archive, BATCH_ARCHIVE_NAME)

  const result: BatchDownloadResult = { delivered: results.length, failed: failures.length }
  onProgress?.(100, completionMessage(result))
  return result
}

/**
 * Execute a batch download plan. Rejects only when nothing could be delivered;
 * a partial failure still saves the photos that did download.
 */
export async function executeBatchDownload(
  options: BatchDownloadOptions
): Promise<BatchDownloadResult> {
  if (options.plan.strategy !== 'client-zip' || options.photos.length === 0) {
    throw new Error('Select between 1 and 50 photos to download.')
  }
  return runClientZip(options)
}

/** Download a single photo, preferring its dedicated download URL. */
export async function downloadQueuedPhoto(
  photo: QueuedPhoto,
  signal?: AbortSignal
): Promise<'bytes' | 'link'> {
  const url = photo.downloadUrl ?? photo.url
  const filename = `${sanitizeFileName(photo.caption, 'theporadas-photo')}.${extensionFromUrl(url)}`
  return downloadSingleFile({ url, filename, ...(signal ? { signal } : {}) })
}
