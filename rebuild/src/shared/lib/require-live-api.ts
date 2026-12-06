/**
 * Refuse to serve fixture data in production.
 *
 * Several feature hooks accept an injected data API and fall back to a
 * deterministic fixture implementation when none is supplied. That fallback is
 * what makes unit tests and the parity harness deterministic, but it is a
 * production hazard: a route that forgets to inject a real adapter would render
 * invented guestbook messages and activity rows on the live archive with no
 * error anywhere.
 *
 * Every route currently injects a real adapter, so this changes nothing today.
 * It exists so that a future omission fails loudly instead of silently.
 */

/** True in vitest, in the parity harness, or when explicitly allowed. */
function isSandbox(): boolean {
  if (import.meta.env.MODE === 'test') return true
  if (import.meta.env.VITE_ALLOW_FIXTURE_FALLBACK === 'true') return true
  if (typeof window === 'undefined') return true
  return Boolean((window as Window & { __E2E__?: boolean }).__E2E__)
}

/**
 * Throw when a feature hook was given no data boundary outside a sandbox.
 *
 * @param feature human-readable feature name, used in the error message
 * @param injected whether the caller supplied a real boundary
 */
export function assertLiveDataBoundary(feature: string, injected: boolean): void {
  if (injected || isSandbox()) return
  throw new Error(
    `${feature}: no data API was injected. Routes must pass a real adapter; ` +
      'refusing to serve fixture data outside a test or parity sandbox.'
  )
}
