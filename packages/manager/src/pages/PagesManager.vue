<template>
  <div class="pages-manager" :class="{ embedded }">
    <EntityBrowser
      :title="legalOnly ? $t('pages.legalTitle') : $t('pages.title')"
      :hint="legalOnly ? $t('pages.legalHint') : $t('pages.hint')"
      :items="browserItems"
      :selected-id="selectedPageId"
      v-model:selected-ids="selectedIds"
      multi-select
      @delete-selected="deleteSelected"
      :search="search"
      :search-placeholder="$t('pages.search')"
      :filters="browserFilters"
      :active-filters="{ type: typeFilter, visibility: visibilityFilter }"
      :filter-label="$t('entityBrowser.filter')"
      :sorts="browserSorts"
      :sort-key="sortKey"
      :sort-dir="sortDir"
      :create-label="$t('pages.new')"
      :list-label="$t('pages.title')"
      :empty-text="$t('pages.empty')"
      @update:selected-id="selectById"
      @update:search="search = $event"
      @update:filter="onFilter"
      @update:sort="sortKey = $event"
      @update:sort-dir="sortDir = $event"
      @create="startCreate"
    >
      <template #actions>
        <button class="chr-fb-btn narrow" type="button" :title="$t('pages.refresh')" @click="load"><span class="icon-svg" v-html="Icons.refresh" /></button>
      </template>
      <template #detail>
        <section v-if="draft" class="pages-editor">
        <div class="editor-head">
          <h2>{{ draft.isNew ? $t('pages.new') : (draft.title || draft.id) }}</h2>
          <span v-if="draft.legacy" class="legacy-hint">{{ $t('pages.legacyHint') }}</span>
        </div>

        <div class="fields">
          <label class="field">
            <span>{{ $t('pages.id') }}</span>
            <input v-model.trim="draft.id" :disabled="!draft.isNew" :class="{ 'id-input--locked': !draft.isNew }" :placeholder="$t('pages.idPlaceholder')" spellcheck="false" />
          </label>
          <label class="field">
            <span>{{ $t('pages.name') }}</span>
            <input v-model="draft.title" :placeholder="$t('pages.titlePlaceholder')" />
          </label>
          <label class="field">
            <span>{{ $t('pages.type') }}</span>
            <select v-model="draft.type">
              <option value="article">{{ $t('pages.article') }}</option>
              <option value="html">{{ $t('pages.html') }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ $t('pages.visibility') }}</span>
            <select v-model="draft.visibility">
              <option value="visible">{{ $t('pages.visible') }}</option>
              <option value="hidden">{{ $t('pages.hidden') }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ $t('pages.showInNav') }}</span>
            <input v-model="draft.nav" type="checkbox" class="field-checkbox" :disabled="draft.visibility !== 'visible'" />
          </label>
          <label v-if="draft.nav" class="field">
            <span>{{ $t('pages.navIcon') }}</span>
            <IconPicker v-model="draft.navIcon" :placeholder="$t('pages.navIconPlaceholder')" />
          </label>
          <label v-if="draft.nav" class="field">
            <span>{{ $t('pages.navOrder') }}</span>
            <input v-model.number="draft.navOrder" type="number" min="0" step="1" :placeholder="$t('pages.navOrderPlaceholder')" />
          </label>
          <label class="field">
            <span>{{ $t('pages.language') }}</span>
            <select v-model="draft.lang">
              <option value="">{{ $t('pages.languageAuto') }}</option>
              <option value="en">English</option>
              <option value="zh-CN">中文（简体）</option>
            </select>
          </label>
        </div>

        <section v-if="draft.type === 'article'" class="profile-section">
          <div class="profile-section__head">
            <h3>{{ $t('pages.translations') }}</h3>
            <div class="translation-add">
              <LanguageSelect v-model="translationToAdd" :options="translationLocaleOptions" variant="ghost" :placeholder="$t('pages.chooseLanguage')" />
              <button class="chr-fb-btn narrow" type="button" :disabled="!translationToAdd" :title="$t('pages.addTranslation')" @click="addTranslation"><span class="icon-svg" v-html="Icons.plus" /></button>
            </div>
          </div>
          <div v-if="!translationLocales.length" class="empty-inline">{{ $t('pages.noTranslations') }}</div>
          <div v-for="locale in translationLocales" :key="locale" class="i18n-block">
            <div class="i18n-block__head">
              <strong>{{ localeLabel(locale) }}</strong>
              <button class="chr-fb-btn narrow" type="button" :title="$t('pages.removeTranslation')" @click="removeTranslation(locale)"><span class="icon-svg" v-html="Icons.trash" /></button>
            </div>
            <label class="field">
              <span>{{ $t('pages.translationTitle') }}</span>
              <input v-model="draft.translationTitles[locale]" :placeholder="draft.title || draft.id" />
            </label>
          </div>
        </section>

        <div class="content-head">
          <h3>{{ $t('pages.content') }}</h3>
          <button v-if="!draft.isNew" type="button" class="chr-fb-btn" @click="openPageEditor">{{ $t('pages.editContent') }}</button>
        </div>
        <p class="content-hint">{{ $t('pages.contentHint') }}</p>

        <div class="editor-actions">
          <button type="button" class="chr-fb-btn primary" :disabled="saving" @click="save">{{ $t('pages.save') }}</button>
          <button type="button" class="chr-fb-btn" @click="cancel">{{ $t('pages.cancel') }}</button>
          <button v-if="!draft.isNew" type="button" class="chr-fb-btn chr-fb-btn--danger" @click="removePage">{{ $t('pages.delete') }}</button>
        </div>
        <p v-if="error" class="error">{{ error }}</p>
      </section>
      <section v-else class="pages-editor empty-editor">{{ $t('pages.select') }}</section>
      </template>
    </EntityBrowser>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import YAML from 'yaml'
