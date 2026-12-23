/**
 * useCloudRelay — Local filesystem backend (Aurora)
 *
 * id (normally a readable slug) is the sole identifier. No allocateId, no validateId.
 * crypto.randomUUID() is the last-resort fallback when a slug can't be derived.
 * All operations go through dataAccess (IPC → main → fs).
 */

import { readJson, writeJson, readText, writeText, readDir, mkdir, uploadFile as writeFileData, safeFileName } from '../../../data/dataAccess'
import { slugify, uniqueSlug } from '@chronicle/shared/src/utils'
import { buildPostIndexFile, normalizePostIndex, postIndexById } from '@chronicle/shared/src/postIndex'
import YAML from 'yaml'

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export interface DraftMeta {
  title: string; tags: string[]; author: string; date?: string
  aiGenerated: boolean; cover?: string; font?: string; slideshow?: Record<string, any>
}

export interface ServerFile { name: string; url: string; path: string; thumb: string }

// ═══════════════════════════════════════════════════════════════
// Post index (slug-keyed)
// ═══════════════════════════════════════════════════════════════

async function getIndex(): Promise<Record<string, any>> {
  // indexVersion 2 file (`{ indexVersion, posts: [...] }`); the CMS works on an
  // id→entry view, so legacy and current shapes read the same way.
  return postIndexById(normalizePostIndex(await readJson('data/posts/index.json')))
}

async function saveIndex(map: Record<string, any>): Promise<void> {
  const entries = Object.entries(map).map(([id, entry]) => ({ ...entry, id }))
  await writeJson('data/posts/index.json', buildPostIndexFile(entries))
}

function deriveSlug(content: string): string {
  // Slug = directory name. Derive from title in frontmatter.
  const tm = content.match(/^title:\s*(.+)$/m)
  return slugify(tm?.[1]?.trim() || '')
}

// ═══════════════════════════════════════════════════════════════
// Post CRUD (slug-based)
// ═══════════════════════════════════════════════════════════════

/** Read a post by id (=slug) from posts/<id>/index.md. */
export async function fetchPost(id: string): Promise<Record<string, any> | null> {
  try {
    const content = await readText(`data/posts/${id}/index.md`)
    if (!content) return null
    const idx = await getIndex()
    return { ...(idx[id] || {}), id, content }
  } catch { return null }
}

/** List all posts from index.json. */
export async function fetchPostList(): Promise<Record<string, any>[]> {
  try {
    const idx = await getIndex()
    return Object.entries(idx).map(([id, e]: [string, any]) => ({ id, ...e }))
  } catch { return [] }
}

/**
 * Save a post to posts/<id>/index.md and update index.json.
 * id = slug. If no id, derive from content.
 */
export async function savePost(
  payload: { id?: string; content: string; status: string },
): Promise<Record<string, any> | null> {
  let id = payload.id
  try {
    if (!id) {
      console.log('[savePost] no id provided, deriving slug from content')
      id = deriveSlug(payload.content)
      console.log('[savePost] derived slug:', id)
      const idx = await getIndex()
      id = uniqueSlug(idx, id)
      console.log('[savePost] unique slug:', id)
      console.log('[savePost] calling mkdir data/posts/', id)
      await mkdir(`data/posts/${id}`)
      console.log('[savePost] mkdir done')
    }

    // About page is not a post and never belongs in posts/index.json.
    if (id === '__about__') {
      const aboutPath = 'data/pages/about/index.md'
      await mkdir('data/pages/about')
      const ok = await writeText(aboutPath, payload.content)
      if (!ok) { console.error('[savePost] writeText FAILED for', aboutPath); return null }
      return { id, status: payload.status }
    }

    console.log('[savePost] reading index.json')
    const idx = await getIndex()
    console.log('[savePost] index entries:', Object.keys(idx).length)
    idx[id] = {
      ...(idx[id] || {}),
      title: payload.content.match(/^title:\s*(.+)$/m)?.[1]?.trim() || 'untitled',
      date: payload.content.match(/^date:\s*(.+)$/m)?.[1]?.trim() || new Date().toISOString(),
      tags: payload.content.match(/^tags:\s*(.+)$/m)?.[1]?.trim()?.split(',').map(s => s.trim()).filter(Boolean) || [],
      status: payload.content.match(/^status:\s*(.+)$/m)?.[1]?.trim() || payload.status,
      summary: payload.content.match(/^summary:\s*(.+)$/m)?.[1]?.trim() || '',
      featured: /^featured:\s*true\s*$/m.test(payload.content),
    }
    console.log('[savePost] index entry updated:', JSON.stringify(idx[id]))

    // Always save index — Electron via IPC, browser via /api/post _index handler
    await saveIndex(idx)
    console.log('[savePost] saveIndex done')

    const filePath = `data/posts/${id}/index.md`
    console.log('[savePost] calling writeText:', filePath)
    const ok = await writeText(filePath, payload.content)
    console.log('[savePost] writeText returned:', ok)
    if (!ok) { console.error('[savePost] writeText FAILED for', filePath); return null }
    console.log('[savePost] ═══════ DONE: id=', id, 'slug=', id, '═══════')
    return { id, status: payload.status }
  } catch (e) { console.error('[savePost] EXCEPTION:', e); return null }
}

