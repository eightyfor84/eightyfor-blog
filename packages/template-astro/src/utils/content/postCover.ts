/**
 * Resolve a frontmatter `cover` value to a browser-facing URL.
 *
 * Supported values follow the same conventions as Markdown images:
 * - http(s) URL — used as written
 * - `asset://file.jpg` — shared media under data/assets/
 * - `/assets/file.jpg` or another root-relative path — used as written
 * - `file.jpg` / `./file.jpg` — an attachment beside the post's index.md
 *
 * The returned root-relative URL has no deploy base; ChronicleImage adds it.
 */
export function resolvePostCoverUrl(cover: unknown, postId: string): string {
  const raw = String(cover ?? '').trim()
  if (!raw) return ''
  if (/^(?:https?:)?\/\//i.test(raw) || /^data:/i.test(raw)) return raw
  if (raw.startsWith('asset://')) return '/assets/' + encodeURI(raw.slice(8))
  if (raw.startsWith('/data/assets/')) return '/assets/' + encodeURI(raw.slice('/data/assets/'.length))

  const dataPostsPrefix = `/data/posts/${postId}/`
  if (raw.startsWith(dataPostsPrefix)) {
    return `/post_attachment/${encodeURIComponent(postId)}/${encodeURI(raw.slice(dataPostsPrefix.length))}`
  }
  if (raw.startsWith('/')) return raw
  if (/^[a-z][\w+.-]*:/i.test(raw)) return ''

  const relative = raw.replace(/^\.?\/+/, '')
  if (!relative || relative.split('/').includes('..')) return ''
  return `/post_attachment/${encodeURIComponent(postId)}/${encodeURI(relative)}`
}
