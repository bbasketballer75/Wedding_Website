# Everything outstanding — plan

> **2026-12-17 follow-up:** P6.1 is now done — the production baselines were recaptured on both
> platforms and the visual suite passes 28/28 on each; see `2026-12-17-remaining.md`. The
> remaining owner-only items are still listed below.

Branch `improvement/2026-12-05`. Written 2026-12-06. Every item below was verified against the
working tree, not recalled. Ordered by cost of leaving it alone.

## Status (updated 2026-12-06, after execution)

| Phase | Item | State |
|---|---|---|
| P6.3 | Deploy-ordering trap on the batch download | **Done** — server path falls back to an in-browser ZIP |
| P3.1 | `npm audit` critical | **Done** — 0 vulnerabilities |
| P0.1 | 119 KB manifest in the bundle | **Done** — Avatar chunk 89.8 -> 47.8 KB, total JS 416.6 -> 402.3 KiB |
| P1.1 | `/film` dark axe failure | **Done** — two WCAG 2.5.3 failures, not a flake. Gate is 26/26 |
| P2.1 | Parent-dance card backgrounds | **Done, differently** — derivatives were 894 KB against 119 KB of originals, so they are no longer generated |
| P2.2 | Film poster derivative | **Done** — excluded; `<video poster>` cannot negotiate formats |
| P3.2 | Dead `OptimizedImage` family | **Done** — deleted |
| route-loaders | Half-wired abstraction | **Done** — router adopted it; lint went from 11 warnings to 0 |
| P5.1 | `react-refresh` warnings | **Done** — 0 warnings |
| P5.2 | Stale `TODO(WaveN)` markers | **Done** — 0 remain |
| P4.1 | Gallery slideshow | **Done** — `useSlideshow` + lightbox control |
| P6.2 | `sharp` at build time | **Done** — generation failure warns instead of failing the deploy |
| P6.1 | Re-capture visual baselines | **Open — must happen after deploy** |
| P7 | Owner actions needing credentials | **Open — owner only** |
| P8 | Two writers on one checkout | **Open — process** |

## Two live data gaps found while clearing P5.2

Both were hidden behind stale TODO comments that read as if the work were merely pending.

1. **Gallery likes and comments do nothing in production.** `useGalleryEngagement` is a no-op
   and `GalleryPage` passes it to both the grid and the lightbox. The database has
   `toggle_photo_like` and `photo_comments`; wiring needs a data layer plus an owner decision on
   whether guest engagement writes survive the D-02 RLS hardening.
2. **The gallery upload-status panel shows invented data.** `lookupUploadStatus` returns
   `UPLOAD_STATUS_FIXTURE` and `GalleryRoute` injects no real lookup. Owner-ratified R19/OD-2 says
   the lookup must be token-gated rather than email-based, so this needs a product decision, not
   just a data-layer call.

Neither was fixed: both need an owner decision about what the product should do, and guessing
would risk shipping the wrong behaviour on a live archive.

## The route-loaders decision

`app/route-loaders.tsx` existed to stop `React.lazy` suspending on first render even when the
module is cached (measured CLS 0.64-1.03). `main.tsx` called `preloadInitialRoute()`, but the
router still rendered through `React.lazy`, so `routeComponents` was referenced only inside its
own module.

**Adopted, not deleted** — deleting would have thrown away the early module fetch. Nine prop-less
routes now come from `routeComponents`; `/gallery` and `/guest/$token` keep a `React.lazy`
wrapper in their own modules because they take props. `router.tsx` now exports only the router,
which is what cleared the last react-refresh warnings.

## Status (updated 2026-12-06)

