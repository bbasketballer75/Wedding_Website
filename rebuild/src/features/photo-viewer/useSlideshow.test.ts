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

  it('advances on consecutive ticks and arms one successor each time', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler })
    )

    act(() => result.current.toggle())
    expect(scheduler.scheduled).toHaveLength(1)

    act(() => scheduler.scheduled[0]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(1)
    expect(scheduler.scheduled).toHaveLength(2)
    expect(scheduler.scheduled[1]?.delayMs).toBe(4000)

    act(() => scheduler.scheduled[1]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(2)
    expect(scheduler.scheduled).toHaveLength(3)

    act(() => scheduler.scheduled[2]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(3)
    expect(scheduler.scheduled).toHaveLength(4)
    expect(result.current.isPlaying).toBe(true)
    expect(scheduler.scheduled.map(entry => entry.delayMs)).toEqual([4000, 4000, 4000, 4000])
  })

  it('keeps only the latest timer live across ticks', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler })
    )

    act(() => result.current.toggle())
    act(() => scheduler.scheduled[0]?.callback())
    expect(scheduler.scheduled).toHaveLength(2)

    // A timer that already fired must not advance again or arm a duplicate successor.
    act(() => scheduler.scheduled[0]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(1)
    expect(scheduler.scheduled).toHaveLength(2)
  })

  it('uses the latest onAdvance without resetting the timer', () => {
    const scheduler = makeScheduler()
    const first = vi.fn()
    const second = vi.fn()
    const { result, rerender } = renderHook(
      ({ onAdvance }: { onAdvance: () => void }) =>
        useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler }),
      { initialProps: { onAdvance: first } }
    )

    act(() => result.current.toggle())
    rerender({ onAdvance: second })
    expect(scheduler.scheduled).toHaveLength(1)
    expect(scheduler.cancelled).toHaveLength(0)

    act(() => scheduler.scheduled[0]?.callback())
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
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

  it('stop cancels the latest live timer and prevents further advances or schedules', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler })
    )

    act(() => result.current.toggle())
    act(() => scheduler.scheduled[0]?.callback())
    expect(scheduler.scheduled).toHaveLength(2)
    expect(scheduler.cancelled).toEqual([])

    act(() => result.current.stop())
    expect(result.current.isPlaying).toBe(false)
    expect(scheduler.cancelled).toEqual([2])

    const scheduledBefore = scheduler.scheduled.length
    act(() => scheduler.scheduled[1]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(1)
    expect(scheduler.scheduled).toHaveLength(scheduledBefore)
  })

  it('cancels the live timer and ignores late ticks after unmount', () => {
    const scheduler = makeScheduler()
    const onAdvance = vi.fn()
    const { result, unmount } = renderHook(() =>
      useSlideshow({ isOpen: true, photoCount: 3, onAdvance, ...scheduler })
    )

    act(() => result.current.toggle())
    act(() => scheduler.scheduled[0]?.callback())
    expect(scheduler.scheduled).toHaveLength(2)
    expect(scheduler.cancelled).toEqual([])

    unmount()
    expect(scheduler.cancelled).toEqual([2])

    act(() => scheduler.scheduled[1]?.callback())
    expect(onAdvance).toHaveBeenCalledTimes(1)
    expect(scheduler.scheduled).toHaveLength(2)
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
