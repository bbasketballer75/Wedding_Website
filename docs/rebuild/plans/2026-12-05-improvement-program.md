# Improvement Program — 2026-12-05

Branch: `improvement/2026-12-05` (from `main`). Local commits only; **no push, no deploy**.

## 0. Context and owner decisions

The greenfield rebuild (`rebuild/`) is the live production app: cutover executed 2026-11-10, and
`www.theporadas.com` is served from `rebuild/dist` with base directory `rebuild`. The legacy app
(`src/`) is no longer deployed; its rollback path is an immutable Netlify deploy
(`6add764deeb33d037b6cf092`), not the repository, so repository edits to `src/` cannot break rollback.

Owner decisions recorded for this program (2026-12-05):

| # | Decision |
|---|---|
| OD-A | Improve `rebuild/` **and** unfreeze legacy `src/`; the legacy-freeze gate is knowingly retired. |
| OD-B | Full sweep: defects, accessibility, media, performance, DX — **plus new guest-facing features**. |
| OD-C | Verify with gates **and** Playwright e2e **and** screenshots. |
| OD-D | Branch + local commits; no push, no deploy. |

Because OD-A retires the freeze, `tools/check-legacy-freeze.mjs` is intentionally no longer a
passing gate. WS-6 converts it from a blocking check into a non-blocking drift report so CI does not
go permanently red on a decision the owner made deliberately.

### Verified baseline (before any edit)

| Gate | Result |
|---|---|
| `rebuild` `npm run typecheck` (TS 7) | exit 0 |
| `rebuild` `npm run lint` | exit 0 — 0 errors, 11 `react-refresh` warnings |
| `rebuild` `npm run test:run` | 127 files passed, 1 skipped; **1080 passed / 9 skipped** |
| `rebuild` `npm run build` | exit 0, 2919 modules |
| `node tools/check-legacy-freeze.mjs` | intact (pre-OD-A) |
| Working tree | clean |

## 1. Findings that drive the plan (evidence, not inference)

### F1 — Gallery downloads are a dead feature in production (P0)

- `rebuild/src/features/gallery/useGalleryDownloads.ts:53` — `handleDownload` is
  `await Promise.resolve()`: **no bytes are ever fetched or saved**.
- `rebuild/src/features/gallery/data.ts:336` — `runBatchDownloadStub` drives a progress bar to
  100% and then reports *"Download packaging is wired in a later wave (no bytes written in Wave 5)"*.
  The batch UI therefore tells the guest the download succeeded and delivers nothing.
- `rebuild/src/features/gallery/GalleryLightboxSlot.tsx` never passes `onDownload`, while
  `PhotoLightbox.tsx:500` calls `onDownload?.(currentPhoto.id)` — the lightbox **Download photo**
  button is inert.
- `rebuild/netlify.toml` declares no functions directory and `rebuild/netlify/` does not exist, so
  the `server-pack` strategy's `/.netlify/functions/download-pack` endpoint **404s in production**.
  (`/` upload is unaffected: it uses the Supabase edge function `guest-upload-url`.)

### F2 — The media pipeline is delivered but entirely unconsumed (P0 for performance)

- `rebuild/src/shared/media/media-manifest.json` is `{"images": {}}` — so `OptimizedImage` can
  never emit a responsive `<picture>`; every archive image ships as a 50 MiB original set.
- Measured headroom from `docs/rebuild/MEDIA_OPTIMIZATION.md`: Phase-1 served bytes
  **44.32 MiB → 0.86 MiB AVIF (−98.1%)**; `/` hero LCP image **239.9 KiB → 9.7 KiB**;
  `/film` poster **2.02 MiB → 38.6 KiB**.
- Two pipeline defects block generation and must be fixed first: **D1** deterministic slug collisions
  (`couple/austin.png` vs `couple/austin.webp` — 48 of 582 derivatives overwritten) and **D2**
  JPEG fallback flattening 22 alpha cut-outs to black (28.9–31.0% of pixels wrong on light surfaces).

### F3 — Three inherited visual/accessibility defects are still live (P0 for a11y)

- **R25** `rebuild/src/app/styles/global.css:212` applies unlayered `font-family: 'Inter', sans-serif`
  to `body`; Inter is never loaded, so body copy renders in the system sans-serif fallback instead
  of the design's Instrument Sans (`tokens.css:90`).
