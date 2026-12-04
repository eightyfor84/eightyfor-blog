/**
 * Post-source lookup shared by the file-system adapter and the collections
 * plugin.
 *
 * `data/posts/index.json` is a cache: deleting a post file does not rewrite
 * it, and `astro build` does not rebuild the index (only `chronicle-gen` does).
 * An entry can therefore outlive its markdown — a "ghost" post that has no page
 * to link to. Everything that turns ids into links (lists, feeds, collection
 * trees, prev/next) resolves them through here.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Whether the markdown source for a post id still exists on disk. */
export function hasPostSource(dataDir: string, id: unknown): boolean {
  const postId = String(id ?? '').trim();
  if (!postId) return false;
  return (
    fs.existsSync(path.join(dataDir, 'posts', postId, 'index.md')) ||
    fs.existsSync(path.join(dataDir, 'posts', `${postId}.md`))
  );
}

/**
 * Drop post nodes whose source is gone, and groups that end up empty.
 * Collections themselves are kept — the tree renders its empty state instead.
 */
export function pruneGhostNodes(nodes: unknown, dataDir: string): any[] {
  const out: any[] = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue;
    const entry = node as Record<string, any>;
    if (entry.type === 'post') {
      if (hasPostSource(dataDir, entry.id)) out.push(entry);
      continue;
    }
    if (entry.type === 'group') {
      const children = pruneGhostNodes(entry.children, dataDir);
      if (children.length > 0) out.push({ ...entry, children });
      continue;
    }
    out.push(entry);
  }
  return out;
}