import { readDir, readDirEntries, readText, writeText, mkdir, deleteDir, deleteFile } from '../data/dataAccess'
import EntityBrowser from '../components/ui/EntityBrowser.vue'
import LanguageSelect from '../components/ui/LanguageSelect.vue'
import IconPicker from '../components/ui/IconPicker.vue'
import { Icons } from '../utils/icons'
import { normalizePostLocale, hashTranslationSource } from '@chronicle/shared/src/translations'
import { LANGUAGE_CATALOG, getLanguageLabel, normalizeLanguageCode } from '../data/languages'

const { t } = useI18n()

interface PageEntry {
  id: string
  title: string
  type: 'article' | 'html'
  visibility: 'visible' | 'hidden'
  nav: boolean
  navOrder: number | ''
  navIcon: string
  body: string
  /** File to write back (folder index.md/html or flat file). */
  filePath: string
  legacy?: boolean
}

interface PageDraft {
  id: string
  title: string
  type: 'article' | 'html'
  visibility: 'visible' | 'hidden'
  nav: boolean
  navOrder: number | ''
  navIcon: string
  lang: string
  translationTitles: Record<string, string>
  body: string
  filePath: string
  legacy: boolean
  isNew: boolean
  originalRaw?: string
}

const props = withDefaults(defineProps<{ legalOnly?: boolean; embedded?: boolean }>(), {
  legalOnly: false,
  embedded: false,
})
const PAGES_DIR = 'data/pages'
const PAGE_ID_RE = /^[a-z0-9][a-z0-9-]*$/
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

const pages = ref<PageEntry[]>([])
const draft = ref<PageDraft | null>(null)
const loading = ref(false)
const saving = ref(false)
const search = ref('')
const typeFilter = ref('')
const visibilityFilter = ref('')
const sortKey = ref('title')
const sortDir = ref<'asc' | 'desc'>('asc')
const selectedPageId = ref('')
const selectedIds = ref<string[]>([])

