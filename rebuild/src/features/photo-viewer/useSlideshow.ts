/**
 * Slideshow state for the photo lightbox.
 *
 * Deliberately not `setInterval`: each advance is a one-shot timer whose
 * callback arms the next timer while playback continues. Teardown only has to
 * cancel the single live timer, and tests inject a scheduler instead of using
 * fake timers.
 *
 * Accessibility contract:
 * - Never auto-starts; the visitor presses play.
 * - `prefers-reduced-motion` disables auto-advance entirely, so the control is
 *   not offered rather than silently ignored.
 * - Any navigation (arrow keys, prev/next, opening a modal) calls `stop()`,
 *   because an auto-advancing viewer that fights the user is worse than none.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export const DEFAULT_SLIDESHOW_INTERVAL_MS = 4000

export interface SlideshowOptions {
  /** The viewer is currently open. */
  isOpen: boolean
  /** How many photos are in the set; a single photo cannot advance. */
  photoCount: number
  /** Advance to the next photo. */
  onAdvance: () => void
  intervalMs?: number
  /** `prefers-reduced-motion`: auto-advance is not offered. */
  reducedMotion?: boolean
  /** Injectable scheduler (tests); defaults to `window.setTimeout`. */
  schedule?: (callback: () => void, delayMs: number) => unknown
  /** Injectable canceller (tests); defaults to `window.clearTimeout`. */
  cancel?: (handle: unknown) => void
}

export interface SlideshowState {
  isPlaying: boolean
  /** False when auto-advance must not run (reduced motion, or fewer than 2 photos). */
  isSupported: boolean
  toggle: () => void
  stop: () => void
}

const defaultSchedule = (callback: () => void, delayMs: number): unknown =>
  typeof window === 'undefined' ? undefined : window.setTimeout(callback, delayMs)

const defaultCancel = (handle: unknown): void => {
  if (typeof window !== 'undefined' && typeof handle === 'number') {
    window.clearTimeout(handle)
  }
}

export function useSlideshow({
  isOpen,
  photoCount,
  onAdvance,
  intervalMs = DEFAULT_SLIDESHOW_INTERVAL_MS,
  reducedMotion = false,
  schedule = defaultSchedule,
  cancel = defaultCancel,
}: SlideshowOptions): SlideshowState {
  const [wantsPlaying, setWantsPlaying] = useState(false)
  const isSupported = !reducedMotion && photoCount > 1
  // Derived, not stored: closing the viewer or losing support must stop playback
  // without an effect that calls setState. The lightbox mounts a fresh session
  // per open, so `wantsPlaying` resets naturally on reopen.
  const isPlaying = wantsPlaying && isOpen && isSupported

  // Keep the callback in a ref so a re-render cannot reset the pending timer.
  const onAdvanceRef = useRef(onAdvance)
  useEffect(() => {
    onAdvanceRef.current = onAdvance
  }, [onAdvance])

  useEffect(() => {
    if (!isPlaying) return

    // Re-arm after every tick. The token invalidates a callback once it has
    // fired (or when the effect is torn down), so only the live timer can
    // advance and schedule a successor.
    let cancelled = false
    let handle: unknown
    let liveToken: { fired: boolean } | null = null

    const arm = () => {
      const token = { fired: false }
      liveToken = token
      handle = schedule(() => {
        if (cancelled || token.fired || liveToken !== token) return
        token.fired = true
        onAdvanceRef.current()
        if (!cancelled && liveToken === token) arm()
      }, intervalMs)
    }

    arm()
    return () => {
      cancelled = true
      liveToken = null
      cancel(handle)
    }
  }, [isPlaying, intervalMs, schedule, cancel])

  const stop = useCallback(() => {
    setWantsPlaying(false)
  }, [])

  const toggle = useCallback(() => {
    setWantsPlaying(previous => !previous)
  }, [])

  return { isPlaying, isSupported, toggle, stop }
}