// ═══════════════════════════════════════════════════════════════
// About / Drafts / Media (unchanged)
// ═══════════════════════════════════════════════════════════════

export async function fetchAbout(): Promise<{ content: string; lastModified: string } | null> {
  try {
    let content = await readText('data/pages/about/index.md')
    // Pre-4.0 fallback: data/__about__/index.md
    if (!content || content.startsWith('<!DOCTYPE') || content.startsWith('<')) {
      content = await readText('data/__about__/index.md')
    }
    if (!content || content.startsWith('<!DOCTYPE') || content.startsWith('<')) {
      content = '---\ntitle: About\ndate: ' + new Date().toISOString().split('T')[0] + '\nstatus: published\n---\n\n'
      await mkdir('data/pages/about')
      await writeText('data/pages/about/index.md', content)
      console.log('[fetchAbout] created data/pages/about/index.md')
    }
    return { content, lastModified: new Date().toISOString() }
  } catch { return null }
}

export async function saveAbout(content: string): Promise<boolean> {
  console.log('[saveAbout] writing to data/pages/about/index.md, length:', content?.length ?? 0)
  try {
    await mkdir('data/pages/about')
    return await writeText('data/pages/about/index.md', content)
  } catch (e) { console.error('[saveAbout] failed:', e); return false }
}

// ═══════════════════════════════════════════════════════════════
// Generic page editor
// ═══════════════════════════════════════════════════════════════

const PAGE_FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

export async function resolvePageFile(id: string): Promise<{ path: string; type: 'article' | 'html' } | null> {
  const candidates = [
    { path: `data/pages/${id}/index.md`, type: 'article' as const },
    { path: `data/pages/${id}/index.html`, type: 'html' as const },
    { path: `data/pages/${id}.md`, type: 'article' as const },
    { path: `data/pages/${id}.html`, type: 'html' as const },
  ]
  for (const candidate of candidates) {
    const content = await readText(candidate.path)
    if (content !== null && content !== undefined) return candidate
  }
  return null
}

export async function fetchPage(id: string): Promise<{ id: string; content: string; type: 'article' | 'html' } | null> {
  try {
    const file = await resolvePageFile(id)
    if (!file) return null
    const content = await readText(file.path)
    if (content === null || content === undefined) return null
    return { id, content, type: file.type }
  } catch { return null }
}

/**
 * Save only the body; page frontmatter (title/type/visibility) is preserved.
 *
 * HTML pages keep their frontmatter too: writing the body alone made a saved
 * static page lose its title and fall back to `visibility: hidden`, which
 * removed its route.
 */
