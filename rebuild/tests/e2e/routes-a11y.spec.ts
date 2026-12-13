import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Route-wide accessibility gate.
 *
 * `shell-a11y.spec.ts` only ever scanned the 404 shell at `/people`, which is
 * how a real defect shipped: `/film` and `/gallery` hard-code a cream surface,
 * so on the default dark theme the fixed header's light nav labels sat on a
 * cream page and were effectively unreadable. Nothing caught it because no
 * public route was scanned.
 *
 * This spec scans every public route in both themes at both viewports and
 * requires zero axe violations of any impact.
 *
 * `/print` is light-only in the route contract, so it is scanned in light only.
 */

interface RouteEntry {
  path: string
  name: string
  /** `/print` is light-only in the route contract. */
  lightOnly?: boolean
}

const ROUTES: readonly RouteEntry[] = [
  { path: '/', name: 'home' },
  { path: '/film', name: 'film' },
  { path: '/gallery', name: 'gallery' },
  { path: '/guestbook', name: 'guestbook' },
  { path: '/upload', name: 'upload' },
  { path: '/print', name: 'print', lightOnly: true },
  { path: '/people', name: 'not-found' },
]

const VIEWPORTS = [
  { label: 'desktop', width: 1440, height: 900 },
  { label: 'mobile', width: 390, height: 844 },
] as const

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' })

async function gotoRoute(page: Page, path: string, theme: 'dark' | 'light') {
  await page.addInitScript(selected => {
    window.localStorage.setItem(
      'ui-store',
      JSON.stringify({ state: { currentTheme: selected }, version: 0 })
    )
  }, theme)

  await page.goto(path, { waitUntil: 'load' })
  // Route chunks are lazy: scanning on `load` alone reads the Suspense fallback,
  // not the page, which produced false `page-has-heading-one` failures on routes
  // that do render an h1 once mounted.
  //
  // Waiting for real content is deterministic; `networkidle` is not, because the
  // app holds persistent connections (Supabase realtime, video streaming) and
  // never goes idle, so every test burned its full timeout.
  await page
    .waitForFunction(
      () => (document.querySelector('main')?.textContent?.trim().length ?? 0) > 120,
      undefined,
      { timeout: 15_000 }
    )
    .catch(() => undefined)
  await page.evaluate(() => document.fonts.ready)
  // Walk the page so lazy content mounts and scroll-linked animations reach
  // their resting state. The timeline cards fade from opacity 0.3 to 1 as they
  // enter the viewport, so scanning without scrolling measures half-faded
  // cards and reports contrast failures no visitor ever sees.
  await page.evaluate(async () => {
    const step = 600
    const height = document.body.scrollHeight
    for (let y = 0; y < height; y += step) {
      window.scrollTo(0, y)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }
    window.scrollTo(0, height)
  })
  // axe must not measure a half-transparent frame: it blends foreground and
  // background and reports impossible pairs. Framer Motion drives inline
  // `opacity` from JS, which `document.getAnimations()` cannot see, so both
  // have to settle.
  await page
    .waitForFunction(
      () => {
        const inline = [...document.querySelectorAll<HTMLElement>('[style*="opacity"]')]
        const inlineSettled = inline.every(
          element => Number.parseFloat(window.getComputedStyle(element).opacity) >= 0.999
        )
        const cssSettled = document.getAnimations().every(animation => {
          const timing = animation.effect?.getComputedTiming()
          if (timing?.iterations === Number.POSITIVE_INFINITY) return true
          return animation.playState === 'finished' || animation.playState === 'idle'
        })
        return inlineSettled && cssSettled
      },
      undefined,
      { timeout: 15_000 }
    )
    .catch(() => undefined)

  // Collapse CSS transitions and animations so axe never samples a colour
  // mid-transition. Without this the eyebrow chip and the primary CTA were
  // measured while `transition-all` was still blending, reporting 3.72:1 and
  // 4.47:1 for pairs that are 8.8:1 and 9:1 once settled.
  await page.addStyleTag({
    content:
      '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }',
  })
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.label} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    for (const route of ROUTES) {
      for (const theme of ['dark', 'light'] as const) {
        if (route.lightOnly === true && theme === 'dark') continue

        test(`${route.name} ${theme} has no axe violations`, async ({ page }) => {
          await gotoRoute(page, route.path, theme)

          const results = await new AxeBuilder({ page }).analyze()
          const summary = results.violations.map(
            violation =>
              `${violation.id}:${violation.impact ?? 'none'}:${violation.nodes.length}node(s)`
          )
          expect(
            summary,
            `axe violations on ${route.path} (${theme}, ${viewport.label}): ${summary.join(', ')}`
          ).toEqual([])
        })
      }
    }
  })
}
