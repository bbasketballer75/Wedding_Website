# Everything left — 2026-12-17

Shipped: PR #390 was squash-merged into `main` as `8fa316de` at 2026-12-17T04:14:11Z and
deployed to production. Original branch: `improvement/2026-12-17-followups`, based on
`8f5e933`. PR: https://github.com/bbasketballer75/Wedding_Website/pull/390

This was the complete list of what was left, ordered by what blocks a trustworthy ship and
then what only the owner could do. The owner operations were executed on 2026-12-17/18 (R6, R8);
the P7 owner hygiene list is complete. Legacy retirement steps 2–4 were approved and executed
2026-12-18 (R9), and the 21-photo pack was fixed the same day (R10). Evidence:
[2026-12-17-owner-ops.md](../checkpoints/2026-12-17-owner-ops.md).

## Executed in this pass

| # | Item | Result |
|---|---|---|
| R1 | **P6.1 — recapture the production visual baselines** | **Done.** Nightly `visual-prod` failed from 2026-12-14. On 2026-12-17 the suite was 12 failed / 16 passed against production; the 12 stale captures per platform (`film` desktop+mobile, `gallery` engagement + Bach tabs, `gallery` mobile, `people`) were recaptured for both `-win32` and `-linux` (Playwright 1.65.2 Docker image) after reviewing the diffs. **28/28 pass on both platforms** without `--update-snapshots`. A Linux capture that froze mid-load was rejected and retaken; `stabilise()` now waits for in-viewport images before the shot so this cannot become a baseline again. Commit `4817fc2`. |
| R2 | **Finish the branch's verification gates** | **Done.** `routes-a11y.spec.ts` + `shell-a11y.spec.ts` → **35/35 passed** (26 route scans + 9 shell/keyboard, 2.6m). `media:check` → 338 derivative files, OK. `check-legacy-freeze.mjs` → Legacy freeze intact. The unit/type/lint/build/budget gates from the previous pass are unchanged and re-confirmed after the final code commit. |
| R3 | **Clean the last stale TODO comments** | **Done.** Seven comments across home editorial + admin docs corrected; `rebuild/src` now has **0** `TODO`/`FIXME`/`HACK`/`XXX` markers. The genuine admin-api local-gap note is kept as a described follow-up. Commit `d62c23d`. |
| R4 | **Record status and ship the branch** | **Done.** Branch pushed over SSH; PR **#390** opened, all checks passed, squash-merged as `8fa316de`. Main CI (PR CI, CodeQL, Lighthouse) passed; production deploy verified; post-deploy visual baselines pass **28/28 win32 and linux**. Local main updated; merged branch deleted. |
| R5 | **Post-merge closeout** | **Done.** Production now serves the merged bundle (`index-DU2IMEBo.js`; gallery-engagement chunk `gallery-engagement-CWPV92CI.js`); `verify-deployed-site.mjs` passed; post-deploy visual suite 28/28 on both platforms. The 04:12Z nightly `visual-prod` run started **before** the merge (`8f5e933`, old baselines) and failed at 04:24Z; see R7 for the post-merge confirmation. |
| R6 | **Owner operations + production env reconciliation** | **Done.** Temporary R2 tokens revoked; admin logins verified with the non-temporary passwords; smoke admin kept (the smoke test uses it) and live smoke passed; production Netlify env switched from legacy `.env` values to the dedicated project + uploadB R2 key and rebuilt (deploy `6b23f326d3218e21acdef7bf`); real backup/restore drill passed (497,904 B, SHA-256 `5c33d865…f9f5c`, 845 ms scratch restore, 18/18 counts, RLS 18/18, 26 functions present); old shared-project wedding tables dropped leaving the six print-shop tables. Details: [2026-12-17-owner-ops.md](../checkpoints/2026-12-17-owner-ops.md). |
| R7 | **Post-merge visual-prod confirmation** | **Done.** PR #392 added a `main`-push trigger for `tests/e2e-live/**` and the workflow file; squash-merged as `a7f5601`. Visual-prod push run [`50078790720`](https://github.com/bbasketballer75/Wedding_Website/actions/runs/50078790720) completed **success** at 2026-12-17T14:54:35Z: **64 passed (11.3m)** on `a7f5601`. Main PR CI, CodeQL and Lighthouse all success. Future visual-suite/workflow merges get this check immediately instead of waiting for the nightly schedule. |
| R8 | **Rotate Cloudflare, Netlify and Supabase PATs** | **Done (2026-12-18 UTC).** Supabase: scoped project token `theporadas-automation-2026-12-17` created and legacy `Gemini IDE` deleted. Netlify: `theporadas-automation-2026-12-17` created and `Antigravity IDE` deleted. Cloudflare: Global API Key changed in dashboard; old 403, new 200. Local `.env`, `.env.cutover.local` and Netlify site env updated and verified round-trip; rebuild deploy `6b2491ce07a6c759207c0393` ready; deployed-site verification passed. |
| R9 | **Legacy retirement steps 2–4** | **Done (owner-approved 2026-12-18).** Archived `legacy-freeze-2026-11-08` (151 MiB; SHA-256 `184fb3ca…2315336`), retired `tools/parity/**` and the parity job, removed legacy `src/`, `scripts/`, `tests/e2e/`, legacy root configs and legacy `netlify/`. Preserved active pieces by relocating the media-rewrite worker, Claude review helpers and admin smoke; kept `tests/e2e-live` / `playwright.config.visual-prod.ts` because they test production rebuild. PR #396 merged as `bed67c62`; main CI green. Full record: [2026-12-18-legacy-retirement.md](../checkpoints/2026-12-18-legacy-retirement.md). |
| R10 | **21-photo download-pack timeout** | **Done.** Root cause: Netlify synchronous functions cap the response at 6,291,556 bytes; the 21-photo ZIP is 14,403,698 bytes before base64, so the server-pack path could never work. All 1–50 batches now use the browser ZIP; `download-pack` function/config/tests removed. PR #395 squash-merged as `5f4f9b58`; live production test selected 21 photos and received `theporadas-photos.zip` (5,116,354 bytes, 21 entries, CRC OK); old endpoint 404. Details: [2026-12-18-batch-download.md](../checkpoints/2026-12-18-batch-download.md). |