export async function savePage(id: string, content: string): Promise<boolean> {
  const file = await resolvePageFile(id)
  if (!file) return false
  try {
    const existing = (await readText(file.path)) || ''
    const existingMatch = existing.match(PAGE_FRONTMATTER_RE)
    const existingBody = (existingMatch ? existing.slice(existingMatch[0].length) : existing).replace(/^\r?\n+/, '')

    const incoming = String(content || '')
    const incomingMatch = incoming.match(PAGE_FRONTMATTER_RE)
    const body = (incomingMatch ? incoming.slice(incomingMatch[0].length) : incoming).replace(/^\r?\n+/, '')

    // Guard against a save firing before the editor has loaded its content.
    if (!body.trim() && existingBody.trim()) {
      throw new Error('Refusing to save an empty page body over existing content.')
    }

    let meta: Record<string, any> = {}
    try {
      meta = existingMatch ? (YAML.parse(existingMatch[1]) || {}) : {}
    } catch { meta = {} }
    if (!existingMatch && Object.keys(meta).length === 0) {
      // Plain hand-written HTML page: keep it exactly as it is.
      return await writeText(file.path, body)
    }
    const frontmatter = YAML.stringify(meta, { lineWidth: -1 }).trimEnd()
    return await writeText(file.path, `---\n${frontmatter}\n---\n\n${body}`)
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Refusing')) throw e
    return false
  }
}

function dk(id: string) { return `chronicle_draft_${id}` }
function dmk(id: string) { return `chronicle_draft_meta_${id}` }
function hk(id: string) { return `chronicle_history_${id}` }

export function saveDraft(id: string, content: string, meta: DraftMeta): void {
  try { localStorage.setItem(dk(id), content); localStorage.setItem(dmk(id), JSON.stringify(meta)) } catch {}
}
export function getDraft(id: string): { content: string; meta: DraftMeta } | null {
  try {
    const c = localStorage.getItem(dk(id)); if (!c) return null
    const m = localStorage.getItem(dmk(id))
    return { content: c, meta: m ? JSON.parse(m) : { title: '', tags: [], author: '', date: '', aiGenerated: false, font: 'sans', slideshow: {} } }
  } catch { return null }
}
export function clearDraft(id: string): void { try { localStorage.removeItem(dk(id)); localStorage.removeItem(dmk(id)) } catch {} }
export function saveHistory(id: string, h: Record<string, any>): void { try { sessionStorage.setItem(hk(id), JSON.stringify(h)) } catch {} }
export function getHistory(id: string): Record<string, any> | null { try { const r = sessionStorage.getItem(hk(id)); return r ? JSON.parse(r) : null } catch { return null } }
export function clearHistory(id: string): void { try { sessionStorage.removeItem(hk(id)) } catch {} }
/** Copy a file to a post directory — private asset. Returns the filename. */
export async function copyToPost(slug: string, file: File): Promise<string | null> {
  const rawName = (file as any).name || 'untitled'
  const dotIdx = rawName.lastIndexOf('.')
  const baseName = safeFileName(dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName)
  const ext = dotIdx > 0 ? rawName.slice(dotIdx) : ''
  const base = slug === '__about__' ? 'data/pages/about' : `data/posts/${slug}`

  // Ensure unique name in destination
  let safeName = baseName + ext
  try {
    const existing = await readDir(base)
    if (existing.includes(safeName)) {
      let n = 2
      while (existing.includes(`${baseName}-${n}${ext}`)) n++
      safeName = `${baseName}-${n}${ext}`
    }
  } catch { /* directory may not exist yet */ }

  try {
    await mkdir(base)
    const ok = await writeFileData(`${base}/${safeName}`, file)
    return ok ? safeName : null
  } catch { return null }
}

export async function uploadFile(file: File): Promise<string | null> {
  try {
    const safeName = safeFileName(file.name)
    const ok = await writeFileData(`data/assets/${safeName}`, file)
    return ok ? `/data/assets/${encodeURIComponent(safeName)}` : null
  } catch { return null }
}
export async function fetchServerFiles(): Promise<ServerFile[]> {
  try {
    const f = await readDir('data/assets')
    return f.map(n => ({ name: n, url: `/data/assets/${encodeURIComponent(n)}`, path: `/data/assets/${encodeURIComponent(n)}`, thumb: `/data/assets/${encodeURIComponent(n)}` }))
  } catch { return [] }
}
