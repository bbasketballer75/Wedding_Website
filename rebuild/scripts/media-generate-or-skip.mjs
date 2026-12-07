#!/usr/bin/env node
/* global console, process */
/**
 * `build:prod` step: generate media derivatives, but never fail the deploy for it.
 *
 * Why this exists: `build:prod` runs `media:generate`, which needs `sharp`. A
 * native dependency failing to install or encode on a build machine would take
 * the whole deploy down, even though the committed derivative set and manifest
 * are already consistent and would serve correctly.
 *
 * So a generation failure is a loud warning, not a red build. The safety net is
 * `media --check`, which CI runs against the committed state: if the derivatives
 * or the manifest have actually drifted, that gate fails and the deploy stops.
 *
 * Exit code is always 0; the warning names the command to re-run locally.
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'media-optimize.mjs')

const result = spawnSync(process.execPath, [script, '--generate'], {
  stdio: 'inherit',
})

if (result.status !== 0) {
  console.warn(
    '[media] derivative generation failed - continuing with the committed derivative set.'
  )
  console.warn(
    '[media] Re-run `npm run media:generate` locally and commit the result to refresh it.'
  )
  console.warn(`[media] generator exited with status ${result.status ?? 'unknown'}.`)
}

process.exitCode = 0
