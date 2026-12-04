<template>
  <div class="footer-settings embedded">
    <div v-if="loading" class="empty">{{ $t('footer.loading') }}</div>
    <div v-else class="links">
      <CardListEditor
        :cards="displayCards"
        compact
        :show-image="false"
        :title="$t('footer.linksTitle')"
        :hint="$t('footer.linksHint')"
        :add-label="$t('footer.add')"
        :empty-text="$t('footer.empty')"
        :add-types="footerTypes"
        type-field="target"
        allow-repeated-types
        @add="openAdd"
        @edit="openEdit"
        @remove="remove"
        @move="move"
      />
      <p v-if="error" class="error">{{ error }}</p>
    </div>

    <ModalShell
      v-if="draftLink"
      :title="editingIndex === null ? $t('footer.newLink') : $t('footer.editLink')"
      size="small"
      @close="draftLink = null"
    >
        <div class="footer-modal-body">
          <label v-if="editingIndex !== null" class="field">
            <span>{{ $t('footer.target') }}</span>
            <select v-model="draftLink.target" @change="draftLink.value = ''">
              <option value="external">{{ $t('footer.external') }}</option>
              <option value="page">{{ $t('footer.page') }}</option>
              <option value="post">{{ $t('footer.post') }}</option>
            </select>
          </label>
          <div v-else class="field">
            <span>{{ $t('footer.target') }}</span>
            <strong class="target-chip font-medium">{{ targetLabel(draftLink.target) }}</strong>
          </div>
          <label class="field">
            <span>{{ $t('footer.label') }}</span>
            <input v-model="draftLink.label" :placeholder="$t('footer.labelPlaceholder')" />
          </label>
          <label v-if="draftLink.target === 'external'" class="field">
            <span>{{ $t('footer.url') }}</span>
            <input v-model="draftLink.value" placeholder="https://example.com" />
          </label>
          <label v-else-if="draftLink.target === 'page'" class="field">
            <span>{{ $t('footer.page') }}</span>
            <select v-model="draftLink.value">
              <option value="">{{ $t('footer.choosePage') }}</option>
              <option v-for="page in pages" :key="page.id" :value="page.id">
                {{ page.title }} ({{ page.type }})
              </option>
            </select>
          </label>
          <label v-else class="field">
            <span>{{ $t('footer.post') }}</span>
            <PostIdPicker v-model="draftLink.value" :placeholder="$t('footer.choosePost')" published-only />
          </label>
          <label v-if="draftLink.target === 'external'" class="check">
            <input v-model="draftLink.newTab" type="checkbox" />
            <span>{{ $t('footer.newTab') }}</span>
          </label>

          <div class="footer-i18n">
            <div class="footer-i18n__head">
              <span>{{ $t('footer.translations') }}</span>
              <div class="footer-i18n__add">
                <LanguageSelect
                  v-model="translationToAdd"
                  :options="languageOptions"
                  :placeholder="$t('footer.chooseLanguage')"
                />
                <button type="button" class="chr-fb-btn narrow" :title="$t('footer.addTranslation')" :disabled="!translationToAdd" @click="addTranslation">
                  <span class="icon-svg" v-html="Icons.plus" />
                </button>
              </div>
            </div>
            <p class="footer-i18n__hint">{{ $t('footer.translationsHint') }}</p>
            <div v-if="!translationLocales.length" class="footer-i18n__empty">{{ $t('footer.noTranslations') }}</div>
            <div v-for="locale in translationLocales" :key="locale" class="footer-i18n__row">
              <strong>{{ languageLabel(locale) }}</strong>
              <input v-model="draftLink.labels[locale]" :placeholder="$t('footer.translationPlaceholder')" />
              <button type="button" class="chr-fb-btn narrow" :title="$t('footer.removeTranslation')" @click="removeTranslation(locale)">
                <span class="icon-svg" v-html="Icons.trash" />
              </button>
            </div>
          </div>
        </div>
        <template #footer>
          <button type="button" class="chr-fb-btn" @click="draftLink = null">{{ $t('footer.cancel') }}</button>
          <button type="button" class="chr-fb-btn primary" :disabled="!draftLink.label.trim() || !draftLink.value.trim()" @click="applyDraft">{{ $t('footer.save') }}</button>
        </template>
    </ModalShell>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import YAML from 'yaml'
