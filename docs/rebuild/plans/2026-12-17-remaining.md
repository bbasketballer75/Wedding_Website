# Everything left — 2026-12-17

Shipped: PR #390 was squash-merged into `main` as `8fa316de` at 2026-12-17T04:14:11Z and
deployed to production. Original branch: `improvement/2026-12-17-followups`, based on
`8f5e933`. PR: https://github.com/bbasketballer75/Wedding_Website/pull/390

This was the complete list of what was left, ordered by what blocks a trustworthy ship and
then what only the owner can do. Every executable item is now done; the owner-only list
below is what remains.

## Executed in this pass

| # | Item | Result |
|---|---|---|
| R1 | **P6.1 — recapture the production visual baselines** | **Done.** Nightly `visual-prod` failed from 2026-12-14. On 2026-12-17 the suite was 12 failed / 16 passed against production; the 12 stale captures per platform (`film` desktop+mobile, `gallery` engagement + Bach tabs, `gallery` mobile, `people`) were recaptured for both `-win32` and `-linux` (Playwright 1.65.2 Docker image) after reviewing the diffs. **28/28 pass on both platforms** without `--update-snapshots`. A Linux capture that froze mid-load was rejected and retaken; `stabilise()` now waits for in-viewport images before the shot so this cannot become a baseline again. Commit `4817fc2`. |
| R2 | **Finish the branch's verification gates** | **Done.** `routes-a11y.spec.ts` + `shell-a11y.spec.ts` → **35/35 passed** (26 route scans + 9 shell/keyboard, 2.6m). `media:check` → 338 derivative files, OK. `check-legacy-freeze.mjs` → Legacy freeze intact. The unit/type/lint/build/budget gates from the previous pass are unchanged and re-confirmed after the final code commit. |
| R3 | **Clean the last stale TODO comments** | **Done.** Seven comments across home editorial + admin docs corrected; `rebuild/src` now has **0** `TODO`/`FIXME`/`HACK`/`XXX` markers. The genuine admin-api local-gap note is kept as a described follow-up. Commit `d62c23d`. |
| R4 | **Record status and ship the branch** | **Done.** Branch pushed over SSH; PR **#390** opened, all checks passed, squash-merged as `8fa316de`. Main CI (PR CI, CodeQL, Lighthouse) passed; production deploy verified; post-deploy visual baselines pass **28/28 win32 and linux**. Local main updated; merged branch deleted. |
| R5 | **Post-merge closeout** | **Done.** Production now serves the merged bundle (`index-DU2IMEBo.js`; gallery-engagement chunk `gallery-engagement-CWPV92CI.js`); `verify-deployed-site.mjs` passed; post-deploy visual suite 28/28 on both platforms. The 04:12Z nightly `visual-prod` run started **before** the merge (`8f5e933`, old baselines) and failed at 04:24Z; the Actions token lacks `actions:write` (cancel/dispatch → 403), so the next scheduled run (2026-12-18 ~04:12Z) is the first automatic confirmation. |

## Owner / credentials — cannot execute from this session

These need credentials or production authority the agent must not use
(`plans/2026-12-06-everything-outstanding.md` P7):

- Revoke the temporary R2 tokens (`theporadas-upload-2026-11-10`, the `…r2-admin…` CORS token);
  keep only `theporadas-upload-*`.
- Rotate Cloudflare, Netlify and Supabase PATs.
- Reset the two migrated admin passwords; remove the smoke admin user if unwanted.
- After the rollback window, drop the old shared project's wedding tables.
- Run the backup/restore drill against the dedicated project (`ops/BACKUP_RESTORE.md`).

## Pre-cutover register — verify before treating as a live queue

`docs/rebuild/CUTOVER.md` still lists November-9 readiness gaps (D-01/R17 guestbook
rate-limit migration, D-02 RLS S1–S7, U7 media completeness, U8 backup/restore, U9
rollback rehearsal, U11 authenticated admin parity, U15–U17 parity residuals). That
document predates the live cutover and has not been re-baselined; the production site is
live. Treat those as **owner/read-only-evidence items**, not as code tasks to pick up
blindly. Confirm which are actually still open before spending work on them.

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