- **R27** `NotFoundPage.tsx` hard-codes `bg-cream-50` + `text-charcoal-*` while the dark palette is
  applied — axe reports 5 serious `color-contrast` violations on the dark 404.
- **R28** `PrintPage.tsx:233` uses `bg-gold-500 text-white`, below WCAG AA for normal text.

### F4 — Code health: production ships with stale scaffolding (P1)

- ~35 `TODO(Wave3)` markers describe work that is already done ("the Lead swaps this boundary"),
  because the app-layer adapters (`app/routes/*-api.ts`) were wired and the feature stubs left behind.
- `features/*/data.ts` default to **fixture** APIs when no `api` prop is injected
  (`useGuestbookFeed`, `useActivityFeed`, `useGuestPhotosData`, `useGalleryPhotos`). Today every
  route injects a real adapter, but a future route that forgets would silently serve fake data on a
  live site with no error.
- `features/guest-photos/media.ts` re-implements `getMediaPath` instead of using
  `shared/data/media.ts` — two copies of the frozen URL contract, free to drift.
- `router.tsx` emits 11 `react-refresh/only-export-components` warnings.

### F5 — Verification blind spot (P1)

The parity harness served the rebuild preview with `--fallback-dir public`, which masked the
cutover's missing-image incident. Visual baselines for the nightly production suite are seeded from
the live site, so a deliberate visual change (F3) will invalidate them and must be re-baselined
deliberately rather than silently.

## 2. Workstreams

Each workstream ends with the gates green and its own commits. Order is by user-visible value and
by dependency: WS-1 and WS-2 are independent; WS-3 depends on nothing but is the longest; WS-4
depends on WS-1's download core.

### WS-1 — Make photo downloads real (P0, user-visible)

1. **Zero-dependency ZIP writer** (`rebuild/src/shared/lib/zip.ts`): store-only (method 0) ZIP with
   CRC-32, local headers, central directory and EOCD. Archive photos are already compressed
   (JPEG/WebP/AVIF), so DEFLATE buys almost nothing and a dependency-free writer stays inside the
   QUALITY_BAR dependency policy. Unit-tested against a real unzip (`jszip` is a **dev-only** test
   oracle, never shipped) plus a structural test.
2. **Real download executor** replacing `runBatchDownloadStub`:
   - `client-zip` (≤20): fetch each queued photo, add to the ZIP, stream progress, trigger a Blob
     download; partial failures are reported, never silently dropped.
   - `server-pack` (21–50): `rebuild/netlify/functions/download-pack.ts` (port of the frozen
     contract, Supabase anon read + ZIP response) plus a `[functions]` block in
     `rebuild/netlify.toml`.
   - `none`: unchanged validation copy.
3. **Single-photo download** in `handleDownload`: fetch → Blob → anchor download, with a
   direct-link fallback when the fetch is blocked by CORS.
4. **Wire the lightbox**: pass `onDownload` from `GalleryLightboxSlot` (and the guest-share
   lightbox slot) so the toolbar button works.
5. Tests: ZIP structure + round-trip, executor progress/partial-failure, single download, wiring.

### WS-2 — Accessibility and typography defects (P0)

1. **R25**: delete the unlayered `Inter` body override so `--font-body` (Instrument Sans, already
   bundled) actually applies. Document the visual delta; re-baseline visual snapshots deliberately.
2. **R27**: make the 404 theme-aware (surface/text tokens instead of hard-coded cream/charcoal) so
   dark-theme contrast passes; keep copy and layout identical.
3. **R28**: give the print primary button an AA-compliant gold treatment.
4. Extend axe coverage to `/people` (404), `/print` and `/guestbook` in both themes; assert zero
   serious/critical.

### WS-3 — Media pipeline: fix, generate, adopt (P0 for performance)

1. **D1**: make derivative slugs collision-proof (append the source extension) + regression test
   proving `austin.png` and `austin.webp` produce distinct derivatives.
2. **D2**: skip JPEG derivatives for non-opaque sources and keep the original as the `<img>` fallback.
3. Wire **build-time generation** into `build:prod` (`media:generate` scoped to Phase 1) so the
   deploy produces derivatives without committing ~25 MiB of binaries; keep `media:check` as the
   drift gate.