import { readDirEntries, readText } from '../data/dataAccess'
import CardListEditor from '../components/ui/CardListEditor.vue'
import ModalShell from '../components/modals/ModalShell.vue'
import PostIdPicker from '../components/PostIdPicker.vue'
import LanguageSelect from '../components/ui/LanguageSelect.vue'
import { getLanguageLabel, getLanguageOptions } from '../data/languages'
import { Icons } from '../utils/icons'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{ modelValue?: FooterLink[]; embedded?: boolean }>(), {
  modelValue: () => [],
  embedded: true,
})
const emit = defineEmits<{ 'update:modelValue': [value: FooterLink[]] }>()

interface FooterLink {
  _localId?: string
  label: string
  labels: Record<string, string>
  target: 'external' | 'page' | 'post'
  value: string
  newTab: boolean
}
interface Option { id: string; title: string; type?: string; visibility?: string }

const { t } = useI18n()
const links = ref<FooterLink[]>([])
const pages = ref<Option[]>([])
const loading = ref(true)
const error = ref('')
const draftLink = ref<FooterLink | null>(null)
const editingIndex = ref<number | null>(null)
const translationToAdd = ref('')
const languageOptions = getLanguageOptions()

const translationLocales = computed(() => Object.keys(draftLink.value?.labels || {}).sort())
function languageLabel(locale: string) { return getLanguageLabel(locale) }
function addTranslation() {
  const locale = translationToAdd.value
  if (!draftLink.value || !locale) return
  if (!(locale in draftLink.value.labels)) draftLink.value.labels[locale] = ''
  translationToAdd.value = ''
}
function removeTranslation(locale: string) {
  if (!draftLink.value) return
  delete draftLink.value.labels[locale]
}

const footerTypes = computed(() => [
  { value: 'external', label: t('footer.external') },
  { value: 'page', label: t('footer.page') },
  { value: 'post', label: t('footer.post') },
])

function syncLinks(value: FooterLink[] | undefined) {
  links.value = (Array.isArray(value) ? value : []).map((link, index) => ({
    _localId: link._localId || `f_${index}_${Math.random().toString(36).slice(2, 7)}`,
    label: String(link.label || ''),
    labels: normalizeLabels(link.labels),
    target: link.target === 'page' || link.target === 'post' ? link.target : 'external',
    value: String(link.value || ''),
    newTab: link.newTab !== false,
  }))
}

function normalizeLabels(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([locale, label]) => locale && typeof label === 'string' && label.trim())
      .map(([locale, label]) => [locale, String(label).trim()]),
  )
}

watch(() => props.modelValue, syncLinks, { immediate: true, deep: true })

const displayCards = computed(() => links.value.map((link) => ({
  _localId: link._localId || '',
  name: link.label || '—',
  intro: `${targetLabel(link.target)} · ${link.value || '—'}`,
})))

function targetLabel(target: FooterLink['target']) {
  if (target === 'page') return t('footer.page')
  if (target === 'post') return t('footer.post')
  return t('footer.external')
}

function emitUpdate() {
  emit('update:modelValue', links.value.map(({ _localId, labels, ...link }) => {
    const clean = normalizeLabels(labels)
    return { ...link, ...(Object.keys(clean).length ? { labels: clean } : {}) }
  }))
}

