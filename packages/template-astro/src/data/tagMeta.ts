/**
 * Chronicle — tag metadata (`data/tags.yml`)
 *
 * Thin file-system wrapper around shared/tags.ts (the pure resolver). Cached by
 * mtime; a missing or malformed file means "no metadata", never a build error —
 * tags stay exactly as authored.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import {
  createTagResolver,
  normalizeTagMetadata,
  type TagMeta,
  type TagResolver,
} from '@chronicle/shared/src/tags'
import { resolveDataDir } from './dataDir'

let cache: { resolver: TagResolver; mtime: number } | null = null

/** The resolver for the current data directory (reloaded when tags.yml changes). */
export function loadTagResolver(): TagResolver {
  const file = path.join(resolveDataDir(), 'tags.yml')
  let mtime = 0
  try {
    mtime = fs.statSync(file).mtimeMs
  } catch {
    return createTagResolver([])
  }
  if (cache && cache.mtime === mtime) return cache.resolver

  let resolver = createTagResolver([])
  try {
    resolver = createTagResolver(normalizeTagMetadata(YAML.parse(fs.readFileSync(file, 'utf-8'))))
  } catch {
    /* malformed tags.yml → no metadata */
  }
  cache = { resolver, mtime }
  return resolver
}

/** Tag metadata in file order (for display helpers). */
export function getTagMetadata(): TagMeta[] {
  return loadTagResolver().tags
}
