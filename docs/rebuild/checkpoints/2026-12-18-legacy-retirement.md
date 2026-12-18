# Legacy retirement — execution record (2026-12-18)

Owner approved retirement steps 2–4 from [LEGACY_RETIREMENT.md](../LEGACY_RETIREMENT.md) on
2026-12-18. Step 1 was already true: the 30-day rollback window ended around 2026-12-10 and no
rollback was pending (production had served the rebuild through subsequent deploys).

## Archived

- Tag `legacy-freeze-2026-11-08` → `dd0cf48120801ef8ea621be90eed7fd1c2bf3664`.
- Zip archive (151 MiB): `C:/Users/bbask/WeddingBackups/2026-12-18-legacy-retirement/legacy-freeze-2026-11-08.zip`
  SHA-256 `184fb3caec9b45cece0f5854fc076b16c3e089989fbbb6e2cc0d05f2a2315336`
  (also in `SHA256SUMS.txt` beside the archive).
- Untracked `src/pages/Gallery.tsx.bak` was preserved beside the archive as `untracked-Gallery.tsx.bak`.

## Removed

- Legacy app: `src/` (after relocating the production media worker), `scripts/` (after relocating
  active helpers), `tests/e2e/` and its snapshots.
- Legacy root app configs: `index.html`, `vite.config.js`, `vitest.config.js`, `tsconfig.json`,
  `tsconfig.node.json`, `playwright.config.ts`, `playwright.config.visual.ts`, `eslint.config.js`,
  `.lighthouserc.cjs`, `netlify.toml`, root `netlify/` functions/edge functions.
- Parity: `tools/parity/**`, `tools/check-parity-workflow-args.mjs`, `tools/check-legacy-freeze.mjs`,
  and the parity job / nightly schedule / label trigger in `.github/workflows/rebuild.yml`.
- Legacy-only Lighthouse workflow `.github/workflows/lighthouse-ci.yml`.

## Preserved by relocating active code

- `src/workers/media-rewrite/index.ts` → `workers/media-rewrite/index.ts`; `wrangler.toml` main updated.
- `scripts/ci/post-claude-review.mjs`, `resolve-pr-target.mjs` → `tools/ci/`; PR-review workflow paths updated.
- `scripts/verify-live-admin-smoke.js` → `tools/verify-live-admin-smoke.mjs`; `npm run verify:admin:live` updated.
- `tests/e2e-live/**` + `playwright.config.visual-prod.ts` kept: they exercise the production
  rebuild and feed the `visual-prod` workflow; they are not legacy-app tests.
- Root `package.json`/`package-lock.json` remain as the tooling/live-visual dependency manifest;
  legacy scripts were removed. `public/images` remains the source for rebuild media generation;
  `supabase/migrations` remains for the migration checks; `contracts/` and `tools/{cutover,verify-*}`
  remain active.

## CI changes

- `.github/workflows/ci.yml` now runs the rebuild gate under the same required job name
  `Validate (lint, format, typecheck, test, build)`.
- `.github/workflows/rebuild.yml` is now a workbench-only workflow: `npm ci`, `npm run workbench:verify`
  and `npm run format:check` on contracts/tools/docs/rebuild paths; no schedule or parity trigger.
- `pr-review-claude.yml` points at the relocated `tools/ci` helpers. `codeql.yml`, `uptime-monitor.yml`
  and `visual-prod.yml` are unchanged. Lighthouse CI was retired with the legacy app.

## Verification

- Root `npm run workbench:verify` → 8 JSON contracts, 8 fixtures, 9 content files, 12 rendered
  routes, 7 schema artifacts valid; 14/14 deployed-site tests passed.
- Root `npm run format:check` → all matched files pass Prettier.
- Rebuild checks after the batch-download change (same main base): 136 files passed / 1 skipped;
  1170 passed / 9 skipped; build:prod exit 0; strict budgets PASS (total 406.6/450 KiB).
- PR #396 merged as `bed67c62` at 2026-12-18T02:23:43Z. Main CI: **PR CI (new rebuild
  Validate gate), Rebuild Workbench and CodeQL all success**. Netlify deploy
  `6b249930dcbb96ed7fed26dc` reached **ready** for `bed67c6`; `node tools/verify-deployed-site.mjs`
  passed after the deploy.
