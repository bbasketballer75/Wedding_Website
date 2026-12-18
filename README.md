# Austin & Jordyn — The Poradas Wedding Archive

Production: [www.theporadas.com](https://www.theporadas.com)

This repository now contains the production **rebuild** application only. The legacy app was
retired on 2026-12-18; its frozen source is preserved by tag `legacy-freeze-2026-11-08` and in
the archive recorded in [docs/rebuild/LEGACY_RETIREMENT.md](./docs/rebuild/LEGACY_RETIREMENT.md).

## Layout

- `rebuild/` — active React 19 + TypeScript + Vite application, tests and build scripts.
- `tests/e2e-live/` + `playwright.config.visual-prod.ts` — production visual/interaction suite.
- `workers/media-rewrite/` — Cloudflare Worker serving the R2 media CDN.
- `tools/` — contract validation, deployed-site checks, cutover checks, CI review helpers and
  live admin smoke.
- `contracts/` — route/content/schema contracts used by the rebuild tests.
- `docs/rebuild/` — current architecture, operations records and checkpoints.

## Development

```bash
cd rebuild
npm ci
npm run dev
```

Useful rebuild commands: `npm run lint`, `npm run typecheck`, `npm run test:run`,
`npm run build:prod`, `npm run build:seo:check`, `npm run perf:budgets`.

Root tooling commands: `npm run workbench:verify`, `npm run format:check`,
`npm run verify:deployed`, `npm run verify:admin:live`, `npm run test:visual:prod`.

## Deployment

Netlify builds `rebuild/` from `main` with base directory `rebuild` and publishes `rebuild/dist`.
Supabase migrations live in `supabase/migrations/`; cutover and migration checks use `tools/cutover/`.

See [rebuild/README.md](./rebuild/README.md) for the app details and
[docs/rebuild/ops/](./docs/rebuild/ops/) for runbooks.
