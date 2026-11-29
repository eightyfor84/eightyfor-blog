/**
 * Chronicl — post index helpers (CMS side)
 *
 * `data/posts/index.json` is indexVersion 2 (`{ indexVersion, posts: [...] }`).
 * The CMS historically addressed entries by id, so these helpers keep that
 * view: read maps the file to an id→entry record, write serialises the record
 * back in the versioned shape. Both the legacy v1 object and the v2 format
 * read back the same way.
 */
import {
  buildPostIndexFile,
  normalizePostIndex,
  postIndexById,
  type PostIndexEntry,
} from '@chronicle/shared/src/postIndex'
import { readJson, writeJson } from './dataAccess'

export type PostIndexMap = Record<string, PostIndexEntry>

/** Read the index as an id→entry map (empty when the file is missing). */
export async function readPostIndex(): Promise<PostIndexMap> {
  const raw = await readJson<unknown>('data/posts/index.json')
  return postIndexById(normalizePostIndex(raw))
}

/** Write the id→entry map back as the versioned, array-shaped file. */
export async function writePostIndex(map: PostIndexMap): Promise<boolean> {
  const entries = Object.entries(map).map(([id, entry]) => ({ ...entry, id }))
  return writeJson('data/posts/index.json', buildPostIndexFile(entries))
}

/** The primary collection membership of an entry, when it has one. */
export function primaryMembership(entry: PostIndexEntry | undefined) {
  const memberships = entry?.extensions?.collections
  if (!Array.isArray(memberships) || memberships.length === 0) return undefined
  return memberships.find((membership) => membership.primary) ?? memberships[0]
}