| Phase | Item | State |
|---|---|---|
| P6.3 | Deploy-ordering trap on the batch download | **Done** — server path falls back to an in-browser ZIP |
| P3.1 | `npm audit` critical | **Done** — 0 vulnerabilities |
| P0.1 | 119 KB manifest in the bundle | **Done** — Avatar chunk 89.8 -> 47.8 KB, total JS 416.6 -> 402.0 KiB |
| P1.1 | `/film` dark axe failure | **Done** — was never a flake; it was two WCAG 2.5.3 failures. Gate is 26/26 |
| P2.1 | Parent-dance card backgrounds | **Done, differently** — derivatives were 894 KB against 119 KB of originals, so they are no longer generated |
| P2.2 | Film poster derivative | **Done** — excluded from generation; `<video poster>` cannot negotiate formats |
| P3.2 | Dead `OptimizedImage` family | **Done** — deleted |
| P4.1 | Gallery slideshow | **Open** |
| P5.1 | 11 `react-refresh` warnings | **Open** |
| P5.2 | ~35 stale `TODO(Wave3)` markers | **Open** |
| P6.1 | Re-capture visual baselines | **Open — must happen after deploy** |
| P6.2 | `sharp` at build time | **Open — decision** |
| P7 | Owner actions needing credentials | **Open — owner only** |
| P8 | Two writers on one checkout | **Open — process** |

### A finding that changed the plan

`app/route-loaders.tsx` defines a preload-aware lazy mechanism whose doc says it fixes a measured
CLS defect, and `main.tsx` does call `preloadInitialRoute()`. But `router.tsx` renders every route
through plain `React.lazy`, which still suspends on first render even when the module is cached —
so the mechanism was half-wired and `routeComponents` was used only inside its own module.

Converting the router was attempted and reverted: it needs type bridging for TanStack's component
option and two routes (`/gallery`, `/guest/$token`) need prop-passing wrappers. It is **not** a live
defect — the shell's footer gating (`display:none` until `main` has real height) independently
prevents the shift, and measured CLS is 0.0000–0.0007. Treat it as an unused abstraction to either
adopt or delete, not as a bug.


## Baseline (all green today)

| Gate | Result |
|---|---|
| Typecheck (TS 7) | 0 errors |
| Lint | 0 errors, 11 pre-existing warnings |
| Unit tests | 135 files / 1169 passing, 9 skipped (opt-in local-Supabase contract suite) |
| Bundle budgets | PASS strict — initial 119.9/180, total 416.6/450 KiB gzip |
| Media drift | 426 derivatives, verdict OK |
| Legacy | typecheck 0, lint 0, freeze intact |
| Route axe gate | **24/26 — see P1.1** |

---

## Phase 0 — A regression I introduced (do this first)

### P0.1 Strip the runtime media manifest

**Evidence.** `src/shared/media/media-manifest.json` is **119,139 bytes**. Because
`Avatar` -> `ResponsivePicture` -> `responsive-image` -> that JSON, the built
`Avatar-*.js` chunk is **89.8 KB raw** with 33 `sourceSha256` occurrences in it.
Avatars render on the family tree, every guestbook message card, the lightbox comments and
admin — so this cost lands on pages that never show a portrait.

**Why it happened.** The portrait adoption was correct, but `docs/rebuild/MEDIA_OPTIMIZATION.md`
defect **D4** warned about exactly this: emit a stripped runtime manifest before the manifest
enters the bundle. It was never done.

**What the runtime actually needs** per entry: `source`, `width`, `height`, `aspectRatio`,
`dominantColor`, and `derivatives[width][format].path`.

**What only `--check` needs:** `bytes`, `sha256`, `sourceSha256`, `configHash` — roughly 500
derivative records carrying a 64-character hash each.

**Plan.**
1. Add a `stripManifestForRuntime()` in `shared/media/media-manifest.ts` that drops the
   verification fields.
2. Emit `media-manifest.runtime.json` from `scripts/media-optimize.mjs` alongside the full one.
3. Point `responsive-image.ts` at the runtime file; keep `--check` reading the full one.
4. Add a unit test asserting the runtime manifest contains no `sha256`/`bytes`/`configHash`.
5. Re-measure: expect the `Avatar` chunk to drop by tens of KB.

