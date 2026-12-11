# Legacy app retirement

The legacy app (`src/`) has not been deployed since the 2026-11-10 cutover. Production serves
`rebuild/dist` from the Netlify site `austin-jordyn-wedding` with base directory `rebuild`.

## What still depends on the legacy app

| Consumer | Depends on | Until |
|---|---|---|
| Rollback | Netlify deploy `6add764deeb33d037b6cf092` — an **immutable deploy artifact**, not the repo | 30-day window (~2026-12-10) |
| Parity oracle | `git tag legacy-freeze-2026-11-08` and the frozen `public/images/**` tree | Any future parity re-run |
| Cutover record | `docs/rebuild/**` references legacy paths and line numbers | Indefinitely (documentation) |
| `tools/parity/**` | Serves the frozen build as the oracle | Until the harness is retired |

Because rollback restores a deploy artifact, **repository edits to `src/` cannot break rollback**.
That is why the owner could safely authorise unfreezing it.

## Verified state (2026-12-05)

- `npx tsc --noEmit` (root) — exit 0
- `npm run lint` (root) — exit 0
- `node tools/check-legacy-freeze.mjs` — **Legacy freeze intact**, exit 0

The legacy app is healthy and unmodified. No retirement action was taken in this program.

## Retirement checklist (owner actions, after the rollback window)

1. Confirm the rollback window has closed and no rollback is pending.
2. Archive the frozen tree rather than deleting it: the tag `legacy-freeze-2026-11-08` is the
   oracle for any future parity question.
3. Retire `tools/parity/**` and the `Parity (legacy vs rebuild)` job in
   `.github/workflows/rebuild.yml` **together** — the job exists only to compare against the
   oracle.
4. Remove the legacy `src/`, `scripts/`, `tests/` trees and root configs only after step 3, and
   only with an explicit owner approval.
5. Drop the old shared Supabase project's wedding tables (already owner-approved cleanup; the
   project itself stays as the business backend).

**Nothing in this list was executed.** No legacy file was deleted, moved or modified.
