/**
 * Entity store — the thin data seam behind the Chronicle managers.
 *
 * Managers keep their own UI (tags list, pages CRUD, profile editor) but read
 * and write through an entity descriptor instead of hard-coding a file path.
 * That keeps the interaction identical while making the same data reachable to
 * any schema-driven CMS that only knows `data/entities.json`.
 */
import YAML from 'yaml'
import { getEntity } from '@chronicle/shared/src/entities'
import { readDir, readText, writeText, deleteFile, mkdir } from './dataAccess'

/** Read the raw list payload for an entity (unparsed shape preserved). */
export async function readEntity(entityId: string): Promise<unknown> {
  const entity = getEntity(entityId)
  if (!entity) throw new Error(`unknown entity: ${entityId}`)
  const raw = (await readText(entity.collection.file)) || ''
  if (!raw.trim()) return entity.collection.rootKey ? { [entity.collection.rootKey]: [] } : []
  try {
    return entity.collection.format === 'json' ? JSON.parse(raw) : YAML.parse(raw)
  } catch (error) {
    throw new Error(`could not parse ${entity.collection.file}: ${(error as Error).message}`)
  }
}

/** Serialize a list payload back to the entity file. */
export async function writeEntity(entityId: string, payload: unknown): Promise<boolean> {
  const entity = getEntity(entityId)
  if (!entity) throw new Error(`unknown entity: ${entityId}`)
  const text =
    entity.collection.format === 'json'
      ? JSON.stringify(payload, null, 2) + '\n'
      : YAML.stringify(payload)
  return writeText(entity.collection.file, text)
}
// ── Directory-backed records (pages) ────────────────────────────────────────
// One record = one directory: `index.md` (source body) plus `index.<lang>.md`
// siblings. The Chronicle pages manager keeps its own UI; these helpers are the
// data seam, and the same shape is what an external schema-driven CMS reads.

type Meta = Record<string, any>

// Directory records use a fixed layout: index.md plus index.<lang>.md siblings.
// This is an implementation detail of the CMS, deliberately kept out of the
// entity contract (entities.json) so the manifest stays data-shape only.
const RECORD_BODY = 'index.md'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?/

function splitMarkdown(raw: string): { meta: Meta; body: string } {
  const text = raw || ''
  const match = text.match(FRONTMATTER_RE)
  if (!match) return { meta: {}, body: text }
  let meta: Meta = {}
  try {
    meta = (YAML.parse(match[1]) as Meta) || {}
  } catch {
    meta = {}
  }
  return { meta, body: text.slice(match[0].length) }
}

function joinMarkdown(meta: Meta, body: string): string {
  const front = YAML.stringify(meta || {}).trimEnd()
  return `---\n${front}\n---\n\n${(body || '').replace(/^\r?\n+/, '')}`
}

function dirCollection(entityId: string) {
  const entity = getEntity(entityId)
  if (!entity?.collection.dir) throw new Error(`entity ${entityId} is not directory-backed`)
  return entity.collection
}

/** Locale suffix of `index.<lang>.md`, or '' for the source file. */
function localeOf(name: string, bodyFile: string): string {
  if (name === bodyFile) return ''
  const match = name.match(/^index\.([^/]+)\.md$/i)
  return match ? match[1] : ''
}

export async function listEntityRecords(entityId: string): Promise<Array<Meta & { id: string }>> {
  const collection = dirCollection(entityId)
  const dir = collection.dir as string
  const entries = (await readDir(dir)) || []
  const records: Array<Meta & { id: string }> = []
  for (const name of entries) {
    if (!name || name.startsWith('.')) continue
    const files = (await readDir(`${dir}/${name}`)) || []
    const bodyFile = RECORD_BODY
    if (!files.includes(bodyFile)) {
      records.push({ id: name.replace(/\.md$/i, '') })
      continue
    }
    const raw = (await readText(`${dir}/${name}/${bodyFile}`)) || ''
    const { meta } = splitMarkdown(raw)
    records.push({ id: name, ...meta })
  }
  return records
}

export async function readEntityRecord(entityId: string, id: string): Promise<{ id: string; meta: Meta; body: string; translations: Record<string, { meta: Meta; body: string }> }> {
  const collection = dirCollection(entityId)
  const dir = `${collection.dir}/${id}`
  const bodyFile = RECORD_BODY
  const files = (await readDir(dir)) || []
  const raw = (await readText(`${dir}/${bodyFile}`)) || ''
  const { meta, body } = splitMarkdown(raw)
  const translations: Record<string, { meta: Meta; body: string }> = {}
  for (const name of files) {
    if (!name.endsWith('.md') || name === bodyFile) continue
    const locale = localeOf(name, bodyFile)
    if (!locale) continue
    const parsed = splitMarkdown((await readText(`${dir}/${name}`)) || '')
    translations[locale] = parsed
  }
  return { id, meta, body, translations }
}

export async function writeEntityRecord(
  entityId: string,
  id: string,
  record: { meta: Meta; body: string; translations?: Record<string, { meta: Meta; body: string }> },
): Promise<boolean> {
  const collection = dirCollection(entityId)
  const dir = `${collection.dir}/${id}`
  const bodyFile = RECORD_BODY
  let ok = await writeText(`${dir}/${bodyFile}`, joinMarkdown(record.meta, record.body))
  if (!ok) return false
  for (const [locale, value] of Object.entries(record.translations || {})) {
    ok = await writeText(`${dir}/index.${locale}.md`, joinMarkdown(value.meta, value.body))
    if (!ok) return false
  }
  return true
}
/** Create an empty directory-backed record (page) with its body file. */
export async function createEntityRecord(entityId: string, id: string, meta: Meta = {}): Promise<boolean> {
  const collection = dirCollection(entityId)
  const dir = `${collection.dir}/${id}`
  const bodyFile = RECORD_BODY
  const created = await mkdir(dir)
  if (!created) return false
  return writeText(`${dir}/${bodyFile}`, joinMarkdown(meta, ''))
}

/**
 * Delete a directory-backed record.
 * `keepAssets` leaves non-markdown files (images) in place — the pages manager
 * keeps attachments in the same folder, so a blind delete would drop them.
 */
export async function deleteEntityRecord(
  entityId: string,
  id: string,
  options: { keepAssets?: boolean } = {},
): Promise<boolean> {
  const collection = dirCollection(entityId)
  const dir = `${collection.dir}/${id}`
  const files = (await readDir(dir)) || []
  let ok = true
  for (const name of files) {
    if (!name.endsWith('.md') && !name.endsWith('.html')) continue
    ok = (await deleteFile(`${dir}/${name}`)) && ok
  }
  if (!options.keepAssets) {
    for (const name of files) {
      if (name.endsWith('.md') || name.endsWith('.html')) continue
      await deleteFile(`${dir}/${name}`)
    }
  }
  return ok
}
