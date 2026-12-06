# Checkpoint — 2026-12-05 improvement program

Branch `improvement/2026-12-05`. Local commits only. No push, no deploy, no production writes.

## Commits

| Commit | Scope |
|---|---|
| `4acaabc` | `feat(gallery)`: photo downloads deliver real bytes |
| `9d4f840` | `fix(a11y,media)`: revive the dead axe gate, clear R25/R27/R28, repair the media pipeline |
| `79e7096` | `feat(media,guest)`: Phase-1 derivatives, hero adoption, guest album downloads, native share |

## What was broken and is now fixed

### 1. Gallery downloads produced no bytes (production defect)

- `handleDownload` awaited `Promise.resolve()`.
- `runBatchDownloadStub` drove the progress bar to 100% and reported success without writing a file.
- `GalleryLightboxSlot` never passed `onDownload`, so the lightbox Download button was inert.
- `/.netlify/functions/download-pack` **404'd**: the rebuild deploy had no functions directory.

Now: a dependency-free store-only ZIP writer, a real executor for both strategies (client ≤20,
server 21–50), a `download-pack` Netlify function with relative DB media paths normalised to
absolute URLs, and lightbox downloads wired through both gallery and guest-share slots.

### 2. The accessibility gate was dead

Every axe test timed out at 60 s because the shell's entrance animations moved to CSS and the
spec waited for an inline-opacity element. Fixed; the dark-theme exception is gone and the gate is
strict.

### 3. Three inherited visual/a11y defects (R25, R27, R28)

- **R25** — an unlayered `font-family: 'Inter', sans-serif` on `body` won over the layered token,
  and Inter was never loaded. Body copy rendered in the system fallback. Removed.
- **R27** — the 404 hard-coded a cream surface under the dark palette: 5 serious contrast
  violations. Now theme-aware.
- **R28** — the print button overrode the primary variant with `text-white` on gold (2.1:1).
  Override removed; the variant is 9:1.

### 4. The media pipeline could not be used (D1, D2, D5)

- **D1** — `sanitizeSlug` stripped extensions and flattened directories, so `couple/austin.png` and
  `couple/austin.webp` collided and 48 of 582 derivatives overwrote each other.
- **D5** — `expectedDerivativeFiles` resolved on-disk paths from the public URL prefix, so
  `--check` looked one directory too high.
- **D2** — JPEG derivatives flattened alpha cut-outs onto black (28.9–31.0% of pixels over
  threshold). Generation now skips JPEG for alpha sources.

## Evidence

| Check | Command | Result |
|---|---|---|
| Typecheck (TS 7) | `cd rebuild && npx tsc --noEmit` | exit 0 |
| Lint | `cd rebuild && npx eslint .` | 0 errors, 11 pre-existing `react-refresh` warnings |
| Unit tests | `cd rebuild && npx vitest run` | **133 files / 1149 passed, 9 skipped** |
| Media drift | `cd rebuild && node scripts/media-optimize.mjs --check` | `426 derivative files in manifest` — **verdict: OK** |
| Media generation | `node scripts/media-optimize.mjs --generate --json` | 30 images, **426 files, 17.7 MiB, 0 errors** |
| A11y e2e | `npx playwright test tests/e2e/shell-a11y.spec.ts` | **9 passed** — 0 axe violations, desktop + mobile, light + dark |
| Legacy typecheck | `npx tsc --noEmit` (root) | exit 0 |
| Legacy lint | `npm run lint` (root) | exit 0 |
| Legacy freeze | `node tools/check-legacy-freeze.mjs` | **Legacy freeze intact**, exit 0 |

### ZIP writer verified against an external unzip

The generated archive was extracted with Windows `Expand-Archive`: 3 entries, correct byte lengths
(22 / 6 / 18), and the UTF-8 filename `02-unicode-❤.txt` preserved.

### Browser verification (production build, 1440×900 and 390×844)

Hero diagnostics read from the live DOM:

```json
{
  "hasPicture": true,
  "imgSrc": "/images/home/intro-video-poster.png",
  "currentSrc": "http://127.0.0.1:5175/images/optimized/home/intro-video-poster-png-1280.avif",
  "naturalWidth": 1152,
  "bodyFont": "\"Instrument Sans\", system-ui, sans-serif"
}
```

The original stays the `<img src>` (alpha and legacy-browser safe) while the browser loads the
AVIF derivative, and body copy now computes to Instrument Sans.

Screenshots were captured and reviewed for `/`, `/gallery`, `/film`, `/print`, `/people` and
`/guestbook` at desktop and mobile: the hero renders correctly from the derivative, the 404 is
dark-themed with readable contrast, and the print button is dark-on-gold.

## Not done

- Gallery slideshow mode (deferred — see `DECISIONS_2026-12-05.md`).
- Film poster derivative (`<video poster>` cannot do format negotiation).
- Stale `TODO(Wave3)` markers and the 11 `react-refresh` warnings.
- Ops hygiene needing credentials (R2 token revocation, PAT rotation, admin password reset,
  dropping the old project's wedding tables).
- **No deploy.** The `download-pack` function and the `[functions]` block in
  `rebuild/netlify.toml` are code and config only; they take effect on the next deploy.
