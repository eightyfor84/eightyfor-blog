<template>
  <div class="profiles-settings">
    <EntityBrowser
      :title="t('profiles.title')"
      :hint="t('profiles.hint')"
      :items="browserItems"
      :pinned="siteBrowserItems"
      :selected-id="selectedId"
      v-model:selected-ids="selectedIds"
      multi-select
      :search="search"
      :search-placeholder="t('profiles.search')"
      :filters="browserFilters"
      :active-filters="{ kind: kindFilter }"
      :filter-label="t('entityBrowser.filter')"
      :sorts="browserSorts"
      :sort-key="sortKey"
      :sort-dir="sortDir"
      :create-label="t('profiles.add')"
      :pinned-label="t('profiles.siteOwner')"
      :list-label="t('profiles.allProfiles')"
      :empty-text="t('profiles.empty')"
      :detail-hidden="!draft"
      @update:selected-id="selectById"
      @delete-selected="deleteSelected"
      @update:search="search = $event"
      @update:filter="onFilter"
      @update:sort="sortKey = $event"
      @update:sort-dir="sortDir = $event"
      @create="openAdd"
    >
      <template #actions>
        <button class="chr-fb-btn narrow" type="button" :disabled="saving" :title="t('profiles.reload')" @click="load"><span class="icon-svg" v-html="Icons.refresh" /></button>
      </template>
      <template #detail>
        <div v-if="draft" class="profile-detail">
          <div class="profile-detail__hero">
            <span class="profile-detail__avatar font-bold">
              <img v-if="draft.avatar" :src="draft.avatar" alt="" />
              <span v-else>{{ (draft.name || draft.id || '?').slice(0, 1) }}</span>
            </span>
            <div>
              <h2>{{ draft.isNew ? t('profiles.newProfile') : (draft.name || draft.id) }}</h2>
              <p class="muted">{{ draft.kind === 'project' ? t('profiles.project') : t('profiles.person') }}<template v-if="draft.id"> · {{ draft.id }}</template></p>
            </div>
          </div>

          <div class="profile-form">
            <div class="field-grid">
              <label class="field">
                <span class="field-label">
                  {{ t('profiles.id') }}
                  <span v-if="draft.id === 'site'" class="id-lock" :title="t('profiles.siteIdLocked')"><span class="icon-svg" v-html="Icons.lock" /></span>
                </span>
                <input v-model.trim="draft.id" :disabled="!draft.isNew" :class="{ 'id-input--locked': !draft.isNew }" :title="draft.id === 'site' ? t('profiles.siteIdLocked') : (!draft.isNew ? t('profiles.idLocked') : '')" spellcheck="false" :placeholder="t('profiles.idPlaceholder')" />
              </label>
              <label class="field">
                <span>{{ t('profiles.kind') }}</span>
                <select v-model="draft.kind">
                  <option value="person">{{ t('profiles.person') }}</option>
                  <option value="project">{{ t('profiles.project') }}</option>
                </select>
              </label>
              <label class="field">
                <span>{{ t('profiles.name') }}</span>
                <input v-model="draft.name" :placeholder="t('profiles.namePlaceholder')" />
              </label>
              <label class="field">
                <span>{{ t('profiles.loc') }}</span>
                <input v-model="draft.loc" :placeholder="t('profiles.locPlaceholder')" />
              </label>
              <label class="field field--wide">
                <span>{{ t('profiles.link') }}</span>
                <input v-model="draft.link" :placeholder="t('profiles.linkPlaceholder')" />
              </label>
              <div class="field field--wide">
                <span>{{ t('profiles.avatar') }}</span>
                <ImagePickerField
                  :model-value="draft.avatar"
                  :schema="{ 'x-target-dir': 'data/avatar', 'x-avatar-id': draft.id }"
                  :placeholder="t('profiles.avatarPlaceholder')"
                  @update:model-value="(v: string) => draft && (draft.avatar = v)"
                />
              </div>
              <label class="field field--wide">
                <span>{{ t('profiles.bio') }}</span>
                <textarea v-model="draft.bio" rows="3" :placeholder="t('profiles.bioPlaceholder')" />
              </label>
            </div>

            <section class="profile-section">
              <div class="profile-section__head">
                <h3>{{ t('profiles.accounts') }}</h3>
                <button class="chr-fb-btn narrow" type="button" :title="t('profiles.addAccount')" @click="addAccount"><span class="icon-svg" v-html="Icons.plus" /></button>
              </div>
              <div v-if="!draft.accounts.length" class="empty-inline">{{ t('profiles.noAccounts') }}</div>
              <div v-for="(account, index) in draft.accounts" :key="index" class="account-row">
                <input v-model="account.platform" :placeholder="t('profiles.platformPlaceholder')" />
                <input v-model="account.handle" :placeholder="t('profiles.handlePlaceholder')" />
                <input v-model="account.url" :placeholder="t('profiles.urlPlaceholder')" />
                <button class="chr-fb-btn narrow" type="button" :title="t('profiles.delete')" @click="draft.accounts.splice(index, 1)"><span class="icon-svg" v-html="Icons.trash" /></button>
              </div>
            </section>

            <section class="profile-section">
              <div class="profile-section__head">
                <h3>{{ t('profiles.translations') }}</h3>
                <div class="translation-add">
                  <LanguageSelect v-model="translationToAdd" :options="translationLocaleOptions" variant="ghost" :placeholder="t('profiles.chooseLanguage')" />
                  <button class="chr-fb-btn narrow" type="button" :disabled="!translationToAdd" :title="t('profiles.addTranslation')" @click="addTranslation"><span class="icon-svg" v-html="Icons.plus" /></button>
                </div>
              </div>
              <div v-if="!translationLocales.length" class="empty-inline">{{ t('profiles.noTranslations') }}</div>
              <div v-for="locale in translationLocales" :key="locale" class="i18n-block">
                <div class="i18n-block__head">
                  <strong>{{ localeLabel(locale) }}</strong>
                  <button class="chr-fb-btn narrow" type="button" :title="t('profiles.removeTranslation')" @click="removeTranslation(locale)"><span class="icon-svg" v-html="Icons.trash" /></button>
                </div>
                <div class="field-grid">
                  <label class="field">
                    <span>{{ t('profiles.name') }}</span>
                    <input v-model="draft.i18n[locale].name" :placeholder="t('profiles.translationNamePlaceholder')" />
                  </label>
                  <label class="field">
                    <span>{{ t('profiles.bio') }}</span>
                    <textarea v-model="draft.i18n[locale].bio" rows="2" :placeholder="t('profiles.translationBioPlaceholder')" />
                  </label>
                </div>
              </div>
            </section>
          </div>

          <div class="editor-actions">
            <button class="chr-fb-btn primary" type="button" :disabled="saving" @click="saveDraft">{{ t('profiles.save') }}</button>
            <button class="chr-fb-btn" type="button" :disabled="saving" @click="cancelDraft">{{ t('profiles.cancel') }}</button>
            <button v-if="!draft.isNew && draft.id !== 'site'" class="chr-fb-btn chr-fb-btn--danger" type="button" :disabled="saving" @click="deleteDraft">{{ t('profiles.delete') }}</button>
          </div>
        </div>
        <div v-else class="profile-detail profile-detail--empty">{{ t('profiles.select') }}</div>
      </template>
    </EntityBrowser>

    <p v-if="error" class="error">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { readEntity, writeEntity } from '../data/entityStore'