## Owner operations — executed 2026-12-17

The owner credentials already present in the local gitignored `.env` and `.env.cutover.local`
were used; full evidence and limits are in
[2026-12-17-owner-ops.md](../checkpoints/2026-12-17-owner-ops.md).

- Revoked the accidental `theporadas-upload-2026-11-10` token and the temporary R2 admin token;
  the active upload key (`theporadas-upload-2026-11-10b`) remains.
- Verified both migrated admins already sign in with the non-temporary passwords; kept the smoke
  admin because the live smoke test uses it, synced the local smoke password, and the live smoke passed.
- Reconciled the production Netlify site env (it still held the legacy `.env` values) with the
  dedicated project and uploadB R2 key; rebuilt, and verified `download-pack` reads the new project.
- Ran the real backup/restore drill against the dedicated project: full dump + scratch restore,
  18/18 counts equal, RLS 18/18, RTO 845 ms. Dump location/hash are in the checkpoint.
- Dropped the old shared project's 18 wedding tables after the rollback window; its six print-shop
  tables remain and their row counts are unchanged.
- Rotated all three provider credentials via the locally signed-in Chrome with the user's verification:
  new Supabase scoped token, new Netlify PAT, changed Cloudflare Global API Key; retired the old
  `Gemini IDE`, `Antigravity IDE` and previous Global API Key. Updated `.env`, `.env.cutover.local`
  and Netlify site env; rebuild and deployed-site verification passed.

## Pre-cutover register

`docs/rebuild/CUTOVER.md` is the historical 2026-11-09 readiness package (D-01/R17, D-02
RLS, U7 media completeness, U8 backup/restore, U9 rollback rehearsal, U11 admin parity,
U15–U17 parity residuals). It now carries a post-cutover banner and stays as evidence, not
a live queue. U8 is covered by [2026-12-17-owner-ops.md](../checkpoints/2026-12-17-owner-ops.md);
the remaining OPEN/UNVERIFIED rows predate the live cutover and need owner read-only
evidence, not blind code work.

## Not a task for this pass

- **P8 two-writer process**: this run started with a clean worktree and a single writer
  (agent-team members used disjoint write scopes). No other session was active.
- **No deploy**: Netlify promotion/DNS is an owner action; merging the PR does not grant
  production migration or credential authority.

## Verification appendix (2026-12-17)

- `cd rebuild && ./node_modules/.bin/tsc --noEmit` → exit 0
- `cd rebuild && ./node_modules/.bin/eslint .` → exit 0, 0 warnings
- `cd rebuild && ./node_modules/.bin/prettier --check .` → exit 0
- `cd rebuild && ./node_modules/.bin/vitest run` → 137 files passed, 1 skipped; 1190 passed, 9 skipped
- `vite build` + sitemap/prerender/deploy-assets → exit 0 (12 route files)
- `node scripts/check-budgets.mjs` strict → PASS (initial 119.9/180 KiB, total 407.2/450 KiB)
- `node scripts/media-optimize.mjs --check` → OK (338 derivative files)
- `node tools/check-legacy-freeze.mjs` → Legacy freeze intact
- a11y e2e (routes + shell) → 35/35 passed
- `visual-screenshots.spec.ts` production → 28/28 win32, 28/28 linux (Docker `mcr.microsoft.com/playwright:v1.65.2-noble`)
- GitHub Actions `visual-prod` push run `50078790720` (`a7f5601`) → **64 passed (11.3m)**, success
- `node tools/verify-deployed-site.mjs` after the env-reconciliation rebuild → passed
- `node scripts/verify-live-admin-smoke.js` with the reset smoke password → passed
- PAT rotation round-trip → Supabase new token 200 / SQL 201; Netlify new token 200; Cloudflare old key 403, new key 200
- `node tools/verify-deployed-site.mjs` after the post-rotation rebuild → passed
- 21-photo download fix: gallery tests 97 passed; full rebuild suite 136 files passed / 1 skipped, 1170 passed / 9 skipped; build + strict budgets PASS; live prod browser ZIP 21 entries CRC OK; old endpoint 404
- Legacy retirement: root `npm run workbench:verify` passed (8 JSON contracts, 8 fixtures, 9 content files, 12 rendered routes, 7 schema artifacts; 14/14 deployed-site tests); root `npm run format:check` passed