const browserFilters = computed(() => [
  {
    key: 'type',
    label: t('pages.type'),
    allLabel: t('pages.all'),
    options: [
      { value: 'article', label: t('pages.article') },
      { value: 'html', label: t('pages.html') },
    ],
  },
  {
    key: 'visibility',
    label: t('pages.visibility'),
    allLabel: t('pages.all'),
    options: [
      { value: 'visible', label: t('pages.visible') },
      { value: 'hidden', label: t('pages.hidden') },
    ],
  },
])
const browserSorts = computed(() => [
  { key: 'title', label: t('pages.name') },
  { key: 'type', label: t('pages.type') },
  { key: 'visibility', label: t('pages.visibility') },
])
const filteredPages = computed(() => {
  const needle = search.value.trim().toLowerCase()
  return pages.value
    .filter((page) => !typeFilter.value || page.type === typeFilter.value)
    .filter((page) => !visibilityFilter.value || page.visibility === visibilityFilter.value)
    .filter((page) => !needle || `${page.title} ${page.id}`.toLowerCase().includes(needle))
    .sort((a, b) => {
      const value = (page: PageEntry) => {
        if (sortKey.value === 'type') return page.type
        if (sortKey.value === 'visibility') return page.visibility
        return page.title || page.id
      }
      return String(value(a)).localeCompare(String(value(b)), undefined, { sensitivity: 'base' }) * (sortDir.value === 'asc' ? 1 : -1)
    })
})
const browserItems = computed(() => filteredPages.value.map((page) => ({
  id: page.id,
  title: page.title || page.id,
  subtitle: page.id,
  image: '',
  badge: page.visibility === 'visible' ? t('pages.visible') : t('pages.hidden'),
  deletable: true,
})))
const error = ref('')
const translationToAdd = ref('')
const removedTranslationLocales = ref<string[]>([])

const translationLocales = computed(() => {
  const titles = draft.value?.translationTitles || {}
  return Object.keys(titles).sort((a, b) => localeLabel(a).localeCompare(localeLabel(b)))
})

const translationLocaleOptions = computed(() => {
  const source = normalizePostLocale(draft.value?.lang)
  const titles = draft.value?.translationTitles || {}
  return LANGUAGE_CATALOG.filter((item) =>
    item.code !== source
    && !titles[item.code],
  )
})

function localeLabel(locale: string): string {
  return getLanguageLabel(locale)
}

function addTranslation() {
  const locale = normalizeLanguageCode(translationToAdd.value)
  if (!draft.value || !locale) return
  if (!draft.value.translationTitles[locale]) draft.value.translationTitles[locale] = ''
  removedTranslationLocales.value = removedTranslationLocales.value.filter((item) => item !== locale)
  translationToAdd.value = ''
}

function removeTranslation(locale: string) {
  if (!draft.value) return
  delete draft.value.translationTitles[locale]
  if (!removedTranslationLocales.value.includes(locale)) removedTranslationLocales.value.push(locale)
}

function isFolderPage(filePath: string): boolean {
  return /\/index\.(?:md|html)$/.test(filePath)
}

function translationPath(id: string, folder: boolean, locale: string): string {
  return folder ? `${PAGES_DIR}/${id}/index.${locale}.md` : `${PAGES_DIR}/${id}.${locale}.md`
}

function parseFile(raw: string): { data: Record<string, any>; body: string } {
  const match = raw.match(FRONTMATTER_RE)
  if (!match) return { data: {}, body: raw }
  let data: Record<string, any> = {}
  try {
    const parsed = YAML.parse(match[1])
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed
  } catch {
    /* malformed frontmatter: keep the body, drop the metadata */
  }
  return { data, body: raw.slice(match[0].length) }
}

function extFor(type: 'article' | 'html') {
  return type === 'html' ? 'html' : 'md'
}