import EntityBrowser from '../components/ui/EntityBrowser.vue'
import ImagePickerField from '../components/schema/fields/ImagePickerField.vue'
import LanguageSelect from '../components/ui/LanguageSelect.vue'
import { LANGUAGE_CATALOG, getLanguageLabel, normalizeLanguageCode } from '../data/languages'
import { Icons } from '../utils/icons'

const { t } = useI18n()

interface Account { platform: string; handle: string; url?: string }
interface LocalizedText { name?: string; bio?: string }
interface Profile {
  id: string
  kind: 'person' | 'project'
  name: string
  avatar: string
  bio: string
  loc: string
  link: string
  accounts: Account[]
  attributes: Record<string, any>
  i18n: Record<string, LocalizedText>
}
interface ProfileCard extends Profile {
  _localId: string
  intro?: string
}
interface ProfileDraft extends Profile {
  isNew: boolean
}

const FILE = 'data/profile.yml'
const translationToAdd = ref('')
const translationLocaleOptions = computed(() =>
  LANGUAGE_CATALOG.filter(item => !draft.value?.i18n[item.code]),
)
const cards = ref<ProfileCard[]>([])
const draft = ref<ProfileDraft | null>(null)
const saving = ref(false)
const error = ref('')
const topLevel = ref<Record<string, any>>({})
const search = ref('')
const kindFilter = ref('')
const sortKey = ref('name')
const sortDir = ref<'asc' | 'desc'>('asc')
const selectedId = ref('site')
const selectedIds = ref<string[]>([])

