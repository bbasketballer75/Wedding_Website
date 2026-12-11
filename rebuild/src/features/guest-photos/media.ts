/**
 * Media-path helper for public media URLs.
 *
 * This used to be a full local copy of the frozen `getMediaPath` contract,
 * which duplicated `shared/data/media` and was free to drift from it. The
 * shared resolver is now the single implementation; this module only keeps the
 * feature-local import site stable.
 */
import { mediaPaths } from '@/shared/data/media'

/** Frozen `getMediaPath`: prefix offloaded media with the CDN base (or dev proxy). */
export const getMediaPath = mediaPaths.getMediaPath