async function load() {
  loading.value = true
  error.value = ''
  const list: PageEntry[] = []
  try {
    // Keep directories: folder-shaped pages (`data/pages/about/index.md`) are
    // the normal shape, and a files-only listing would hide them.
    const entries = (await readDirEntries(PAGES_DIR)) || []
    for (const entry of entries) {
      const name = entry.name
      if (!name || name.startsWith('.') || name.startsWith('_') || name === 'index.json') continue
      let id: string
      let filePath: string
      let sourceType: 'article' | 'html' = 'article'
      if (entry.type === 'dir') {
        id = name
        const mdPath = `${PAGES_DIR}/${name}/index.md`
        const htmlPath = `${PAGES_DIR}/${name}/index.html`
        const mdRaw = await readText(mdPath)
        if (mdRaw !== null && mdRaw !== undefined) {
          filePath = mdPath
          sourceType = 'article'
        } else {
          const htmlRaw = await readText(htmlPath)
          if (htmlRaw === null || htmlRaw === undefined) continue
          filePath = htmlPath
          sourceType = 'html'
        }
      } else if (name.endsWith('.md') || name.endsWith('.html')) {
        const ext = name.endsWith('.html') ? 'html' : 'md'
        id = name.slice(0, -(ext.length + 1))
        if (!id || id.includes('.')) continue
        filePath = `${PAGES_DIR}/${name}`
        sourceType = ext === 'html' ? 'html' : 'article'
      } else {
        continue
      }
      const raw = await readText(filePath)
      if (raw === null || raw === undefined) continue
      const { data } = parseFile(raw)
      const type = sourceType === 'html' || data.type === 'html' ? 'html' : 'article'
      const visibility = data.visibility === 'visible'
        ? 'visible'
        : data.visibility === 'hidden'
          ? 'hidden'
          : data.status === 'published' || (id === 'about' && data.status !== 'draft')
            ? 'visible'
            : 'hidden'
      const navOrder = Number(data.navOrder)
      list.push({
        id,
        title: String(data.title || (id === 'about' ? 'About' : id)),
        type,
        visibility,
        nav: data.nav === true || data.nav === 'true',
        navOrder: Number.isFinite(navOrder) ? navOrder : '',
        navIcon: String(data.navIcon || ''),
        body: '',
        filePath,
      })
    }

    // Pre-4.0 about page fallback (data/__about__/index.md).
    if (!list.some((entry) => entry.id === 'about')) {
      const legacyRaw = await readText('data/__about__/index.md')
      if (legacyRaw) {
        const { data } = parseFile(legacyRaw)
        list.push({
          id: 'about',
          title: String(data.title || 'About'),
          type: 'article',
          visibility: data.status === 'draft' ? 'hidden' : 'visible',
          nav: data.nav === true || data.nav === 'true',
          navOrder: Number.isFinite(Number(data.navOrder)) ? Number(data.navOrder) : '',
          navIcon: String(data.navIcon || ''),
          body: '',
          filePath: 'data/__about__/index.md',
          legacy: true,
        })
      }
    }

    list.sort((a, b) => (a.id === 'about' ? -1 : b.id === 'about' ? 1 : a.id.localeCompare(b.id)))
    pages.value = list
  } catch (e) {
    error.value = String((e as Error)?.message || e)
  } finally {
    loading.value = false
  }
}

function openPageEditor() {
  if (!draft.value?.id) return
  window.open(`/editor?id=${encodeURIComponent(`__page__:${draft.value.id}`)}`, '_blank')
}

async function loadTranslationTitles(id: string, folder: boolean): Promise<Record<string, string>> {
  const titles: Record<string, string> = {}
  const codeRe = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/
  try {
    if (folder) {
      const files = (await readDir(`${PAGES_DIR}/${id}`)) || []
      for (const name of files) {
        const match = /^index\.(.+)\.md$/.exec(name)
        if (!match || !codeRe.test(match[1])) continue
        const raw = await readText(`${PAGES_DIR}/${id}/${name}`)
        if (raw === null || raw === undefined) continue
        titles[match[1]] = String(parseFile(raw).data.title || '')
      }
    } else {
      const files = (await readDir(PAGES_DIR)) || []
      const prefix = `${id}.`
      for (const name of files) {
        if (!name.startsWith(prefix) || !name.endsWith('.md')) continue
        const code = name.slice(prefix.length, -3)
        if (!codeRe.test(code)) continue
        const raw = await readText(`${PAGES_DIR}/${name}`)
        if (raw === null || raw === undefined) continue
        titles[code] = String(parseFile(raw).data.title || '')
      }
    }
  } catch {
    // unreadable page folder: no translations
  }
  return titles
}

