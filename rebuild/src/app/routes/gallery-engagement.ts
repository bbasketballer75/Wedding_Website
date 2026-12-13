/**
 * Live gallery engagement (likes + comments) for the photo the lightbox is showing.
 *
 * `useGalleryEngagement()` in the feature was a no-op stub, and `GalleryPage`
 * passed it to both the grid and the lightbox - so likes and comments did
 * nothing in production. The shared data layer already exposes the RPCs
 * (`toggle_photo_like_v2`, `create_photo_comment_v1`, `photo_comments` reads);
 * this wires them to the page through the feature's injected seam.
 *
 * Engagement is loaded per open photo rather than for the whole gallery: the
 * archive holds ~1,300 photos, so hydrating all of them would be wasteful.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import {
  addPhotoComment,
  fetchPhotoComments,
  fetchPhotoLikeStatuses,
  togglePhotoLike,
} from '@/shared/data/photos'
import type { ViewerComment } from '@/features/photo-viewer'
import type { PhotoEngagementView } from '@/features/gallery/data'

const SESSION_KEY = 'gallery-engagement-session'

/** Stable per-browser session id; the like RPC keys off it. */
function readSessionId(): string {
  if (typeof window === 'undefined') return 'server'
  const existing = window.localStorage.getItem(SESSION_KEY)
  if (existing) return existing
  const created =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `session-${Date.now()}-${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')}`
  window.localStorage.setItem(SESSION_KEY, created)
  return created
}

export type { PhotoEngagementView }

function toViewerComment(row: {
  id: string
  author: string | null
  content: string
  created_at: string | null
  is_hidden?: boolean | null
}): ViewerComment {
  return {
    id: row.id,
    author: row.author ?? 'Guest',
    content: row.content,
    timestamp: row.created_at
      ? new Date(row.created_at).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : '',
    ...(row.is_hidden === undefined || row.is_hidden === null ? {} : { is_hidden: row.is_hidden }),
  }
}

/**
 * Engagement for one photo. Pass `null` when the lightbox is closed.
 */
export function usePhotoEngagement(photoId: string | null): PhotoEngagementView {
  const queryClient = useQueryClient()
  const sessionId = useMemo(() => readSessionId(), [])
  const queryKey = ['photo-engagement', photoId, sessionId] as const

  const query = useQuery({
    queryKey,
    enabled: photoId !== null,
    queryFn: async () => {
      if (photoId === null) return { liked: false, likeCount: 0, comments: [] }
      const [statuses, commentRows] = await Promise.all([
        fetchPhotoLikeStatuses([photoId], sessionId),
        fetchPhotoComments(photoId),
      ])
      const status = statuses[0]
      return {
        liked: status?.liked ?? false,
        likeCount: Number(status?.likes_count ?? 0),
        comments: commentRows.map(toViewerComment),
      }
    },
  })

  const likeMutation = useMutation({
    mutationFn: async () => {
      if (photoId === null) throw new Error('no photo')
      return togglePhotoLike(photoId, sessionId)
    },
    onSuccess: result => {
      queryClient.setQueryData(queryKey, (previous: unknown) => {
        const base = (previous ?? {}) as { comments?: ViewerComment[] }
        return {
          liked: result.liked,
          likeCount: result.likesCount,
          comments: base.comments ?? [],
        }
      })
    },
  })

  const commentMutation = useMutation({
    mutationFn: async (content: string) => {
      if (photoId === null) throw new Error('no photo')
      return addPhotoComment({ photoKey: photoId, content, sessionId })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey })
    },
  })

  const toggleLike = useCallback(() => {
    likeMutation.mutate()
  }, [likeMutation])

  const submitComment = useCallback(
    async (content: string): Promise<boolean> => {
      try {
        await commentMutation.mutateAsync(content)
        return true
      } catch {
        return false
      }
    },
    [commentMutation]
  )

  return {
    liked: query.data?.liked ?? false,
    likeCount: query.data?.likeCount ?? 0,
    comments: query.data?.comments ?? [],
    isLoading: query.isLoading && photoId !== null,
    isSubmittingComment: commentMutation.isPending,
    toggleLike,
    submitComment,
  }
}
