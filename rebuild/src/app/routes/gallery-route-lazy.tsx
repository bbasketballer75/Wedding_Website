/**
 * Lazy wrapper for `/gallery`, which needs a `rawSearch` prop.
 *
 * `routeComponents` entries are prop-less by design. This module keeps the one
 * prop-taking lazy wrapper out of `router.tsx` so that file exports only the
 * router, which is what `react-refresh/only-export-components` wants.
 */
import { lazy } from 'react'

export const GalleryRouteLazy = lazy(() =>
  import('./gallery-route').then(module => ({ default: module.GalleryRoute }))
)
