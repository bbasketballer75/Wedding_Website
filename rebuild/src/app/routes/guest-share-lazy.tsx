/**
 * Lazy wrapper for `/guest/$token`, which needs a `token` prop.
 *
 * See `./gallery-route-lazy` for why this lives in its own module.
 */
import { lazy } from 'react'

export const GuestShareRouteLazy = lazy(() =>
  import('./guest-share-route').then(module => ({ default: module.GuestShareRoute }))
)