const browserFilters = computed(() => [
  {
    key: 'kind',
    label: t('profiles.kind'),
    allLabel: t('profiles.all'),
    options: [
      { value: 'person', label: t('profiles.person') },
      { value: 'project', label: t('profiles.project') },
    ],
  },
])
const browserSorts = computed(() => [
  { key: 'name', label: t('profiles.sortName') },
  { key: 'kind', label: t('profiles.kind') },
])
const siteCard = computed(() => cards.value.find((card) => card.id === 'site'))
const filteredCards = computed(() => {
  const needle = search.value.trim().toLowerCase()
  return cards.value
    .filter((card) => card.id !== 'site')
    .filter((card) => !kindFilter.value || card.kind === kindFilter.value)
    .filter((card) => {
      if (!needle) return true
      const haystack = [card.name, card.id, card.bio, card.loc, ...card.accounts.map((a) => `${a.platform} ${a.handle}`)]
        .join(' ').toLowerCase()
      return haystack.includes(needle)
    })
    .sort((a, b) => {
      const field = sortKey.value === 'kind' ? a.kind : a.name
      const other = sortKey.value === 'kind' ? b.kind : b.name
      return String(field).localeCompare(String(other), undefined, { sensitivity: 'base' }) * (sortDir.value === 'asc' ? 1 : -1)
    })
})
function toBrowserItem(card: ProfileCard) {
  return {
    id: card.id,
    title: card.name || card.id,
    subtitle: `${card.id} · ${card.bio || card.link || ''}`.trim(),
    image: card.avatar || '',
    badge: card.kind === 'project' ? t('profiles.project') : t('profiles.person'),
    deletable: card.id !== 'site',
  }
}
const siteBrowserItems = computed(() => siteCard.value ? [toBrowserItem(siteCard.value)] : [])
const browserItems = computed(() => filteredCards.value.map(toBrowserItem))

function uid(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

function blankProfile(kind: 'person' | 'project' = 'person'): ProfileDraft {
  return {
    isNew: true,
    id: '',
    kind,
    name: '',
    avatar: '',
    bio: '',
    loc: '',
    link: '',
    accounts: [],
    attributes: {},
    i18n: {},
  }
}

function toDraft(card: ProfileCard): ProfileDraft {
  const copy = JSON.parse(JSON.stringify({ ...card, _localId: undefined, intro: undefined }))
  return { ...copy, isNew: false }
}

function normalizeProfile(id: string, raw: any): Profile {
  return {
    id,
    kind: raw?.kind === 'project' ? 'project' : 'person',
    name: String(raw?.name || ''),
    avatar: String(raw?.avatar || ''),
    bio: String(raw?.bio || ''),
    loc: String(raw?.loc ?? raw?.location ?? ''),
    link: String(raw?.link || ''),
    accounts: Array.isArray(raw?.accounts) ? raw.accounts.map((a: any) => ({
      platform: String(a?.platform || ''),
      handle: String(a?.handle || ''),
      ...(a?.url ? { url: String(a.url) } : {}),
    })) : [],
    attributes: raw?.attributes && typeof raw.attributes === 'object' ? raw.attributes : {},
    i18n: raw?.i18n && typeof raw.i18n === 'object' && !Array.isArray(raw.i18n)
      ? Object.fromEntries(Object.entries(raw.i18n).map(([locale, value]) => [
          locale,
          value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, any>) } : {},
        ]))
      : {},
  }
}

