<template>
  <div class="pages-manager tags-settings">
    <EntityBrowser
      :title="t('settings.tags')"
      :hint="t('editor.tagsSettings.hint')"
      :items="filteredItems"
      :selected-id="selectedId"
      :sorts="sortOptions"
      :sort-key="sortKey"
      :sort-dir="sortDir"
      @update:sort="sortKey = $event"
      @update:sort-dir="sortDir = $event"
      v-model:search="search"
      v-model:selected-ids="selectedIds"
      multi-select
      @update:selected-id="selectById"
      @delete-selected="deleteSelected"
      :search-placeholder="t('editor.tagsSettings.searchPlaceholder')"
      :create-label="t('editor.tagsSettings.add')"
      :list-label="t('editor.tagsSettings.listLabel')"
      :empty-text="t('editor.tagsSettings.empty')"
      @create="addTag"
    >
      <template #actions>
        <button class="chr-fb-btn narrow" type="button" :title="t('editor.tagsSettings.refresh')" @click="refresh">
          <span class="icon-svg" v-html="Icons.refresh" />
        </button>
      </template>

      <template #detail>
        <div v-if="selectedTag" class="pages-editor">
          <div class="editor-head">
            <h2># {{ selectedTag.name || t('editor.tagsSettings.untitled') }}</h2>
          </div>

          <div class="fields">
            <label class="field">
              <span>{{ t('editor.tagsSettings.name') }}</span>
              <input v-model="selectedTag.name" :placeholder="t('editor.tagsSettings.namePlaceholder')" />
            </label>
            <label class="field">
              <span>{{ t('editor.tagsSettings.slug') }}</span>
              <input v-model="selectedTag.slug" :placeholder="t('editor.tagsSettings.slugPlaceholder')" />
            </label>
          </div>

          <label class="field">
            <span>{{ t('editor.tagsSettings.description') }}</span>
            <input v-model="selectedTag.description" :placeholder="t('editor.tagsSettings.descriptionPlaceholder')" />
          </label>

          <div class="tag-detail__localized">
            <div class="tag-detail__localized-head">
              <span>{{ t('editor.tagsSettings.aliasList') }}</span>
              <button type="button" class="chr-fb-btn narrow" :title="t('editor.tagsSettings.addAlias')" @click="addAlias"><span class="icon-svg" v-html="Icons.plus" /></button>
            </div>
            <p class="tag-detail__hint">{{ t('editor.tagsSettings.aliasListHint') }}</p>
            <div v-for="(alias, ai) in selectedTag.aliases" :key="ai" class="tag-alias-row">
              <input v-model="alias.name" class="modal-input" :placeholder="t('editor.tagsSettings.aliasPlaceholder')" />
              <LanguageSelect :model-value="alias.locale" :options="languageOptions" :placeholder="t('editor.tagsSettings.allLanguages')" @update:model-value="setAliasLocale(alias, ai, $event)" />
              <select v-if="alias.locale" v-model="alias.kind" class="modal-input">
                <option value="alias">{{ t('editor.tagsSettings.kindAlias') }}</option>
                <option value="display">{{ t('editor.tagsSettings.kindDisplay') }}</option>
              </select>
              <button type="button" class="chr-fb-btn narrow" :title="t('editor.tagsSettings.removeAlias')" @click="selectedTag.aliases.splice(ai, 1)"><span class="icon-svg" v-html="Icons.trash" /></button>
            </div>
          </div>

          <div class="editor-actions">
            <button type="button" class="chr-fb-btn primary" @click="saveSelected">
              {{ saving ? t('editor.tagsSettings.saving') : t('editor.tagsSettings.save') }}
            </button>
            <button type="button" class="chr-fb-btn" @click="cancelSelected">{{ t('editor.tagsSettings.cancel') }}</button>
            <button type="button" class="chr-fb-btn chr-fb-btn--danger" @click="removeSelected">{{ t('editor.tagsSettings.remove') }}</button>
          </div>
        </div>
        <div v-else class="pages-editor empty-editor">{{ t('editor.tagsSettings.selectHint') }}</div>
      </template>
    </EntityBrowser>

    <p v-if="status" class="tags-settings__status">{{ status }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { readEntity, writeEntity } from '../data/entityStore'
import { normalizeTagMetadata, type TagMeta } from '@chronicle/shared/src/tags'
import EntityBrowser from '../components/ui/EntityBrowser.vue'
import LanguageSelect from '../components/ui/LanguageSelect.vue'
import { getLanguageOptions } from '../data/languages'
import { Icons } from '../utils/icons'

interface AliasRow { name: string; locale: string; kind: 'alias' | 'display' }
interface TagRow {
  id: string
  name: string
  slug: string
  description: string
  aliases: AliasRow[]
}
const languageOptions = getLanguageOptions()

const { t } = useI18n()
const tags = ref<TagRow[]>([])
const selectedId = ref('')
const selectedIds = ref<string[]>([])
const search = ref('')
const sortKey = ref<'name' | 'slug'>('name')
const sortDir = ref<'asc' | 'desc'>('asc')
const saving = ref(false)
const status = ref('')

const selectedTag = computed(() => tags.value.find(tag => tag.id === selectedId.value) || null)
const sortOptions = computed(() => [
  { key: 'name', label: t('editor.tagsSettings.sortName') },
  { key: 'slug', label: t('editor.tagsSettings.sortSlug') },
])
const filteredItems = computed(() => {
  const query = search.value.trim().toLowerCase()
  return tags.value
    .filter(tag => !query || [tag.name, tag.slug, tag.description, ...tag.aliases.map(alias => alias.name)].some(value => value.toLowerCase().includes(query)))
    .slice()
    .sort((a, b) => {
      const field = sortKey.value === 'slug' ? a.slug : a.name
      const other = sortKey.value === 'slug' ? b.slug : b.name
      return String(field).localeCompare(String(other), undefined, { sensitivity: 'base' }) * (sortDir.value === 'asc' ? 1 : -1)
    })
    .map(tag => ({
      id: tag.id,
      title: tag.name || t('editor.tagsSettings.untitled'),
      subtitle: tag.description || tag.aliases.map(alias => alias.name).join(', '),
    }))
})

onMounted(load)

const baseline = ref<Record<string, string>>({})
const selectedDirty = computed(() => {
  const tag = selectedTag.value
  if (!tag) return false
  return baseline.value[tag.id] !== snapshot(tag)
})

function snapshot(tag: TagRow): string {
  return JSON.stringify({ name: tag.name, slug: tag.slug, description: tag.description, aliases: tag.aliases })
}

async function load() {
  let parsed: unknown = { tags: [] }
  try {
    parsed = await readEntity('tags')
  } catch {
    status.value = t('editor.tagsSettings.parseError')
  }
  tags.value = normalizeTagMetadata(parsed).map((meta, index) => toRow(meta, index))
  baseline.value = Object.fromEntries(tags.value.map(tag => [tag.id, snapshot(tag)]))
  selectedId.value = tags.value[0]?.id || ''
  selectedIds.value = []
}

async function refresh() {
  if (selectedDirty.value && !window.confirm(t('editor.tagsSettings.discardDraft'))) return
  await load()
  status.value = t('editor.tagsSettings.refreshed')
}

function toRow(meta: TagMeta, index: number): TagRow {
  const localizedValues = new Set([
    ...Object.values(meta.localizedNames || {}),
    ...Object.values(meta.localizedAliases || {}).flat(),
  ])
  const aliases: AliasRow[] = [
    ...(meta.aliases || [])
      .filter(alias => !localizedValues.has(alias))
      .map(alias => ({ name: alias, locale: '', kind: 'alias' as const })),
    ...Object.entries(meta.localizedNames || {}).map(([locale, name]) => ({ name, locale, kind: 'display' as const })),
    ...Object.entries(meta.localizedAliases || {}).flatMap(([locale, values]) =>
      values.map(name => ({ name, locale, kind: 'alias' as const })),
    ),
  ]
  return {
    id: `tag-${index}-${meta.name.toLowerCase().replace(/\s+/g, '-')}`,
    name: meta.name,
    slug: meta.slug || '',
    description: meta.description || '',
    aliases,
  }
}

function defaultAliasKind(locale: string, excludeIndex: number): 'alias' | 'display' {
  const key = locale.trim().toLowerCase()
  if (!key) return 'alias'
  const hasDisplay = selectedTag.value?.aliases.some((alias, index) =>
    index !== excludeIndex && alias.locale.trim().toLowerCase() === key && alias.kind === 'display',
  )
  return hasDisplay ? 'alias' : 'display'
}

function addAlias() {
  selectedTag.value?.aliases.push({ name: '', locale: '', kind: 'alias' })
}

function setAliasLocale(alias: AliasRow, index: number, locale: string) {
  alias.locale = locale || ''
  alias.kind = defaultAliasKind(alias.locale, index)
}

function addTag() {
  if (selectedDirty.value) {
    const proceed = window.confirm(t('editor.tagsSettings.discardDraft'))
    if (!proceed) return
    cancelSelected()
  }
  const id = `tag-new-${Date.now().toString(36)}`
  tags.value.push({ id, name: '', slug: '', description: '', aliases: [] })
  selectedId.value = id
}

function selectById(id: string) {
  if (id === selectedId.value) return
  if (selectedDirty.value && !window.confirm(t('editor.tagsSettings.discardDraft'))) return
  if (selectedDirty.value) cancelSelected()
  selectedId.value = id
}

function cancelSelected() {
  const tag = selectedTag.value
  if (!tag) return
  const original = baseline.value[tag.id]
  if (original) {
    const parsed = JSON.parse(original) as Pick<TagRow, 'name' | 'slug' | 'description' | 'aliases'>
    Object.assign(tag, parsed)
  } else {
    tags.value = tags.value.filter(item => item.id !== tag.id)
    selectedId.value = tags.value[0]?.id || ''
  }
  status.value = t('editor.tagsSettings.discarded')
}

async function removeSelected() {
  const tag = selectedTag.value
  if (!tag) return
  if (!window.confirm(t('editor.tagsSettings.confirmDelete', { name: tag.name || t('editor.tagsSettings.untitled') }))) return
  tags.value = tags.value.filter(item => item.id !== tag.id)
  selectedIds.value = selectedIds.value.filter(id => id !== tag.id)
  delete baseline.value[tag.id]
  selectedId.value = tags.value[0]?.id || ''
  await save()
}

async function deleteSelected(ids: string[] = selectedIds.value, skipped = 0) {
  if (!ids.length) return
  const message = skipped > 0
    ? t('editor.tagsSettings.confirmDeleteSelectedSkipped', { count: ids.length, skipped })
    : t('editor.tagsSettings.confirmDeleteSelected', { count: ids.length })
  if (!window.confirm(message)) return
  const targets = new Set(ids)
  tags.value = tags.value.filter(tag => !targets.has(tag.id))
  for (const id of targets) delete baseline.value[id]
  selectedIds.value = selectedIds.value.filter(id => !targets.has(id))
  selectedId.value = tags.value[0]?.id || ''
  await save()
  status.value = t('editor.tagsSettings.saved')
}

async function saveSelected() {
  const tag = selectedTag.value
  if (!tag || saving.value) return
  const ok = await save()
  if (ok) {
    baseline.value[tag.id] = snapshot(tag)
    status.value = t('editor.tagsSettings.saved')
  }
}

function toMeta(row: TagRow) {
  const aliases = row.aliases
    .filter(alias => alias.name.trim())
    .map(alias => alias.locale.trim()
      ? { name: alias.name.trim(), locale: alias.locale.trim(), kind: alias.kind }
      : alias.name.trim())
  return {
    name: row.name.trim(),
    ...(row.slug.trim() ? { slug: row.slug.trim() } : {}),
    ...(row.description.trim() ? { description: row.description.trim() } : {}),
    ...(aliases.length ? { aliases } : {}),
  }
}

async function save(): Promise<boolean> {
  saving.value = true
  status.value = ''
  try {
    const payload = { tags: tags.value.map(toMeta).filter(tag => tag.name) }
    const ok = await writeEntity('tags', payload)
    if (!ok) status.value = t('editor.tagsSettings.saveFailed')
    return ok
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.tags-settings { height: 100%; min-height: 0; display: flex; flex-direction: column; padding: 1rem; gap: .5rem; }
.tags-settings :deep(.entity-browser) { flex: 1; min-height: 0; }
.tags-settings__status { margin: 0; color: var(--comp-text-sec); font-size: .85rem; }
.tag-detail { display: grid; gap: .7rem; padding: .25rem .25rem 1rem; }
.tag-detail--empty { color: var(--comp-text-sec); font-size: .9rem; padding: 2rem; text-align: center; }
.tag-detail__head { display: flex; justify-content: space-between; align-items: center; }

.tag-detail__grid { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }
.tag-detail label, .tag-detail__field { display: grid; gap: .25rem; font-size: .8rem; color: var(--comp-text-sec); }
.tag-detail__field small { font-size: .72rem; opacity: .75; }
.tag-detail__localized { display: grid; gap: .35rem; }
.tag-detail__localized-head { display: flex; justify-content: space-between; align-items: center; font-size: .8rem; color: var(--comp-text-sec); }
.tag-detail__localized-row { display: grid; grid-template-columns: 120px 1fr auto; gap: .4rem; align-items: center; }
.tag-alias-row { display: grid; grid-template-columns: minmax(0, 1fr) 160px 120px auto; gap: .4rem; align-items: center; }
.tag-alias-row .chr-fb-btn { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; }
.tag-alias-row .modal-input,
.tag-alias-row select,
.tag-alias-row :deep(.language-select input) {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--app-bg-pri);
  color: var(--comp-text-pri);
  padding: .4rem .55rem;
  font: inherit;
  font-size: .85rem;
  outline: none;
}
.tag-alias-row .modal-input:focus,
.tag-alias-row select:focus,
.tag-alias-row :deep(.language-select input:focus) { border-color: var(--accent); }
.tag-detail__hint { margin: 0 0 .2rem; font-size: .74rem; color: var(--comp-text-sec); opacity: .8; }
@media (max-width: 640px) {
  .tag-detail__grid { grid-template-columns: 1fr; }
}
</style>
