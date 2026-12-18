# Legacy app retirement — executed 2026-12-18

The owner approved retirement steps 2–4 on 2026-12-18. The legacy app (`src/`) has not been
deployed since the 2026-11-10 cutover; production serves `rebuild/dist` from Netlify site
`austin-jordyn-wedding` with base directory `rebuild`.

## Step 1 — rollback window closed

The 30-day rollback window ended around 2026-12-10. No rollback is pending; production has served
the rebuild through the subsequent fixes and deploys (latest: PR #395, `5f4f9b58`). The old
Netlify deploy `6add764deeb33d037b6cf092` remains an immutable artifact, not a repo dependency.

## Step 2 — frozen tree archived

- Tag: `legacy-freeze-2026-11-08` → `dd0cf48120801ef8ea621be90eed7fd1c2bf3664` (tag retained).
- Archive: `C:/Users/bbask/WeddingBackups/2026-12-18-legacy-retirement/legacy-freeze-2026-11-08.zip`
  (151 MiB), SHA-256 `184fb3caec9b45cece0f5854fc076b16c3e089989fbbb6e2cc0d05f2a2315336`.
- An untracked `src/pages/Gallery.tsx.bak` backup was preserved beside the archive as
  `untracked-Gallery.tsx.bak` rather than deleted.

## Step 3 — parity harness and job retired together

- Removed `tools/parity/**`, `tools/check-parity-workflow-args.mjs` and `tools/check-legacy-freeze.mjs`.
- Removed the `parity` job, nightly schedule and `run-parity` label trigger from
  `.github/workflows/rebuild.yml`.
- `.github/workflows/rebuild.yml` is now the contracts/docs workbench only.

## Step 4 — legacy trees and root configs removed

- Removed the legacy app `src/`, `scripts/` and `tests/e2e/` trees.
- Removed legacy root configs: `index.html`, `vite.config.js`, `vitest.config.js`,
  `tsconfig.json`, `tsconfig.node.json`, `playwright.config.ts`, `playwright.config.visual.ts`,
  `eslint.config.js`, `.lighthouserc.cjs`, `netlify.toml` and the root `netlify/` functions.
- Removed `.github/workflows/lighthouse-ci.yml` (it built and audited only the legacy app).
- Preserved active pieces that lived inside the retired trees:
  - `src/workers/media-rewrite/index.ts` → `workers/media-rewrite/index.ts`; `wrangler.toml` main updated.
  - `scripts/ci/post-claude-review.mjs` and `resolve-pr-target.mjs` → `tools/ci/`; Claude review workflow paths updated.
  - `scripts/verify-live-admin-smoke.js` → `tools/verify-live-admin-smoke.mjs`; `npm run verify:admin:live` updated.
  - `tests/e2e-live/**` and `playwright.config.visual-prod.ts` remain at root: they test the rebuilt
    production site (the visual-prod workflow), not the legacy app.
- Root `package.json`/`package-lock.json` remain as the tooling/live-visual-test dependency manifest;
  legacy scripts were removed and `workbench:verify` now runs contracts + deployed-site tests.
- `public/images` remains because `rebuild` media generation reads it as its source;
  `supabase/migrations` remains because the cutover/migration checks read it.

## Workflow result

- `.github/workflows/ci.yml` now gates the rebuild app (the required
  `Validate (lint, format, typecheck, test, build)` check keeps its name).
- `.github/workflows/rebuild.yml` runs the root workbench contracts + format check on relevant paths.
- `pr-review-claude.yml`, `visual-prod.yml`, `codeql.yml` and `uptime-monitor.yml` are unchanged
  apart from the relocated review helper paths.

## Verification

- Root `npm run workbench:verify` → 8 JSON contracts, 8 fixtures, 9 content files, 12 rendered routes,
  7 schema artifacts valid; 14/14 deployed-site tests passed.
- Root `npm run format:check` → all matched files formatted.
- PR #396 merged as `bed67c62` (2026-12-18T02:23:43Z); main PR CI (the new rebuild gate), Rebuild
  Workbench and CodeQL passed. Netlify deploy `6b249930dcbb96ed7fed26dc` reached ready for
  `bed67c6`, and `node tools/verify-deployed-site.mjs` passed afterwards.

## Still not done

- Root `package.json` still contains legacy runtime dependencies; pruning and regenerating the
  lockfile is a separate, low-risk follow-up after the tooling/live-test dependency set is confirmed.

## Historical references

`docs/rebuild/**` checkpoints, audits and `PARITY.md` describe the retired tooling and parity
evidence. They are retained as historical records; `tools/parity/**` and the freeze checker no
longer exist.