const translationLocales = computed(() => {
  if (!draft.value) return []
  return Object.keys(draft.value.i18n).sort((a, b) => localeLabel(a).localeCompare(localeLabel(b)))
})

function localeLabel(locale: string): string {
  return getLanguageLabel(locale)
}

function addTranslation() {
  const locale = normalizeLanguageCode(translationToAdd.value)
  if (!draft.value || !locale || draft.value.i18n[locale]) return
  draft.value.i18n[locale] = {}
  translationToAdd.value = ''
}

function removeTranslation(locale: string) {
  if (!draft.value) return
  delete draft.value.i18n[locale]
}

async function load() {
  error.value = ''
  const raw = ((await readEntity('profiles')) as Record<string, any>) || {}
  topLevel.value = { ...raw }
  const profiles = raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)
    ? raw.profiles
    : raw.name ? { site: { ...raw, kind: raw.kind || 'person', loc: raw.loc ?? raw.location ?? '' } } : {}
  cards.value = Object.entries(profiles)
    .map(([id, value]) => ({
      ...normalizeProfile(id, value),
      _localId: uid(),
      intro: String((value as any)?.bio || ''),
    }))
    .sort((a, b) => (a.id === 'site' ? -1 : b.id === 'site' ? 1 : a.name.localeCompare(b.name)))
  const target = selectedId.value && cards.value.some((card) => card.id === selectedId.value)
    ? selectedId.value
    : (cards.value.find((card) => card.id === 'site')?.id || cards.value[0]?.id || '')
  if (target) selectById(target)
  else draft.value = null
}

function onFilter(key: string, value: string) {
  if (key === 'kind') kindFilter.value = value
}

function selectById(id: string) {
  const card = cards.value.find((item) => item.id === id)
  if (!card) return
  selectedId.value = id
  draft.value = toDraft(card)
  error.value = ''
}

function openAdd() {
  selectedId.value = ''
  draft.value = blankProfile('person')
  error.value = ''
}

function cancelDraft() {
  draft.value = null
  selectedId.value = ''
  error.value = ''
}

function deleteDraft() {
  const current = draft.value
  if (!current || current.isNew || current.id === 'site') return
  if (!window.confirm(t('profiles.confirmDelete', { name: current.name || current.id }))) return
  const index = cards.value.findIndex((card) => card.id === current.id)
  if (index >= 0) cards.value.splice(index, 1)
  selectedIds.value = selectedIds.value.filter(id => id !== current.id)
  selectedId.value = siteCard.value?.id || ''
  if (siteCard.value) selectById(siteCard.value.id)
  else draft.value = null
  void persist()
}

function deleteSelected(ids: string[], skipped = 0) {
  const targets = ids.filter(id => id !== 'site')
  if (!targets.length) return
  const message = skipped > 0
    ? t('profiles.confirmDeleteSelectedSkipped', { count: targets.length, skipped })
    : t('profiles.confirmDeleteSelected', { count: targets.length })
  if (!window.confirm(message)) return
  const selected = new Set(targets)
  cards.value = cards.value.filter(card => !selected.has(card.id))
  selectedIds.value = selectedIds.value.filter(id => !selected.has(id))
  selectedId.value = siteCard.value?.id || ''
  if (siteCard.value) selectById(siteCard.value.id)
  else draft.value = null
  void persist()
}

function addAccount() {
  draft.value?.accounts.push({ platform: '', handle: '' })
}

async function saveDraft() {
  const current = draft.value
  if (!current) return
  const id = current.id.trim()
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    error.value = t('profiles.invalidId')
    return
  }
  if (!current.name.trim()) {
    error.value = t('profiles.nameRequired')
    return
  }
  if (current.isNew && id === 'site') {
    error.value = t('profiles.siteIdLocked')
    return
  }
  if (current.isNew && cards.value.some((card) => card.id === id)) {
    error.value = t('profiles.duplicateId')
    return
  }
  const profile: ProfileCard = {
    ...current,
    id,
    name: current.name.trim(),
    _localId: current.isNew ? uid() : (cards.value.find((card) => card.id === current.id)?._localId || uid()),
    intro: current.bio,
  }
  if (current.isNew) cards.value.push(profile)
  else {
    const index = cards.value.findIndex((card) => card.id === current.id)
    if (index >= 0) cards.value.splice(index, 1, profile)
  }
  cards.value.sort((a, b) => (a.id === 'site' ? -1 : b.id === 'site' ? 1 : 0))
  selectedId.value = id
  draft.value = toDraft(profile)
  await persist()
}