**Exit.** `Avatar-*.js` no longer contains `sourceSha256`; `media --check` still OK; budgets
still PASS; unit tests green.

---

## Phase 1 — Close the open defect

### P1.1 The `/film` dark axe failure

**Evidence.** `tests/e2e/routes-a11y.spec.ts` is 24/26. `/film` dark fails at desktop and
mobile with one `color-contrast` node each. Running `/film` dark **alone**, under identical
conditions (same scroll sweep, same settle, same transition collapse), returns **zero**
violations.

**Hypotheses, in order of likelihood.**
1. Order-dependent: in the suite, `/film` dark desktop runs third, after `/` dark and `/` light.
   The film page's video may render differently on a warm load.
2. The video element's own overlay/controls reach a different state when the page is not the
   first navigation in the worker.
3. A genuinely intermittent transition the collapse does not catch because it is JS-driven.

**Plan.**
1. Reproduce deterministically: run the suite with `--repeat-each=3` and `-g 'film dark'` to
   confirm it is order-dependent rather than random.
2. Add media neutralisation to the gate, mirroring the parity harness: pause every
   `video`/`audio`, set `currentTime = 0`, and neutralise `play()` via an init script.
3. If it still fails, dump the failing node's computed colour, background and ancestor opacity
   chain from inside the failing test (not a separate spec) so the evidence is captured at the
   moment of failure.
4. Fix whatever it turns out to be; do **not** relax the assertion.

**Exit.** 26/26 across three consecutive runs.

---

## Phase 2 — Consume the last derivatives

### P2.1 Parent-dance card backgrounds (`image-set()`)

**Evidence.** `ParentDance.tsx:131` sets the card image as a CSS `background-image`, and
`:265` uses it as a `<video poster>`. Neither can use `<picture>`, so **4 of 30 derivative sets
ship unconsumed**.

**Plan.** Replace the inline `backgroundImage: url(...)` with a CSS `image-set()` built from the
manifest, using `type()` hints so the browser picks AVIF, then WebP, then the original. Needs a
small helper that returns the per-format URL list for a source. Add a unit test for the helper
and a browser check that the card background resolves to a derivative.

### P2.2 Main film poster — decide, then record the decision

`<video poster>` accepts one URL, so there is no format negotiation. The poster is **2.02 MiB**.
Options: keep the original (safe), or point `poster` at the 1280w AVIF (38.6 KiB, ~98% smaller,
but breaks for browsers without AVIF — roughly 5%).

**Recommendation:** keep the original and stop generating the film poster's derivatives, so the
deploy stops carrying a set nothing can use. If the owner wants the byte saving, that is a
product decision with a documented browser-support cost.

---

## Phase 3 — Quality bar and supply chain

### P3.1 `npm audit` reports a critical

**Evidence.** `npm audit --audit-level=high` reports **2 vulnerabilities (1 low, 1 critical)**,
in `minimatch` via eslint / typescript-eslint. `QUALITY_BAR.md` requires a clean audit at
high/critical *or* an owner-approved exception. Neither exists.

**Plan.** It is a devDependency, so it does not reach the shipped bundle, but the bar is the
bar. Try `npm audit fix`; if it cannot resolve without a major bump, record a scoped,
time-boxed exception in `DECISIONS_2026-12-05.md` naming the package, the severity and why it
is dev-only.

### P3.2 Dead code: the `OptimizedImage` family

**Evidence.** `OptimizedImage`, `ResponsiveImage` and `ProgressiveImage` are exported from
`shared/ui/index.ts` and asserted in `index.test.ts`, but **no component imports them**.
Tree-shaking currently drops them (the `ui-*.js` chunk is 6.9 KB with no manifest data), so this
is not a bundle problem today — it is a maintenance trap: the barrel keeps them alive, and a
future import would silently pull the 119 KB manifest back in.

