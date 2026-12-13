import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { NotFoundPage } from '@/features/not-found/NotFoundPage'
import { routeComponents } from './route-loaders'
import { GalleryRouteLazy } from './routes/gallery-route-lazy'
import { GuestShareRouteLazy } from './routes/guest-share-lazy'
import { RootLayout } from './shell/RootLayout'

/**
 * Route-level code splitting keeps the initial payload at shell size
 * (QUALITY_BAR: initial JS <=180 KB gz). Only the shell and 404 are eager; every
 * feature page AND its data adapter/service wiring lives in a lazy chunk.
 *
 * Nine routes come from `route-loaders`, not `React.lazy`. That module exists to
 * fix a measured defect: `React.lazy` suspends on its first render even when the
 * module is already cached, so the shell paints the fallback for a frame and a
 * tall route pushes the footer down (CLS 0.64-1.03). `main.tsx` calls
 * `preloadInitialRoute()` before the first render, and a `route-loaders`
 * component only throws while its module is genuinely not loaded - so the
 * initial route paints at its real height.
 *
 * This router used to preload the modules and then still render every route
 * through `React.lazy`, which kept the suspension frame anyway and left
 * `routeComponents` referenced only inside its own module.
 *
 * `/gallery` and `/guest/$token` take props, which the prop-less
 * `routeComponents` entries cannot supply, so they keep a `React.lazy` wrapper
 * in their own modules. That also means this file exports only the router.
 */

/**
 * Bridge from `route-loaders`' prop-less component type to TanStack's `component`
 * option type. Both render with no props at runtime; only the declared prop type
 * differs, so the cast is contained here rather than repeated at nine call sites.
 */
const route = (component: ComponentType<Record<string, never>>): never => component as never

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: route(routeComponents.home.component),
})

const filmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/film',
  component: route(routeComponents.film.component),
})

const galleryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/gallery',
  component: function GalleryRouteComponent() {
    const search = galleryRoute.useSearch()
    return <GalleryRouteLazy rawSearch={search} />
  },
})

const uploadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/upload',
  component: route(routeComponents.upload.component),
})

const guestbookRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/guestbook',
  component: route(routeComponents.guestbook.component),
})

const guestPhotosRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/guest-photos',
  component: route(routeComponents.guestPhotos.component),
})

const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/activity',
  component: route(routeComponents.activity.component),
})

const adminLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/login',
  component: route(routeComponents.adminLogin.component),
})

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  component: route(routeComponents.admin.component),
})

const adminSplatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/$',
  component: route(routeComponents.admin.component),
})

const guestTokenRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/guest/$token',
  component: function GuestTokenRoute() {
    const { token } = guestTokenRoute.useParams()
    return <GuestShareRouteLazy token={token} />
  },
})

const printRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/print',
  component: route(routeComponents.print.component),
})

const routeTree = rootRoute.addChildren([
  homeRoute,
  filmRoute,
  galleryRoute,
  uploadRoute,
  guestbookRoute,
  guestPhotosRoute,
  activityRoute,
  adminLoginRoute,
  adminRoute,
  adminSplatRoute,
  guestTokenRoute,
  printRoute,
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