4. **Adopt `OptimizedImage`** on the hero poster, film poster and party/parents portraits with the
   original path preserved as `<img src>` (DOM-stable, alpha-safe fallback), `priority` on LCP.
5. Add immutable long-cache headers for `/images/optimized/*` in `rebuild/netlify.toml`.
6. Verify: generate locally, `media:check`, bundle budget, screenshots of `/`, `/film`,
   `/gallery` at desktop + mobile, and a measured before/after byte delta.

### WS-4 — New guest-facing features

1. **Slideshow mode** in the gallery lightbox: auto-advance with play/pause, a visible interval
   control, keyboard start/stop, automatic pause on interaction and on
   `prefers-reduced-motion`, and clean teardown. Works from the gallery toolbar and the lightbox.
2. **Download-all on guest share albums** (`/guest/:token`) built on the WS-1 ZIP core, so a guest
   can take home their own album.
3. **Native share with the image attached**: use `navigator.share({ files })` where supported and
   fall back to the existing clipboard link, so mobile guests share a real photo instead of a URL.

Each feature ships with unit tests and an e2e/screenshot check; none resurrects a retired feature
(OD-4: music/quiz/map/sort/timeline stay retired; OD-5: `/people` stays a 404).

### WS-5 — Code health and DX (P1)

1. Replace the ~35 stale `TODO(Wave3)` markers with accurate status notes.
2. Make the fixture fallbacks **fail loud** in production: when no `api` is injected and the app is
   not in a test/parity sandbox, throw instead of silently serving fixtures.
3. De-duplicate `getMediaPath` (`features/guest-photos/media.ts` → `shared/data/media.ts`).
4. Clear the 11 `react-refresh` warnings in `app/router.tsx`.

### WS-6 — Legacy modernization (owner-unfrozen, bounded)

Legacy is not deployed, so this is a maintenance/retirement-readiness pass, not a feature port:

1. Convert `tools/check-legacy-freeze.mjs` into a **non-blocking drift report** with the OD-A
   decision recorded, so `rebuild.yml` does not fail on an owner-authorized change.
2. Run the legacy gates, record the baseline, and fix genuine breakage only.
3. Write `docs/rebuild/LEGACY_RETIREMENT.md`: what is still referenced (rollback deploy, parity
   oracle, cutover docs), what can be archived after the 30-day window (~2026-12-10), and the
   exact deletion checklist. **No deletions in this program.**

### WS-7 — Verification (continuous, plus a final pass)

- After every workstream: `typecheck`, `lint`, `test:run`, `build` in `rebuild/`.
- Playwright e2e (`npm run test:e2e`) on the production build.
- Screenshots at desktop **and** mobile for every changed route; read the images and confirm the
  change looks right (F5: baselines are re-seeded deliberately, never silently).
- Bundle budget (`npm run perf:budgets`) and media drift (`npm run media:check`).
- `npm run build:prod` + `build:seo:check` as the release-shape check.

### WS-8 — Documentation and delivery

- This plan; `docs/rebuild/DECISIONS_2026-12-05.md` (OD-A…OD-D + deferred items);
  `docs/rebuild/checkpoints/2026-12-05-improvement-program.md` (evidence: commands + results).
- Conventional commits per workstream on `improvement/2026-12-05`. No push.

## 3. Explicitly out of scope

- **No production writes**: no Supabase data changes, no Netlify deploy, no R2, no DNS.
- **No credential work**: temporary R2 tokens, PAT rotation, admin password resets and dropping the
  old project's wedding tables stay owner actions (they need credentials this session must not use).
- **No deletion of legacy code**, no media re-encoding of the frozen `public/` tree.
- **No resurrection** of retired features; `/people` stays a 404.
- **No dependency additions to the runtime bundle** beyond what WS-1's zero-dep ZIP writer avoids.

## 4. Risks

| Risk | Mitigation |
|---|---|
| Visual changes invalidate seeded baselines | Re-baseline deliberately per route, with before/after screenshots reviewed |
| Media generation changes bytes → visual drift | Keep the original as `<img src>`; verify with screenshots + `media:check` |
| Netlify function addition is deploy-affecting | Code + config only; no deploy in this program; documented in the checkpoint |
| Legacy unfreeze breaks `rebuild.yml` | WS-6 converts the freeze check to a non-blocking report in the same commit series |
| Scope is large | Workstreams are independently shippable; each ends green and committed |