function newLink(): FooterLink {
  return {
    _localId: `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    label: '',
    labels: {},
    target: 'external',
    value: '',
    newTab: true,
  }
}

function openAdd(target?: string) {
  editingIndex.value = null
  draftLink.value = newLink()
  if (target === 'page' || target === 'post') draftLink.value.target = target
}

function openEdit(index: number) {
  const link = links.value[index]
  if (!link) return
  editingIndex.value = index
  draftLink.value = { ...link, labels: { ...link.labels } }
}

function applyDraft() {
  const draft = draftLink.value
  if (!draft || !draft.label.trim() || !draft.value.trim()) return
  if (editingIndex.value === null) links.value.push(draft)
  else links.value[editingIndex.value] = draft
  draftLink.value = null
  editingIndex.value = null
  emitUpdate()
}

function remove(index: number) {
  links.value.splice(index, 1)
  emitUpdate()
}

function move(from: number, to: number) {
  if (from === to) return
  const [item] = links.value.splice(from, 1)
  if (item) links.value.splice(to, 0, item)
  emitUpdate()
}

function parsePage(raw: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(raw)
  if (!match) return {}
  try {
    const data = YAML.parse(match[1])
    return data && typeof data === 'object' ? data : {}
  } catch { return {} }
}

async function loadOptions() {
  try {
    // Folder-shaped pages are directories; a files-only listing would skip them.
    const entries = (await readDirEntries('data/pages')) || []
    const found: Option[] = []
    for (const entry of entries) {
      const name = entry.name
      if (!name || name.startsWith('.') || name.startsWith('_')) continue
      const isDir = entry.type === 'dir'
      const id = name.replace(/\.(?:md|html)$/, '')
      let filePath = isDir ? `data/pages/${name}/index.md` : `data/pages/${name}`
      let raw = await readText(filePath)
      if ((raw === null || raw === undefined) && isDir) {
        filePath = `data/pages/${name}/index.html`
        raw = await readText(filePath)
      }
      if (!raw) continue
      const data = parsePage(raw)
      if (data.visibility === 'hidden' || data.status === 'draft') continue
      found.push({
        id,
        title: String(data.title || id),
        type: name.endsWith('.html') || data.type === 'html' ? 'html' : 'article',
        visibility: 'visible',
      })
    }
    pages.value = found.sort((a, b) => a.title.localeCompare(b.title))
  } catch { pages.value = [] }
}

onMounted(async () => {
  await loadOptions()
  loading.value = false
})
</script>

<style scoped>
.footer-settings { display: grid; gap: 1.25rem; max-width: 900px; margin: 0 auto; }
.footer-settings.embedded { max-width: none; margin: 0; gap: 0.85rem; }
.embedded-actions { display: flex; align-items: center; gap: 0.75rem; }
.footer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.footer-head h1 { margin: 0 0 .25rem; font-size: 1.5rem; }
.saved { color: var(--accent); font-size: .85rem; align-self: center; }
.muted { margin: 0; color: var(--comp-text-sec); font-size: .9rem; }
.links { display: grid; gap: .85rem; }
.field { display: grid; gap: .35rem; }
.field span, .check span { font-size: .8rem; color: var(--comp-text-sec); }
.field input, .field select { font-size: .9rem; width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .6rem .75rem; }
.target-chip { display: inline-flex; align-items: center; min-height: 2rem; color: var(--comp-text-pri); }
.check { display: inline-flex; align-items: center; gap: .45rem; }
.footer-i18n { display: grid; gap: .5rem; padding: .75rem; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); }
.footer-i18n__head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.footer-i18n__head > span { font-size: .8rem; color: var(--comp-text-sec); }
.footer-i18n__add { display: flex; align-items: center; gap: .4rem; min-width: 0; }
.footer-i18n__add :deep(.language-select) { min-width: 9rem; }
.footer-i18n__hint, .footer-i18n__empty { margin: 0; color: var(--comp-text-sec); font-size: .78rem; }
.footer-i18n__row { display: grid; grid-template-columns: minmax(6rem, auto) 1fr auto; align-items: center; gap: .5rem; }
.footer-i18n__row strong { font-size: .8rem; color: var(--comp-text-sec); }
.footer-i18n__row input { font-size: .9rem; width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .55rem .7rem; }
.error { margin: 0; color: var(--status-error); font-size: .85rem; }
.empty { color: var(--comp-text-sec); }
.footer-modal-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0,0,0,.5); }
.footer-modal { width: min(520px, 100%); max-height: 85vh; overflow: auto; border: 1px solid var(--border-color); border-radius: 14px; background: var(--comp-bg); box-shadow: var(--shadow-elev-1); }
.footer-modal-head, .footer-modal-actions { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: 1rem; }
.footer-modal-head { border-bottom: 1px solid var(--border-color); }
.footer-modal-head h3 { margin: 0; font-size: 1rem; }
.footer-modal-body { display: grid; gap: .75rem; padding: 1rem; }
.footer-modal-actions { border-top: 1px solid var(--border-color); justify-content: flex-end; }
.icon-btn { border: none; background: transparent; color: var(--comp-text-sec); cursor: pointer; font-size: 1rem; }
@media (max-width: 640px) { .footer-head { flex-wrap: wrap; } }
</style>