async function persist() {
  saving.value = true
  error.value = ''
  try {
    const profiles: Record<string, any> = {}
    for (const card of cards.value) {
      const clean: any = { ...card }
      delete clean._localId
      delete clean.intro
      delete clean.id
      delete clean.isNew
      if (!clean.attributes || Object.keys(clean.attributes).length === 0) delete clean.attributes
      const i18n: Record<string, any> = {}
      for (const locale of Object.keys(clean.i18n || {})) {
        const value = clean.i18n?.[locale] || {}
        const entry = Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'string' && v.trim()))
        if (Object.keys(entry).length) i18n[locale] = entry
      }
      if (Object.keys(i18n).length) clean.i18n = i18n
      else delete clean.i18n
      profiles[card.id] = clean
    }
    if (!profiles.site) throw new Error(t('profiles.siteMissing'))
    const payload = { ...topLevel.value, profiles }
    const ok = await writeEntity('profiles', payload)
    if (!ok) throw new Error(t('profiles.saveFailed'))
  } catch (e: any) {
    error.value = e?.message || String(e)
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.profiles-settings { display: flex; flex-direction: column; height: 100%; min-height: 0; padding: 1rem; gap: .5rem; }
.profile-detail { display: grid; gap: .9rem; padding: .25rem .25rem 1rem; }
.profile-detail--empty { color: var(--comp-text-sec); place-content: center; min-height: 220px; }
.profile-detail__hero { display: flex; align-items: center; gap: .9rem; }
.profile-detail__hero h2 { margin: 0 0 .2rem; font-size: 1.25rem; }
.profile-detail__hero p { margin: 0; }
.profile-detail__avatar { width: 58px; height: 58px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: color-mix(var(--comp-bg-glass) 45%, transparent); color: var(--comp-text-sec); flex: 0 0 58px; }
.profile-detail__avatar img { width: 100%; height: 100%; object-fit: cover; }
.profile-form { display: grid; gap: 1rem; }
.field-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: .75rem; }
.field { display: grid; gap: .35rem; }
.field > span { font-size: .8rem; color: var(--comp-text-sec); }
.field-label { display: inline-flex; align-items: center; gap: .35rem; }
.field--wide { grid-column: 1 / -1; }
.field input, .field select, .field textarea { font-size: .9rem; width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .4rem .6rem;}
.field textarea { resize: vertical; }
.id-lock { display: inline-flex; align-items: center; color: var(--comp-text-sec); }
.id-lock .icon-svg { width: 13px; height: 13px; }
.id-input--locked { opacity: .62; cursor: not-allowed; color: var(--comp-text-sec); }
.profile-section { display: grid; gap: .5rem; }
.profile-section__head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.profile-section__head h3 { margin: 0; font-size: .92rem; }
.empty-inline { color: var(--comp-text-sec); font-size: .82rem; }
.account-row { display: grid; grid-template-columns: 1fr 1fr 1.4fr auto; gap: .4rem; }
.account-row input { min-width: 0; border: 1px solid var(--border-color); border-radius: 9px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .35rem .5rem;  }
.i18n-block { display: grid; gap: .5rem; padding: .5rem 0; }
.i18n-block__head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.translation-add { display: flex; align-items: center; gap: .35rem; }
.translation-add select { border: none; border-radius: 9px; background: color-mix(var(--comp-bg-glass) 40%, transparent); color: var(--comp-text-pri); padding: .4rem .55rem;  font-size: .82rem; }
.editor-actions { display: flex; gap: .5rem; flex-wrap: wrap; padding-top: .35rem; }
.muted { color: var(--comp-text-sec); }
.error { margin: 0; padding: .5rem 1.5rem 1rem; color: var(--status-error); font-size: .85rem; }
@media (max-width: 700px) {
  .account-row { grid-template-columns: 1fr 1fr; }
}
</style>

