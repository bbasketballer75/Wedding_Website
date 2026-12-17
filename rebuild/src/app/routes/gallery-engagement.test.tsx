import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryWrapper } from '@/shared/data/test-support/query-wrapper'
import { usePhotoEngagement } from './gallery-engagement'

const photoData = vi.hoisted(() => ({
  fetchPhotoLikeStatuses: vi.fn(),
  fetchPhotoComments: vi.fn(),
  togglePhotoLike: vi.fn(),
  addPhotoComment: vi.fn(),
}))

vi.mock('@/shared/data/photos', () => photoData)

const createdComment = {
  id: 'comment-1',
  photo_key: 'p1',
  author: 'Alice',
  content: 'Lovely',
  created_at: '2026-01-02T15:04:00.000Z',
  is_hidden: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  window.localStorage.clear()
  window.localStorage.setItem('gallery-engagement-session', 'session-1')
  photoData.fetchPhotoLikeStatuses.mockResolvedValue([])
  photoData.fetchPhotoComments.mockResolvedValue([])
  photoData.togglePhotoLike.mockResolvedValue({
    photoKey: 'p1',
    likesCount: 1,
    liked: true,
  })
  photoData.addPhotoComment.mockResolvedValue(createdComment)
})

describe('usePhotoEngagement (live gallery wiring)', () => {
  it('loads the like status and comments for the displayed photo', async () => {
    photoData.fetchPhotoLikeStatuses.mockResolvedValue([
      { photo_key: 'p1', likes_count: 5, liked: true },
    ])
    photoData.fetchPhotoComments.mockResolvedValue([createdComment])
    const { Wrapper } = createTestQueryWrapper()
    const { result } = renderHook(() => usePhotoEngagement('p1'), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.likeCount).toBe(5))
    expect(result.current.liked).toBe(true)
    expect(result.current.comments).toEqual([
      expect.objectContaining({ id: 'comment-1', author: 'Alice', content: 'Lovely' }),
    ])
    expect(photoData.fetchPhotoLikeStatuses).toHaveBeenCalledWith(['p1'], 'session-1')
    expect(photoData.fetchPhotoComments).toHaveBeenCalledWith('p1')
  })

  it('does not query until the lightbox has a photo', () => {
    const { Wrapper } = createTestQueryWrapper()
    renderHook(() => usePhotoEngagement(null), { wrapper: Wrapper })

    expect(photoData.fetchPhotoLikeStatuses).not.toHaveBeenCalled()
    expect(photoData.fetchPhotoComments).not.toHaveBeenCalled()
  })

  it('mutates the photo id supplied by the viewer, not the initially loaded one', async () => {
    const { Wrapper } = createTestQueryWrapper()
    const { result, rerender } = renderHook(
      ({ photoId }: { photoId: string | null }) => usePhotoEngagement(photoId),
      { initialProps: { photoId: 'p1' }, wrapper: Wrapper }
    )
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    photoData.togglePhotoLike.mockResolvedValue({
      photoKey: 'p2',
      likesCount: 8,
      liked: true,
    })
    photoData.fetchPhotoLikeStatuses.mockImplementation((keys: readonly string[]) =>
      Promise.resolve(keys.includes('p2') ? [{ photo_key: 'p2', likes_count: 8, liked: true }] : [])
    )
    act(() => result.current.toggleLike('p2'))

    await waitFor(() => expect(photoData.togglePhotoLike).toHaveBeenCalledWith('p2', 'session-1'))
    rerender({ photoId: 'p2' })
    await waitFor(() => expect(result.current.likeCount).toBe(8))
    expect(result.current.liked).toBe(true)
  })

  it('passes the trimmed author and content through and refreshes the comments', async () => {
    photoData.fetchPhotoComments.mockResolvedValueOnce([]).mockResolvedValueOnce([createdComment])
    const { Wrapper } = createTestQueryWrapper()
    const { result } = renderHook(() => usePhotoEngagement('p1'), { wrapper: Wrapper })
    await waitFor(() => expect(photoData.fetchPhotoComments).toHaveBeenCalledTimes(1))

    let didCreate = false
    await act(async () => {
      didCreate = await result.current.submitComment('p1', {
        author: '  Alice  ',
        content: '  Lovely  ',
      })
    })

    expect(didCreate).toBe(true)
    expect(photoData.addPhotoComment).toHaveBeenCalledWith({
      photoKey: 'p1',
      author: 'Alice',
      content: 'Lovely',
      sessionId: 'session-1',
    })
    await waitFor(() => expect(result.current.comments).toHaveLength(1))
  })

  it('falls back to Guest when no author is supplied', async () => {
    const { Wrapper } = createTestQueryWrapper()
    const { result } = renderHook(() => usePhotoEngagement('p1'), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    await act(async () => {
      await expect(
        result.current.submitComment('p1', { author: '   ', content: 'Hi' })
      ).resolves.toBe(true)
    })
    expect(photoData.addPhotoComment).toHaveBeenCalledWith(
      expect.objectContaining({ author: 'Guest', content: 'Hi' })
    )
  })

  it('returns false when the comment mutation fails', async () => {
    photoData.addPhotoComment.mockRejectedValue(new Error('boom'))
    const { Wrapper } = createTestQueryWrapper()
    const { result } = renderHook(() => usePhotoEngagement('p1'), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    await act(async () => {
      await expect(
        result.current.submitComment('p1', { author: 'Alice', content: 'Hi' })
      ).resolves.toBe(false)
    })
  })

  it('creates and persists a stable engagement session when none is stored', () => {
    window.localStorage.clear()
    const { Wrapper } = createTestQueryWrapper()
    renderHook(() => usePhotoEngagement(null), { wrapper: Wrapper })

    const stored = window.localStorage.getItem('gallery-engagement-session')
    expect(stored).toBeTruthy()
    expect(stored?.length).toBeGreaterThan(8)
  })
})
