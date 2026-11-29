import { reactive } from 'vue'
import { deleteFile, mkdir, readDir, readText, writeText } from '../../../data/dataAccess'
import { parseFrontmatter, stringifyFrontmatter } from '../markdown/useFrontmatter'
import { hashTranslationSource } from '@chronicle/shared/src/translations'

export interface TranslationDoc {
  locale: string
  path: string
  exists: boolean
  title: string
  body: string
  meta: Record<string, any>
  originalTitle: string
  originalBody: string
  stale: boolean
  saving: boolean
  pending?: boolean
  error: string
}

export function useTranslationDocuments(
  postId: () => string,
  shape: () => 'folder' | 'flat',
  kind: () => 'post' | 'page' = () => 'post',
) {
  const docs = reactive<Record<string, TranslationDoc>>({})
  const targetId = () => {
    const raw = postId()
    if (kind() !== 'page') return raw
    return raw === '__about__' ? 'about' : raw.replace(/^__page__:/, '')
  }
  const folderRoot = () => kind() === 'page' ? `data/pages/${targetId()}` : `data/posts/${postId()}`
  const flatRoot = () => kind() === 'page' ? 'data/pages' : 'data/posts'
  const pathFor = (locale: string) => shape() === 'folder'
    ? `${folderRoot()}/index.${locale}.md`
    : `${flatRoot()}/${targetId()}.${locale}.md`

  function ensure(locale: string): TranslationDoc {
    if (!docs[locale]) {
      docs[locale] = {
        locale, path: pathFor(locale), exists: false, title: '', body: '', meta: {},
        originalTitle: '', originalBody: '', stale: false, saving: false, error: '',
      }
      void load(locale)
    }
    return docs[locale]
  }

  async function load(locale: string) {
    const doc = docs[locale]
    if (!doc) return
    const raw = await readText(doc.path)
    if (raw === null || raw === undefined) return
    const parsed = parseFrontmatter(raw)
    doc.exists = true
    doc.meta = parsed.meta
    doc.title = String(parsed.meta.title || '')
    doc.body = parsed.content.replace(/^\n+/, '')
    doc.originalTitle = doc.title
    doc.originalBody = doc.body
  }

  function refreshStale(sourceBody: string) {
    const hash = hashTranslationSource(sourceBody)
    for (const doc of Object.values(docs)) doc.stale = !!doc.meta.sourceHash && doc.meta.sourceHash !== hash
  }

  async function save(locale: string, sourceBody: string): Promise<boolean> {
    const doc = docs[locale]
    if (!doc) return false
    if (doc.saving) {
      doc.pending = true
      return false
    }
    doc.saving = true
    doc.error = ''
    const savedTitle = doc.title
    const savedBody = doc.body
    try {
      if (!doc.exists) await mkdir(doc.path.slice(0, doc.path.lastIndexOf('/')))
      const meta = { ...doc.meta, title: savedTitle || targetId(), lang: locale, sourceHash: hashTranslationSource(sourceBody) }
      const ok = await writeText(doc.path, stringifyFrontmatter(meta, savedBody))
      if (!ok) throw new Error('Save failed')
      doc.meta = meta
      doc.exists = true
      doc.originalTitle = savedTitle
      doc.originalBody = savedBody
      doc.stale = false
      return true
    } catch (error: any) {
      doc.error = error?.message || String(error)
      return false
    } finally {
      doc.saving = false
      if (doc.pending) {
        doc.pending = false
        void save(locale, sourceBody)
      }
    }
  }

  async function discover(): Promise<string[]> {
    const locales = new Set<string>()
    try {
      if (shape() === 'folder') {
        const files = await readDir(folderRoot())
        for (const file of files) {
          const match = /^index\.([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.md$/.exec(file)
          if (match) locales.add(match[1])
        }
      } else {
        const files = await readDir(flatRoot())
        const prefix = `${targetId()}.`
        for (const file of files) {
          if (!file.startsWith(prefix) || !file.endsWith('.md')) continue
          const code = file.slice(prefix.length, -3)
          if (/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(code)) locales.add(code)
        }
      }
    } catch { /* no translations */ }
    for (const locale of locales) {
      ensure(locale)
      await load(locale)
    }
    return [...locales].sort()
  }

  async function revert(locale: string): Promise<boolean> {
    const doc = docs[locale]
    if (!doc) return false
    const raw = await readText(doc.path)
    if (raw === null || raw === undefined) {
      doc.exists = false
      doc.title = ''
      doc.body = ''
      doc.meta = {}
      doc.originalTitle = ''
      doc.originalBody = ''
      doc.stale = false
      return true
    }
    const parsed = parseFrontmatter(raw)
    doc.exists = true
    doc.meta = parsed.meta
    doc.title = String(parsed.meta.title || '')
    doc.body = parsed.content.replace(/^\n+/, '')
    doc.originalTitle = doc.title
    doc.originalBody = doc.body
    doc.stale = false
    return true
  }

  async function remove(locale: string): Promise<boolean> {
    const doc = docs[locale]
    if (!doc) return false
    if (doc.exists) {
      const ok = await deleteFile(doc.path)
      if (!ok) { doc.error = 'Delete failed'; return false }
    }
    delete docs[locale]
    return true
  }

  return { docs, ensure, load, refreshStale, save, discover, revert, remove }
}
