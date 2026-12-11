import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSlideshow } from './useSlideshow'

function makeScheduler() {
  const scheduled: Array<{ callback: () => void; delayMs: number }> = []
  const cancelled: unknown[] = []
  return {
    scheduled,
    cancelled,
    schedule: (callback: () => void, delayMs: number) => {
      scheduled.push({ callback, delayMs })
      return scheduled.length
    },
    cancel: (handle: unknown) => {
      cancelled.push(handle)
    },
  }
}

describe('useSlideshow', () => {
  it('never auto-starts', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({
        isOpen: true,
        photoCount: 3,
        onAdvance,
        ...scheduler,
      })
    )
    expect(result.current.isPlaying).toBe(false)
    expect(scheduler.scheduled).toHaveLength(0)
  })

  it('advances on the interval once playing', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler })
    )

    act(() => result.current.toggle())
    expect(result.current.isPlaying).toBe(true)
    expect(scheduler.scheduled).toHaveLength(1)
    expect(scheduler.scheduled[0]?.delayMs).toBe(4000)

    act(() => scheduler.scheduled[0]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(1)
  })

  it('cancels the pending timer when stopped', () => {
    const scheduler = makeScheduler()
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance: vi.fn(), ...scheduler })
    )

    act(() => result.current.toggle())
    act(() => result.current.stop())
    expect(result.current.isPlaying).toBe(false)
    expect(scheduler.cancelled.length).toBeGreaterThan(0)
  })

  it('is unsupported with reduced motion and never schedules', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({
        isOpen: true,
        photoCount: 3,
        onAdvance,
        reducedMotion: true,
        ...scheduler,
      })
    )
    expect(result.current.isSupported).toBe(false)
    act(() => result.current.toggle())
    expect(scheduler.scheduled).toHaveLength(0)
  })

  it('is unsupported for a single photo', () => {
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 1, onAdvance: vi.fn() })
    )
    expect(result.current.isSupported).toBe(false)
  })

  it('stops when the viewer closes', () => {
    const scheduler = makeScheduler()
    const { result, rerender } = renderHook(
      ({ isOpen }: { isOpen: boolean }) =>
        useSlideshow({ isOpen, photoCount: 3, onAdvance: vi.fn(), ...scheduler }),
      { initialProps: { isOpen: true } }
    )

    act(() => result.current.toggle())
    expect(result.current.isPlaying).toBe(true)

    rerender({ isOpen: false })
    expect(result.current.isPlaying).toBe(false)
  })

  it('honours a custom interval', () => {
    const scheduler = makeScheduler()
    const { result } = renderHook(() =>
      useSlideshow({
        isOpen: true,
        photoCount: 2,
        onAdvance: vi.fn(),
        intervalMs: 1500,
        ...scheduler,
      })
    )
    act(() => result.current.toggle())
    expect(scheduler.scheduled[0]?.delayMs).toBe(1500)
  })
})
