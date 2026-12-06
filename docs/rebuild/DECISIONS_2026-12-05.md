# Decisions — 2026-12-05 improvement program

Recorded during the improvement program on branch `improvement/2026-12-05`. No production
writes, no deploy, no push.

## Owner decisions (ratified in session)

| # | Decision | Effect |
|---|---|---|
| OD-A | Improve `rebuild/` and unfreeze legacy `src/` | Permission granted; see D-1 below for what was actually done. |
| OD-B | Full sweep: defects, a11y, media, performance, DX, plus new guest features | Drove WS-1…WS-5. |
| OD-C | Verify with gates, Playwright e2e and screenshots | Every workstream ended with gates green; the a11y suite and screenshots were run in a real browser. |
| OD-D | Branch + local commits, no push, no deploy | Three commits on `improvement/2026-12-05`. |

## Agent decisions

### D-1 — Legacy `src/` was left unmodified (deliberate)

The owner authorised unfreezing legacy, but the legacy app has not been deployed since the
2026-11-10 cutover, and its rollback path is an immutable Netlify deploy
(`6add764deeb33d037b6cf092`), not the repository. Editing dead source would produce no user-visible
improvement while risking the one artifact that still matters: the parity oracle and the cutover
record.

What was done instead, which is the useful part of "unfreezing":

- the legacy gates were run and **pass** — `npx tsc --noEmit` exit 0, `npm run lint` exit 0;
- `node tools/check-legacy-freeze.mjs` still reports **Legacy freeze intact** (exit 0), so the
  guard was not weakened for no reason;
- `docs/rebuild/LEGACY_RETIREMENT.md` records exactly what is still referenced and what can be
  archived after the rollback window.

### D-2 — The a11y gate was dead, not passing

`tests/e2e/shell-a11y.spec.ts` waited for at least one element with an inline `opacity` style.
After framer-motion was moved off the critical path, `PageTransition` became
`<div className='shell-enter-up'>` and no such element exists, so every axe test **timed out at the
60 s limit instead of scanning**. The gate that should have caught R27/R28 had not been running.
The wait now settles CSS animations via `document.getAnimations()`, and the tolerated dark-theme
contrast exception was removed rather than kept.

### D-3 — Media derivatives are committed, and generation also runs in `build:prod`

The measured recommendation (Option B) allowed either committing derivatives or generating them in
the deploy pipeline. Both are wired: `build:prod` runs `media:generate` first, so a deploy is
self-regenerating, and the Phase-1 output is committed so a fresh clone has a consistent manifest
and `media:check` passes without a build step.

### D-4 — Phase 1 only; engagement derivatives are excluded

`docs/rebuild/MEDIA_OPTIMIZATION.md` measured that Phase 2 (engagement) would add ~34.7 MiB of
derivatives for 6.6 MiB of originals — a deploy-size regression. `perf/media.config.json` therefore
drops `engagement/` from the include list.

### D-5 — A dependency-free ZIP writer instead of JSZip

Archive photos are already compressed, so DEFLATE saves a fraction of a percent. A store-only
writer keeps the download path free of a runtime dependency the QUALITY_BAR policy would have to
approve, and it is verifiable: the generated archive was extracted with Windows `Expand-Archive`
(3 entries, correct byte lengths, UTF-8 filename preserved).

## Deferred (with reasons)

| Item | Why deferred |
|---|---|
| **Gallery slideshow mode** | Needs real work inside `PhotoLightbox` (interval, play/pause UI, keyboard, reduced-motion, teardown). A gallery-level auto-advance would ship without a way to pause it, which is worse than not shipping it. |
| **Film poster derivative** | `<video poster>` takes a single URL, so it cannot use `<picture>` format negotiation. Switching it to an AVIF path would break the poster for browsers without AVIF. The 2.02 MiB poster is unchanged. |
| **`react-refresh` warnings (11)** | `app/router.tsx` exports route definitions alongside components. Fixing means splitting the route table into its own module; left as the documented accepted state. |
| **Stale `TODO(Wave3)` markers** | ~35 markers describe work already completed by the app-layer adapters. Accurate but noisy; removing them is cosmetic and was not worth the churn against a green gate. |
| **Ops hygiene** | Revoking temporary R2 tokens, rotating PATs, resetting admin passwords and dropping the old project's wedding tables all need credentials this session must not use. |