async function select(page: PageEntry) {
  selectedPageId.value = page.id
  const raw = (await readText(page.filePath)) || ''
  const { data, body } = parseFile(raw)
  const folder = isFolderPage(page.filePath)
  const translationTitles = await loadTranslationTitles(page.id, folder)
  removedTranslationLocales.value = []
  draft.value = {
    id: page.id,
    title: page.title,
    type: page.type,
    visibility: page.visibility,
    nav: page.nav,
    navOrder: page.navOrder,
    navIcon: page.navIcon,
    lang: normalizePostLocale(data.lang) || '',
    translationTitles,
    body,
    filePath: page.filePath,
    legacy: page.legacy === true,
    isNew: false,
    originalRaw: raw,
  }
  error.value = ''
}

function startCreate() {  draft.value = {
    id: '',
    title: '',
    type: 'article',
    visibility: 'hidden',
    nav: false,
    navOrder: '',
    navIcon: '',
    lang: '',
    translationTitles: {},
    body: '',
    filePath: '',
    legacy: false,
    isNew: true,
  }
  removedTranslationLocales.value = []
  translationToAdd.value = ''
  selectedPageId.value = ''
  error.value = ''
}

function selectById(id: string) {
  const page = pages.value.find((entry) => entry.id === id)
  if (page) void select(page)
}

watch(() => draft.value?.visibility, (visibility) => {
  if (draft.value && visibility !== 'visible') draft.value.nav = false
})

function onFilter(key: string, value: string) {
  if (key === 'type') typeFilter.value = value
  if (key === 'visibility') visibilityFilter.value = value
}

function cancel() {
  draft.value = null
  selectedPageId.value = ''
  error.value = ''
}

function buildFrontmatter(current: PageDraft): string {
  let doc: YAML.Document
  if (current.isNew) {
    doc = new YAML.Document({})
  } else {
    const match = (current.originalRaw || '').match(FRONTMATTER_RE)
    doc = match ? YAML.parseDocument(match[1]) : new YAML.Document({})
  }
  doc.set('title', current.title.trim() || (current.id === 'about' ? 'About' : current.id))
  doc.set('type', current.type)
  doc.set('visibility', current.visibility)
  const showInNav = current.nav && current.visibility === 'visible'
  if (showInNav) doc.set('nav', true)
  else doc.delete('nav')
  const navOrder = Number(current.navOrder)
  if (showInNav && current.navOrder !== '' && Number.isFinite(navOrder)) {
    doc.set('navOrder', Math.max(0, Math.round(navOrder)))
  } else {
    doc.delete('navOrder')
  }
  const navIcon = String(current.navIcon || '').trim()
  if (showInNav && navIcon) doc.set('navIcon', navIcon)
  else doc.delete('navIcon')
  if (current.lang) doc.set('lang', current.lang)
  else doc.delete('lang')
  doc.delete('kind')
  doc.delete('format')
  doc.delete('status')
  doc.delete('effectiveDate')
  return doc.toString({ lineWidth: -1 }).trimEnd()
}

async function saveTranslationTitles(current: PageDraft, sourceBody: string, sourcePath: string) {
  if (current.type !== 'article') return
  const folder = /\/index\.md$/.test(sourcePath)
  for (const locale of Object.keys(current.translationTitles)) {
    const title = String(current.translationTitles[locale] || '').trim()
    if (!title) continue
    const target = translationPath(current.id, folder, locale)
    const existing = await readText(target)
    const parsed = existing ? parseFile(existing) : { data: {}, body: '' }
    const data = {
      ...parsed.data,
      title,
      lang: locale,
      sourceHash: hashTranslationSource(sourceBody),
    }
    const frontmatter = YAML.stringify(data, { lineWidth: -1 }).trimEnd()
    if (folder) await mkdir(`${PAGES_DIR}/${current.id}`)
    await writeText(target, `---\n${frontmatter}\n---\n\n${parsed.body.replace(/^\r?\n+/, '')}`)
  }
  for (const locale of removedTranslationLocales.value) {
    await deleteFile(translationPath(current.id, folder, locale))
  }
}

