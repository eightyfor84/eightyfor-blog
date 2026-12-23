import type { ActivityItem } from '../../plugins/types'
import type { RecentUpdates } from './recentUpdates'
import { resolvePostCoverUrl } from '../content/postCover'

export interface RecentActivityOptions {
  recentUpdates: RecentUpdates | null
  recentPosts: any[]
  posts?: any[]
  t: (key: string) => string
  locale: string
  dataSource?: any
  appChangelogUrl: string
  postUrl: (id: string) => string
}

/**
 * Build the unified recently-updated list used by the activity card.
 * Carousel recent mode consumes the exact same result, only filtering to
 * entries that carry an image (post cover or collection cover).
 */
export async function buildRecentActivityItems(options: RecentActivityOptions): Promise<ActivityItem[]> {
  const { recentUpdates, recentPosts, posts = recentPosts, t, locale, dataSource, appChangelogUrl, postUrl } = options
  const postById = new Map<string, any>()
  for (const post of [...recentPosts, ...posts]) {
    const id = String(post?.id || '').trim()
    if (id && !postById.has(id)) postById.set(id, post)
  }
  const postImage = (id: string): string | undefined => {
    const post = postById.get(String(id))
    const cover = String(post?.cover || '').trim()
    return cover ? resolvePostCoverUrl(cover, String(id)) : undefined
  }

  const items: ActivityItem[] = []
  if (recentUpdates) {
    if (recentUpdates.appUpdated) {
      items.push({
        tone: 'app',
        title: t('home.updatedApp') as string,
        href: appChangelogUrl,
        external: true,
      })
    }
    for (const post of recentUpdates.changedPosts) {
      items.push({
        tone: 'post',
        label: (post.isNew ? t('home.newPost') : t('home.updatedPost')) as string,
        title: post.title,
        href: postUrl(post.id),
        image: postImage(post.id),
      })
    }
    if (recentUpdates.deletedCount > 0) {
      items.push({
        tone: 'delete',
        title: t('home.deletedPosts').replace('{count}', String(recentUpdates.deletedCount)) as string,
      })
    }
  } else {
    for (const post of recentPosts.slice(0, 3)) {
      items.push({
        tone: 'post',
        label: t('home.recentPublished') as string,
        title: post.title,
        href: postUrl(post.id),
        image: postImage(post.id),
      })
    }
  }

  // Dispatch non-post data changes to plugin changeInterpreter. Their activity
  // items (for example a changed collection) can carry an image too.
  if (recentUpdates?.changedFiles?.length && dataSource) {
    const { interpretChanges } = await import('../../plugins')
    items.push(
      ...interpretChanges(recentUpdates.changedFiles, {
        dataSource,
        t,
        locale,
        root: recentUpdates.root,
        baseCommit: recentUpdates.baseCommit,
        yamlFileChanges: recentUpdates.yamlFileChanges,
      }),
    )
  }
  return items
}
