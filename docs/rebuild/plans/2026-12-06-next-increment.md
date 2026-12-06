# Next increment — 2026-12-06

Branch `improvement/2026-12-05`. Local commits only; no push, no deploy.

Follows `plans/2026-12-05-improvement-program.md`. That program left four items
undelivered; this increment takes the three that matter most and adds one defect
the program never looked for.

## 1. Portrait derivatives (done)

**Problem.** The program generated 30 derivative sets but only the hero consumed
them, so ~17 MiB of deploy weight bought a single LCP win.

**Change.** `Avatar` renders through `ResponsivePicture`, which covers both
portrait sites: `PersonCard` (couple, parents, bridesmaids, groomsmen) and the
family-tree detail modal.

**Trap avoided.** `Avatar` retries a failed image by appending `?retry=` to
`src`. With a `srcset` present the browser ignores `src`, so that retry
would have silently stopped working. `key={retryToken}` remounts the picture
instead, preserving the frozen behaviour.

**Verified.** 20 `<picture>` elements on `/film`; every portrait loads its
AVIF derivative while keeping the original as `src`. Derivative dimensions
confirmed with sharp (320×320, 320×480, 1280×720).

## 2. Header contrast on theme-blind pages (done)

**Problem.** `/film` and `/gallery` hard-code `bg-cream-50` while the shell
applies the theme. `theme-panel` is `--ui-surface`, which is 7% opaque in dark
mode — so on the **default dark theme** the fixed header's light nav labels sat
on a cream page and were effectively unreadable. Found by screenshot, not by any
gate.

**Change.** A dedicated `.header-panel` surface (near-opaque `--ui-canvas`)
makes header contrast depend only on the theme, never on the page behind it.
`theme-panel` is untouched for the ten other surfaces that use it.

## 3. Route-wide axe gate (in progress)

**Problem.** `shell-a11y.spec.ts` only ever scanned the 404 shell, which is
exactly how defect 2 shipped. No public route was covered.

**Change.** `tests/e2e/routes-a11y.spec.ts` scans `/`, `/film`, `/gallery`,
`/guestbook`, `/upload`, `/print` and `/people` in both themes at desktop and
mobile, requiring zero axe violations of any impact.

**False positive found and fixed.** The first run reported
`page-has-heading-one` on every content route — but `UploadHero`,
`FilmHero`, `GalleryHeader`, `PrintPage` and `GuestPhotosPage` all render an
`<h1>`. The gate was scanning the Suspense fallback before the lazy route chunk
mounted. It now waits for `networkidle` first.

**Known real violations still open:** `/gallery` mobile `color-contrast`
(9 nodes) plus `heading-order` (1 node), and `/guestbook` mobile
`color-contrast` (1 node).

## 4. Fail-loud fixture fallbacks (done)

**Problem.** `useGuestbookFeed`, `useActivityFeed`, `useGuestPhotosData` and
`useGalleryPhotos` fall back to fixture APIs when no boundary is injected.
Every route injects a real adapter today, but a future omission would have
rendered invented guestbook messages on the live archive with no error.

**Change.** `assertLiveDataBoundary` throws outside a test or parity sandbox.

## 5. `download-pack` function test (not started)

**Problem.** `rebuild/netlify/functions/download-pack.ts` ships to production
with no test and was never executed. A bug there breaks every 21–50 photo
download.

**Plan.** Unit-test the pure parts (URL normalisation, safe filenames, extension
parsing) and the handler's validation paths with an injected fetch and Supabase
stub.

## Verification

Every item ends with `tsc` 0, `eslint` 0 errors, the full Vitest suite green,
and `perf:budgets` in strict mode.