async function save() {
  const current = draft.value
  if (!current) return
  error.value = ''

  if (current.isNew) {
    if (!PAGE_ID_RE.test(current.id)) {
      error.value = 'Page id must use lowercase letters, digits and dashes.'
      return
    }
    if (pages.value.some((page) => page.id === current.id)) {
      error.value = t('pages.duplicateId')
      return
    }
  }

  const ext = extFor(current.type)
  let targetPath: string
  if (current.isNew || current.legacy) {
    targetPath = `${PAGES_DIR}/${current.id}/index.${ext}`
  } else if (current.filePath.endsWith('/index.md') || current.filePath.endsWith('/index.html')) {
    targetPath = current.filePath.replace(/index\.(?:md|html)$/, `index.${ext}`)
  } else {
    targetPath = current.filePath.replace(/\.(?:md|html)$/, `.${ext}`)
  }
  const previousPath = current.legacy ? '' : current.filePath

  saving.value = true
  try {
    const frontmatter = buildFrontmatter(current)
    const liveRaw = current.isNew ? '' : await readText(current.filePath)
    const liveBody = liveRaw ? parseFile(liveRaw).body : current.body
    const body = liveBody.replace(/^\r?\n+/, '')
    const content = `---\n${frontmatter}\n---\n\n${body}`
    await mkdir(`${PAGES_DIR}/${current.id}`)
    const ok = await writeText(targetPath, content)
    if (!ok) {
      error.value = 'Save failed.'
      return
    }
    await saveTranslationTitles(current, body, targetPath)
    if (previousPath && previousPath !== targetPath) {
      await deleteFile(previousPath)
    }
    if (current.legacy) {
      // The page now lives at pages/about; drop the legacy copy so the build
      // stops warning about both sources.
      await deleteDir('data/__about__')
    }
    await load()
    const saved = pages.value.find((entry) => entry.id === current.id)
    if (saved) await select(saved)
  } catch (e) {
    error.value = String((e as Error)?.message || e)
  } finally {
    saving.value = false
  }
}

async function deleteSelected(ids: string[], skipped = 0) {
  const targets = pages.value.filter(page => ids.includes(page.id))
  if (!targets.length) return
  const message = skipped > 0
    ? t('pages.confirmDeleteSelectedSkipped', { count: targets.length, skipped })
    : t('pages.confirmDeleteSelected', { count: targets.length })
  if (!window.confirm(message)) return
  error.value = ''
  try {
    for (const page of targets) {
      if (page.legacy) {
        await deleteDir('data/__about__')
      } else if (page.filePath.endsWith('/index.md') || page.filePath.endsWith('/index.html')) {
        await deleteDir(page.filePath.slice(0, page.filePath.lastIndexOf('/')))
      } else {
        await deleteFile(page.filePath)
      }
    }
    selectedIds.value = []
    draft.value = null
    await load()
  } catch (e) {
    error.value = String((e as Error)?.message || e)
  }
}

async function removePage() {
  const current = draft.value
  if (!current || current.isNew) return
  const name = current.title || current.id
  if (!window.confirm(t('pages.confirmDelete', { name }))) return
  error.value = ''
  try {
    if (current.legacy) {
      await deleteDir('data/__about__')
    } else if (current.filePath.endsWith('/index.md') || current.filePath.endsWith('/index.html')) {
      await deleteDir(current.filePath.slice(0, current.filePath.lastIndexOf('/')))
    } else {
      await deleteFile(current.filePath)
    }
    if (current.id === 'about') await deleteDir('data/__about__')
    selectedIds.value = selectedIds.value.filter(id => id !== current.id)
    draft.value = null
    await load()
  } catch (e) {
    error.value = String((e as Error)?.message || e)
  }
}

