/**
 * `/activity` route wrapper (lazy chunk): page + data-layer API.
 */
import { ActivityPage } from '@/features/activity'
import { useSocialImage } from '@/app/seo/usePageMeta'
import { activityApi } from './activity-api'

export function ActivityRoute() {
  useSocialImage()
  return <ActivityPage api={activityApi} />
}
