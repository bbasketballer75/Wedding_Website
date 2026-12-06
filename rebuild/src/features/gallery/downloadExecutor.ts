/**
 * Real batch/single download execution for the gallery.
 *
 * Replaces the Wave-5 `runBatchDownloadStub`, which drove a progress bar to
 * 100% and then wrote no bytes at all — the production gallery told guests a
 * download had succeeded and delivered nothing.
 *
 * Strategy split is unchanged (frozen contract): <=20 photos are zipped in the
 * browser, 21-50 are packed by the `download-pack` server function.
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

/** Frozen server-pack response name. */
export const BATCH_ARCHIVE_NAME = 'theporadas-photos.zip'

/** Bytes are fetched a few at a time so a 20-photo pack does not stall the UI. */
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

  onProgress?.(100, `Downloaded ${results.length} photo${results.length === 1 ? '' : 's'}.`)
  return { delivered: results.length, failed: failures.length }
}

async function runServerPack(options: BatchDownloadOptions): Promise<BatchDownloadResult> {
  const { plan, photos, onProgress, signal } = options
  if (!plan.endpoint) throw new Error('The batch download service is unavailable.')

  onProgress?.(5, `Requesting ${photos.length} photos from the archive server...`)
  try {
    const response = await fetch(plan.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photoIds: photos.map(photo => photo.id) }),
      ...(signal ? { signal } : {}),
    })

    if (!response.ok) throw new Error(`status ${response.status}`)

    onProgress?.(85, 'Saving your ZIP file...')
    const bytes = new Uint8Array(await response.arrayBuffer())
    triggerBytesDownload(bytes, BATCH_ARCHIVE_NAME)
    onProgress?.(100, `Downloaded ${photos.length} photos.`)
    return { delivered: photos.length, failed: 0 }
  } catch {
    // The server function only exists once it is deployed. Until then this
    // endpoint 404s, and a guest selecting 21-50 photos would be stranded by
    // a deploy-ordering dependency they cannot see. Falling back to an
    // in-browser ZIP removes that trap entirely: 50 photos is a few MB of
    // memory, and the function stays a server-side optimisation rather than a
    // hard requirement.
    onProgress?.(10, 'Archive server unavailable — packaging in your browser instead...')
    return runClientZip(options)
  }
}

/**
 * Execute a batch download plan. Rejects only when nothing could be delivered;
 * a partial failure still saves the photos that did download.
 */
export async function executeBatchDownload(
  options: BatchDownloadOptions
): Promise<BatchDownloadResult> {
  const { plan } = options
  if (plan.strategy === 'none') {
    throw new Error('Select between 1 and 50 photos to download.')
  }
  if (options.photos.length === 0) {
    throw new Error('Select between 1 and 50 photos to download.')
  }
  return plan.strategy === 'client-zip' ? runClientZip(options) : runServerPack(options)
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