onMounted(async () => {
  await load()
})
</script>

<style scoped>
.pages-manager { display: flex; flex-direction: column; height: 100%; min-height: 0; padding: 1rem; overflow: hidden; box-sizing: border-box; background: transparent; }
.pages-manager.embedded { padding: 0; height: 100%; overflow: hidden; }
.pages-manager.embedded .pages-toolbar h1 { font-size: 1.1rem; }
.pages-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.pages-toolbar h1 { margin: 0 0 .25rem; font-size: 1.5rem; }
.muted { margin: 0; color: var(--comp-text-sec); font-size: .9rem; }
.toolbar-actions { display: flex; gap: .5rem; }
.page-behavior { display: flex; flex-wrap: wrap; gap: 1.25rem; padding: .75rem 1rem; border: 1px solid var(--border-color); border-radius: 12px; background: var(--comp-bg); }
.check-row { display: inline-flex; align-items: center; gap: .5rem; font-size: .88rem; color: var(--comp-text-pri); }
.pages-layout { display: grid; grid-template-columns: minmax(220px, 280px) 1fr; gap: 1rem; min-height: 0; }
.pages-list { display: flex; flex-direction: column; gap: .4rem; }
.page-item { display: grid; gap: .2rem; text-align: left; padding: .7rem .85rem; border-radius: 12px; border: 1px solid var(--border-color); background: var(--comp-bg); color: var(--comp-text-pri); cursor: pointer; }
.page-item:hover { background: var(--comp-bg-hvr, var(--hover)); }
.page-item.active { border-color: var(--accent); }
.page-title {}
.page-meta { font-size: .75rem; color: var(--comp-text-sec); }
.pages-editor { display: grid; gap: 1rem; align-content: start; padding: .75rem .25rem 1rem; border: none; border-radius: 0; background: transparent; min-width: 0; }
.empty-editor { color: var(--comp-text-sec); place-content: center; min-height: 240px; }
.editor-head { display: flex; align-items: baseline; gap: .75rem; flex-wrap: wrap; }
.editor-head h2 { margin: 0; font-size: 1.15rem; }
.content-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.content-head h3 { margin: 0; font-size: 1rem;}
.profile-section { display: grid; gap: .5rem; }
.profile-section__head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.profile-section__head h3 { margin: 0; font-size: .92rem; }
.empty-inline { color: var(--comp-text-sec); font-size: .82rem; }
.i18n-block { display: grid; gap: .5rem; padding: .5rem 0; }
.i18n-block__head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.translation-add { display: flex; align-items: center; gap: .35rem; }
.content-hint { margin: 0; color: var(--comp-text-sec); font-size: .82rem; }
.legacy-hint { font-size: .8rem; color: var(--featured); }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: .85rem; }
.field { display: grid; gap: .4rem; min-width: 0; }
.field span { font-size: .8rem; color: var(--comp-text-sec); }
.field input, .field select, .field textarea { font-size: .9rem; width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .4rem .6rem;}
.field .field-checkbox { width: 1.05rem; height: 1.05rem; padding: 0; border-radius: 4px; accent-color: var(--accent); justify-self: start; }
.field textarea { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .88rem; line-height: 1.5; resize: vertical; }
.id-input--locked { opacity: .62; color: var(--comp-text-sec); cursor: not-allowed; }
.editor-actions { display: flex; gap: .5rem; flex-wrap: wrap; }
.error { margin: 0; color: var(--status-error); font-size: .85rem; }
.warning { margin: 0; color: var(--status-warning); font-size: .85rem; }
.empty { color: var(--comp-text-sec); font-size: .9rem; padding: .5rem .2rem; }
@media (max-width: 860px) {
  .pages-layout { grid-template-columns: 1fr; }
}
</style>


