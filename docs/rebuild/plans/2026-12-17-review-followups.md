# Review follow-ups — 2026-12-17

Branch `improvement/2026-12-17-followups`, cut from `main` at `8f5e933`.

PR #386 merged the 2026-12-05 improvement program and the 2026-12-06 increment on
2026-12-13. Its automated review left **nine Copilot findings unresolved at merge**. The
nightly `visual-prod` workflow has failed every night since 2026-12-14. This increment clears
the nine findings, closes a guest-share engagement gap the review did not reach, and records
the visual-baseline state.

## Findings and fixes

| # | Review finding | Fix |
|---|---|---|
| F1 | Likes/comments after in-lightbox navigation still targeted the initially opened photo | `PhotoLightbox` reports the displayed id via `onPhotoChange`; `GalleryPage` loads engagement for that id. `PhotoEngagementView` mutators now take the viewer-supplied `photoId`. |
| F2 | Comment author was discarded and saved as Guest | `submitComment(photoId, { author, content })` carries the trimmed author through to `create_photo_comment_v1`; blank falls back to Guest. |
| F3 | Native share opened the in-page Share dialog as well | `onShare` may return `true` (or resolve to it) when the OS sheet handled the share; the dialog opens only for `false` / `undefined`. |
| F4 | Shared link omitted the current photo | The viewer writes `?shared=` before calling the handler; `GalleryPage` also builds `pageUrl` from the shared `photoId` so a link fallback cannot be stale. |
| F5 | Server ZIP reported every requested photo as delivered | `download-pack` returns `X-Photos-Delivered` / `X-Photos-Failed` on the 200 ZIP; `runServerPack` reads them (single-header derivation and legacy no-header fallback included). |
| F6 | Slideshow could advance while Order Prints was open | Opening the print modal now calls `slideshow.stop()`, as Share and manual navigation already did. |
| F7 | Slideshow advanced only once | `useSlideshow` arms the next one-shot timer after each tick, with a fired token and cancellation guard so only the live timer can advance. |
| F8 | Cancelling the file-share sheet triggered a link-only fallback | `sharePhoto` returns `cancelled` immediately on `AbortError` (file share or aborted fetch); non-abort failures still fall back. |
| F9 | Avatar retry re-used the cached derivative `srcset` | The retry renders a plain `<img>` (`responsive={retryToken === 0}`) pinned to the `?retry=` URL, bypassing the stale derivative URLs. |

### Extras found while clearing the list

- **Guest-share engagement was inert.** `GuestSharePage` carried unused `onToggleLike` /
  `onSubmitComment` / `isSubmittingComment` props and `guest-share-route.tsx` injected none
  of them, so likes and comments did nothing in the `/guest/:token` lightbox. It now receives
  the same `usePhotoEngagement` hook, follows navigation via `onPhotoChange`, overlays the
  displayed photo's engagement, and submits the author through. The dead props are removed.
- **Dead `useGalleryEngagement` stub** in `features/gallery/data.ts` and its test are gone, along
  with the stale comments that still said engagement was NOT wired.
- **`readSessionId` survives blocked storage**: a module-local memory id is used when
  `localStorage` throws (private mode / embedded webview) instead of crashing the lightbox.
- **`GalleryPage` share handler** now returns whether the native share handled the flow
  (`outcome !== 'unsupported'`), replacing the old void callback that always opened the dialog.

## Tests added

- `src/app/routes/gallery-engagement.test.tsx` (new): loading, photo-targeted like, author
  trim/pass-through, Guest fallback, failure return, session persistence.
- `GalleryPage.test.tsx`: engagement follows Next to `curated-2`, comment author reaches the
  hook, touch share suppresses the dialog and shares a URL containing `shared=curated-1`,
  desktop still opens the in-page dialog.
- `PhotoLightbox.test.tsx`: `onPhotoChange` on mount and Next, native-share handled suppresses
  the dialog, resolved `false` opens it, Order Prints stops playback.
- `useSlideshow.test.ts`: consecutive ticks, no duplicate/late timers, latest `onAdvance`,
  stop cancels the latest timer, unmount cancels.
- `GuestSharePage.test.tsx`: open → like photo-1 → Next → like/comments follow photo-2, author
  passed through.
- `downloadExecutor.test.ts` + `tests/unit/download-pack.test.ts`: partial server ZIP counts,
  missing ids, missing id + fetch failure, all missing → 502, legacy fallback, malformed headers.
- `share.test.ts`: dismissed file sheet → one `share()` call and `cancelled`; non-abort failure
  falls back; aborted fetch → `cancelled` without a link share.
- `Avatar.test.tsx`: retry drops `<picture>`/`srcset` and pins the `?retry=` URL.

## Verification (integrated worktree, 2026-12-17)

| Gate | Result |
|---|---|
| `cd rebuild && ./node_modules/.bin/tsc --noEmit` | exit 0 |
| `cd rebuild && ./node_modules/.bin/eslint .` | exit 0, 0 warnings |
| `cd rebuild && ./node_modules/.bin/prettier --check .` | exit 0 |
| `cd rebuild && ./node_modules/.bin/vitest run` | **137 files passed, 1 skipped; 1190 passed, 9 skipped** (baseline 1160 passed) |
| `vite build` (`npm run build`) | exit 0 |
| `generate-sitemap` + `prerender` + `check-deploy-assets` | exit 0 — 6 sitemap entries, 8 icons, 12 route files |
| `node scripts/check-budgets.mjs` (strict) | **PASS** — initial 119.9/180 KiB, total 407.2/450 KiB, CSS 27.3/40 KiB |

Shipped through PR #390: squash-merged as `8fa316de` on 2026-12-17, deployed to production,
and post-deploy visual verification passed 28/28 on both platforms. Nothing in this
increment changes the rendered public layout (the share handoff and print-stop are
interaction-only).

## Carried forward — closed by the same-day follow-up pass

See `plans/2026-12-17-remaining.md` for the execution record.

- **P6.1 visual baselines — DONE.** Recaptured the 12 changed snapshots on both `-win32` and
  `-linux` against production; **28/28 pass on both** without `--update-snapshots`. A Linux
  capture that froze mid-load was rejected and retaken; `stabilise()` now waits for
  in-viewport images before the shot so this cannot become a baseline again.
- **Route/shell a11y e2e — DONE.** 26 route scans + 9 shell/keyboard checks → **35/35**.
- **Owner ops** from `plans/2026-12-06-everything-outstanding.md` P7 remain owner-only
  (credential rotation, old-project cleanup, backup/restore drill).
