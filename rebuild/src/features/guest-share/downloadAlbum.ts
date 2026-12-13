/**
 * Download a guest's own album from `/guest/:token` as a ZIP.
 *
 * Reuses the shared ZIP writer and fetch helpers, so a guest can take their
 * photos home in one click instead of opening each one in the lightbox.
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
import type { GuestSharePhoto } from './types'

export const GUEST_ALBUM_ARCHIVE_NAME = 'theporadas-guest-album.zip'

const FETCH_CONCURRENCY = 4

export interface AlbumDownloadResult {
  delivered: number
  failed: number
}

/** `NN-caption.ext`, falling back to `photo-NN.ext`. */
export function albumEntryName(photo: GuestSharePhoto, index: number): string {
  const position = String(index + 1).padStart(2, '0')
  const extension = extensionFromUrl(photo.url)
  const caption = photo.caption ? sanitizeFileName(photo.caption) : ''
  return caption ? `${position}-${caption}.${extension}` : `photo-${position}.${extension}`
}

/**
 * Fetch every album photo and save one ZIP. Rejects only when nothing could be
 * delivered; a partial failure still saves the photos that downloaded.
 */
export async function downloadGuestAlbum(
  photos: readonly GuestSharePhoto[],
  options: { onProgress?: (percent: number, status: string) => void; signal?: AbortSignal } = {}
): Promise<AlbumDownloadResult> {
  if (photos.length === 0) throw new Error('This album has no photos to download.')
  const { onProgress, signal } = options
  const total = photos.length
  onProgress?.(0, `Preparing ${total} photo${total === 1 ? '' : 's'}...`)

  const { results, failures } = await mapWithProgress(
    photos,
    async (photo, index) => {
      const bytes = await fetchBinary(photo.url, signal)
      return { name: albumEntryName(photo, index), data: bytes } satisfies ZipEntry
    },
    {
      concurrency: FETCH_CONCURRENCY,
      ...(signal ? { signal } : {}),
      onProgress: ({ completed }) => {
        onProgress?.(
          Math.round((completed / total) * 90),
          `Downloading photos (${completed}/${total})...`
        )
      },
    }
  )

  if (results.length === 0) {
    throw new Error('None of these photos could be downloaded. Please try again.')
  }

  onProgress?.(92, 'Building your ZIP file...')
  triggerBytesDownload(
    createZipArchive(results.map(result => result.value)),
    GUEST_ALBUM_ARCHIVE_NAME
  )
  onProgress?.(100, `Downloaded ${results.length} photo${results.length === 1 ? '' : 's'}.`)
  return { delivered: results.length, failed: failures.length }
}

/** Download one album photo from the lightbox toolbar. */
export async function downloadAlbumPhoto(
  photo: GuestSharePhoto,
  signal?: AbortSignal
): Promise<'bytes' | 'link'> {
  const filename = `${sanitizeFileName(photo.caption, 'theporadas-photo')}.${extensionFromUrl(photo.url)}`
  return downloadSingleFile({ url: photo.url, filename, ...(signal ? { signal } : {}) })
}
