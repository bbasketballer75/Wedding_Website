import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertLiveDataBoundary } from './require-live-api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('assertLiveDataBoundary', () => {
  it('does nothing when a real boundary was injected', () => {
    expect(() => assertLiveDataBoundary('Guestbook', true)).not.toThrow()
  })

  it('does nothing in the vitest sandbox', () => {
    // import.meta.env.MODE is 'test' under vitest.
    expect(() => assertLiveDataBoundary('Guestbook', false)).not.toThrow()
  })

  it('does nothing when the parity harness flag is set', () => {
    vi.stubEnv('MODE', 'production')
    Object.defineProperty(window, '__E2E__', { configurable: true, value: true })
    expect(() => assertLiveDataBoundary('Guestbook', false)).not.toThrow()
    Reflect.deleteProperty(window, '__E2E__')
  })

  it('throws in production when no boundary was injected', () => {
    vi.stubEnv('MODE', 'production')
    expect(() => assertLiveDataBoundary('Guestbook', false)).toThrow(
      /refusing to serve fixture data/
    )
  })
})
