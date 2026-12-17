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
 *
 * The view (`liked`, `likeCount`, `comments`) belongs to the photo id passed to
 * the hook; the mutators take the photo id supplied by the viewer, so navigating
 * inside the lightbox can never write to the previously opened photo.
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

/** Fallback when localStorage is blocked (private mode / embedded webview). */
let memorySessionId: string | null = null

/** Stable per-browser session id; the like RPC keys off it. */
function readSessionId(): string {
  if (typeof window === 'undefined') return 'server'
  try {
    const existing = window.localStorage.getItem(SESSION_KEY)
    if (existing) return existing
  } catch {
    // Storage can be unavailable (private mode / blocked third-party storage).
  }
  if (memorySessionId) return memorySessionId
  const created =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `session-${Date.now()}-${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')}`
  memorySessionId = created
  try {
    window.localStorage.setItem(SESSION_KEY, created)
  } catch {
    // Keep the in-memory id; likes still work for this page session.
  }
  return created
}

export type { PhotoEngagementView }

interface EngagementSnapshot {
  liked: boolean
  likeCount: number
  comments: ViewerComment[]
}

/** Query key for one viewer photo + this browser's engagement session. */
function engagementKey(photoId: string | null, sessionId: string) {
  return ['photo-engagement', photoId, sessionId] as const
}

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
 * Engagement for the displayed photo. Pass `null` when the lightbox is closed.
 */
export function usePhotoEngagement(photoId: string | null): PhotoEngagementView {
  const queryClient = useQueryClient()
  const sessionId = useMemo(() => readSessionId(), [])

  const query = useQuery({
    queryKey: engagementKey(photoId, sessionId),
    enabled: photoId !== null,
    queryFn: async (): Promise<EngagementSnapshot> => {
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
    mutationFn: (targetPhotoId: string) => togglePhotoLike(targetPhotoId, sessionId),
    onSuccess: (result, targetPhotoId) => {
      queryClient.setQueryData<EngagementSnapshot>(
        engagementKey(targetPhotoId, sessionId),
        previous => ({
          liked: result.liked,
          likeCount: result.likesCount,
          comments: previous?.comments ?? [],
        })
      )
    },
  })

  const commentMutation = useMutation({
    mutationFn: (input: { photoId: string; author: string; content: string }) =>
      addPhotoComment({
        photoKey: input.photoId,
        author: input.author,
        content: input.content,
        sessionId,
      }),
    onSuccess: (_created, input) => {
      void queryClient.invalidateQueries({ queryKey: engagementKey(input.photoId, sessionId) })
    },
  })

  const toggleLike = useCallback(
    (targetPhotoId: string) => {
      likeMutation.mutate(targetPhotoId)
    },
    [likeMutation]
  )

  const submitComment = useCallback(
    async (
      targetPhotoId: string,
      payload: { author: string; content: string }
    ): Promise<boolean> => {
      const content = payload.content.trim()
      if (!content) return false
      try {
        await commentMutation.mutateAsync({
          photoId: targetPhotoId,
          author: payload.author.trim() || 'Guest',
          content,
        })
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