**Plan.** Either delete the family, or keep it and add a comment plus a test that pins the
chunk size. Deleting is cleaner now that `ResponsivePicture` owns the responsive path.

---

## Phase 4 — Deferred feature

### P4.1 Gallery slideshow mode

Deferred twice for the same reason: a gallery-level auto-advance would ship with no way to pause
it. Doing it properly means work inside `PhotoLightbox`: an interval, play/pause control,
keyboard start/stop, automatic pause on interaction, `prefers-reduced-motion` handling and clean
teardown.

**Plan.** Add a `useSlideshow` hook beside the lightbox with an injected clock (no fake timers),
unit-test the state machine, then wire a control into the lightbox toolbar. Verify with the
existing route axe gate and a browser check.

---

## Phase 5 — Code health

### P5.1 Eleven `react-refresh` warnings

`app/router.tsx` exports route definitions alongside components. Split the route table into its
own module so the file exports components only.

### P5.2 Stale `TODO(Wave3)` markers (~35)

They describe work the app-layer adapters already completed. Replace each with an accurate
status note or delete it. Cosmetic, but misleading documentation in shipped code is a real cost.

---

## Phase 6 — Mandatory before any deploy

### P6.1 Re-capture the visual baselines

`tests/e2e-live` baselines are seeded from the pre-R25 site. Body typography changed from the
system sans-serif fallback to Instrument Sans, so the nightly `visual-prod` run will fail until
they are re-captured. Re-seed deliberately and review the diffs — do not blanket-accept.

### P6.2 `build:prod` now depends on `sharp` at build time

`build:prod` runs `media:generate` before building. A generation failure fails the deploy rather
than falling back to originals. Decide whether that is the behaviour you want; if not, add a
documented fallback that keeps the committed derivatives and logs a warning.

### P6.3 The download function does not exist on the live site yet

`rebuild/netlify/functions/download-pack.ts` and the `[functions]` block in `rebuild/netlify.toml`
take effect only on the next deploy. Until then, selecting 21–50 photos still points at an
endpoint that 404s. **Do not ship the gallery download UI to production before the function.**

---

## Phase 7 — Owner actions (need credentials this session must not use)

1. Revoke the temporary R2 tokens (`theporadas-upload-2026-11-10`, the `…r2-admin…` CORS token);
   keep only `theporadas-upload-*`.
2. Rotate Cloudflare, Netlify and Supabase PATs.
3. Reset the two migrated admin passwords; remove the smoke admin user if unwanted.
4. After the 30-day rollback window, drop the old shared project's wedding tables.
5. Run the backup/restore drill against the dedicated project (`docs/rebuild/ops/BACKUP_RESTORE.md`).

---

## Phase 8 — Process

### P8.1 Two writers on one checkout

Another session committed to this branch mid-work (`cf51d72`, a near-identical doc edit). Nothing
was lost, but `RULES_OF_ENGAGEMENT.md` exists precisely because a previous two-writer checkout
destroyed uncommitted work. Confirm no other session is active before the next phase.

---

## Suggested order

| # | Item | Why here |
|---|---|---|
| 1 | P0.1 stripped manifest | A regression I introduced; it taxes pages that show no portrait |
| 2 | P1.1 `/film` axe flake | A gate that is intermittently red gets ignored |
| 3 | P3.1 audit critical | Explicit QUALITY_BAR violation |
| 4 | P2.1 `image-set()` | Last real performance win available |
| 5 | P6.1–P6.3 | Mandatory before deploy; mostly mechanical |
| 6 | P2.2, P3.2, P5.1, P5.2 | Cleanup and decisions |
| 7 | P4.1 slideshow | Real feature work |
| 8 | P7, P8 | Owner and process |

Every phase ends with the full gate set: typecheck 0, lint 0 errors, the complete Vitest suite,
`perf:budgets` strict, `media --check`, and the route axe gate.
