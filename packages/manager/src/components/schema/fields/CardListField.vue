<template>
  <!--
    CardListField — generic card list editor.

    Schema drives everything:
      - schema.items.properties → defines each editable field in the card
      - schema.x-card-title-key → which property to show as card title (default: "name")
      - schema.x-card-image-key → which property to show as card image (default: "avatar")
      - schema.x-card-subtitle-key → which property to show as subtitle (default: "intro")
  -->
  <div class="form-row">
    <!-- Compact mode (items are plain strings, e.g. share channels): the SAME
         CardListEditor with full drag/edit/remove/add functionality, just the
         compact layout. Editing a string item = picking a value from the pool. -->
    <CardListEditor
      :cards="isCompactList ? compactDisplayCards : displayCards"
      :compact="isCompactList"
      :show-image="isCompactList ? false : !!imageKey"
      :title="title"
      :hint="hint"
      :add-label="addLabel"
      :empty-text="emptyText"
      :add-types="addTypes"
      :type-field="typeField"
      :editable="editable"
      :secondary-optional="secondaryOptional"
      @add="onAdd"
      @edit="openEdit"
      @remove="removeCard"
      @move="moveCard"
    />

    <!-- Edit modal: form fields driven by schema.items.properties -->
    <ModalShell
      v-if="isModalOpen && draftCard"
      :title="modalTitle"
      @close="closeModal"
    >
      <div class="card-modal__body">
        <!-- Preview: image + key text fields (skipped in compact/string mode) -->
        <div v-if="!isCompactList && (imageKey || titleKey || subtitleKey)" class="card-modal__preview">
          <div v-if="sourceAvatar" class="card-modal__preview-media">
            <img :src="resolveUrl(sourceAvatar)" :alt="sourceName" />
          </div>
          <div class="card-modal__preview-text">
        <strong v-if="titleKey">{{ sourceName || unnamedLabel }}</strong>
            <p v-if="subtitleKey">{{ sourceBio || '' }}</p>
          </div>
        </div>

        <div v-if="!isCompactList && !noProfile" class="card-source">
          <div class="card-source__switch">            <button
              type="button"
              class="card-source__option"
              :class="{ active: sourceMode === 'profile' }"
              @click="setSourceMode('profile')"
            >
              <strong>{{ t('settings.friendCardExisting') }}</strong>
              <span>{{ t('settings.friendCardExistingHint') }}</span>
            </button>
            <button
              type="button"
              class="card-source__option"
              :class="{ active: sourceMode === 'custom' }"
              @click="setSourceMode('custom')"
            >
              <strong>{{ t('settings.friendCardCustom') }}</strong>
              <span>{{ t('settings.friendCardCustomHint') }}</span>
            </button>
          </div>

          <div v-if="sourceMode === 'profile'" class="card-source__panel">
            <label class="field">
              <span>{{ t('settings.friendCardChooseProfile') }}</span>
              <select v-model="draftCard.profile" class="card-source__select">
                <option value="">—</option>
                <option v-for="profile in profileOptions" :key="profile.id" :value="profile.id">
                  {{ profile.name }} ({{ profile.id }})
                </option>
              </select>
            </label>
            <p v-if="selectedProfile" class="card-source__hint">
              {{ selectedProfile.bio || selectedProfile.link || selectedProfile.id }}
            </p>
          </div>

          <div v-else class="card-source__panel">
            <div class="card-modal__fields">
              <SchemaField
                v-for="field in customFields"
                :key="field.key"
                :field-key="field.key"
                :field-schema="field.schema"
                :model-value="draftCard[field.key]"
                @update:model-value="(v: any) => { if (draftCard) draftCard[field.key] = v }"
              />
            </div>
          </div>
        </div>

        <p v-if="modalError" class="card-modal__error">{{ modalError }}</p>

        <!-- Shared card fields -->
        <div v-if="isCompactList" class="card-modal__fields">
          <SchemaField
            v-for="field in cardFields"
            :key="field.key"
            :field-key="field.key"
            :field-schema="field.schema"
            :model-value="draftCard[field.key]"
            @update:model-value="(v: any) => { if (draftCard) draftCard[field.key] = v }"
          />
        </div>
        <div v-else class="card-modal__fields">
          <SchemaField
            v-for="field in commonFields"
            :key="field.key"
            :field-key="field.key"
            :field-schema="field.schema"
            :model-value="draftCard[field.key]"
            @update:model-value="(v: any) => { if (draftCard) draftCard[field.key] = v }"
          />
        </div>
        <section v-if="translationConfig" class="card-i18n">
          <div class="card-i18n__head">
            <div>
              <h4>{{ t('settings.slideTranslations') }}</h4>
              <p>{{ t('settings.slideTranslationsHint') }}</p>
            </div>
            <div class="card-i18n__add">
              <LanguageSelect v-model="translationToAdd" :options="translationLocaleOptions" variant="ghost" :placeholder="t('settings.slideChooseLanguage')" />
              <button type="button" class="chr-fb-btn narrow" :disabled="!translationToAdd" :title="t('settings.slideAddTranslation')" @click="addTranslation"><span class="icon-svg" v-html="Icons.plus" /></button>
            </div>
          </div>
          <p v-if="!translationLocales.length" class="card-i18n__empty">{{ t('settings.slideNoTranslations') }}</p>
          <div v-for="locale in translationLocales" :key="locale" class="card-i18n__locale">
            <div class="card-i18n__locale-head">
              <strong>{{ localeLabel(locale) }}</strong>
              <button type="button" class="chr-fb-btn narrow" :title="t('settings.slideRemoveTranslation')" @click="removeTranslation(locale)"><span class="icon-svg" v-html="Icons.trash" /></button>
            </div>
            <div class="card-i18n__fields">
              <label v-for="field in translationFields" :key="field.key" class="card-i18n__field">
                <span>{{ field.label }}</span>
                <textarea v-if="field.multiline" v-model="draftCard[translationProperty][locale][field.key]" rows="3" :placeholder="field.placeholder"></textarea>
                <input v-else v-model="draftCard[translationProperty][locale][field.key]" :placeholder="field.placeholder" />
              </label>
            </div>
          </div>
        </section>
      </div>

      <template #footer>
        <button type="button" class="chr-fb-btn" @click="closeModal">{{ t('settings.cancel') }}</button>
        <button type="button" class="chr-fb-btn primary" @click="saveDraft">{{ t('settings.save') }}</button>
      </template>
    </ModalShell>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import CardListEditor from '../../ui/CardListEditor.vue'
import SchemaField from '../SchemaField.vue'
import ModalShell from '../../modals/ModalShell.vue'
import LanguageSelect from '../../ui/LanguageSelect.vue'
import { resolveLocale } from '../../../utils/resolveLocale'
import { readYaml } from '../../../data/dataAccess'
import { LANGUAGE_CATALOG, getLanguageLabel, normalizeLanguageCode } from '../../../data/languages'
import { Icons } from '../../../utils/icons'

const props = defineProps<{
  modelValue: any
  schema: Record<string, any>
  label?: string
  title?: string
  hint?: string
  addLabel?: string
  emptyText?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: any]
}>()

const { t } = useI18n()

// ── Derive display config from schema ──
const cardItemSchema = computed(() => props.schema.items || {})
const cardPropSchemas = computed(() => cardItemSchema.value.properties || {})

const titleKey = computed(() => props.schema['x-card-title-key'] || 'name')
const imageKey = computed(() => props.schema['x-card-image-key'] || 'avatar')
const subtitleKey = computed(() => props.schema['x-card-subtitle-key'] || 'intro')

// ── Compact mode (items are plain strings — e.g. share channels) ──
// Full CardListEditor functionality (drag/edit/remove/add) via the compact
// layout; editing a string item = picking a value from the pool in the modal.
const isCompactList = computed(() => cardItemSchema.value.type === 'string')
const noProfile = computed(() => props.schema['x-card-no-profile'] === true)
const compactItems = ref<string[]>([])
const compactPool = computed<string[]>(() => {
  const pool = props.schema.items?.enum as string[] | undefined
  return Array.isArray(pool) && pool.length ? pool : []
})
const itemLabels = computed<Record<string, any>>(() => props.schema['x-item-labels'] || {})

function itemLabel(value: string): string {
  const meta = itemLabels.value[value]
  if (meta) return resolveLocale(meta, value)
  return value
}

/** Display cards for CardListEditor in compact mode (name = localized label).
 * _localId 用「value + 出现次数」而非 index —— key 稳定，拖动排序后不重建 DOM、重复值不撞 key（与 normal 模式一致）。 */
const compactDisplayCards = computed(() => {
  const seen: Record<string, number> = {}
  return compactItems.value.map((v) => {
    const n = (seen[v] = (seen[v] || 0) + 1)
    return { _localId: `s_${v}_${n}`, name: itemLabel(v), value: v }
  })
})
/** The single editable field shown in the modal for string items.
 * Uses a select when an enum pool exists, otherwise a plain input. */
const compactValueField = computed(() => {
  const hasPool = compactPool.value.length > 0
  return {
    key: 'value',
    schema: {
      type: 'string',
      'x-widget': hasPool ? 'select' : 'input',
      ...(hasPool ? { 'x-options': compactPool.value.map(v => ({ value: v, label: itemLabel(v) })) } : {}),
      title: props.schema.title || { en: 'Value', 'zh-CN': '值' },
    },
  }
})

/**
 * Preset types for the + popup (CardList parameter). In compact/string mode the
 * enum pool IS the type list; otherwise from schema.x-card-types. When empty,
 * + creates directly (no popup).
 */
const addTypes = computed<{ value: string; label: string }[]>(() => {
  if (isCompactList.value) {
    return compactPool.value.map(v => ({ value: v, label: itemLabel(v) }))
  }
  const types = props.schema['x-card-types'] as
    | Array<{ value: string; label: Record<string, string> | string }>
    | undefined
  if (!Array.isArray(types)) return []
  return types.map(t => ({
    value: String(t.value),
    label: typeof t.label === 'string' ? t.label : resolveLocale(t.label, t.value),
  }))
})

/** Which card property receives the type value (schema.x-card-type-field). */
const typeField = computed(() => String(props.schema['x-card-type-field'] || 'style'))

/** Whether rows can be edited — schema.x-card-editable (default true).
 *  Share-link channel lists have no edit (values come from a fixed pool). */
const editable = computed(() => props.schema['x-card-editable'] !== false)

/** Intro/subtitle visibility — maps to the existing CardListEditor
 *  secondaryOptional prop (false = no intro line). Schema: x-card-intro. */
const secondaryOptional = computed(() => props.schema['x-card-intro'] !== false)

function resolveUrl(url: string): string {
  if (url.startsWith('asset://')) return '/data/assets/' + url.slice(8)
  return url
}

// Build ordered field list from schema properties
const cardFields = computed(() => {
  if (isCompactList.value) return [compactValueField.value]
  const propsMap = cardPropSchemas.value
  return Object.keys(propsMap)
    .filter(k => (propsMap[k]['x-widget'] || 'input') !== 'hidden')
    .sort((a, b) => (propsMap[a]['x-order'] || 99) - (propsMap[b]['x-order'] || 99))
    .map(k => ({ key: k, schema: propsMap[k] }))
})

// Optional per-locale copy declared on the item schema. CardListField keeps
// the storage shape generic; Carousel's slide schema opts in with x-translations.
const translationConfig = computed(() => {
  const config = props.schema['x-translations']
  return config && Array.isArray(config.fields) && config.fields.length ? config : null
})
const translationProperty = computed(() => String(translationConfig.value?.property || 'i18n'))
const translationFields = computed(() => (translationConfig.value?.fields || []).map((key: string) => {
  const schema = cardPropSchemas.value[key] || {}
  return {
    key,
    label: resolveLocale(schema.title, key),
    multiline: schema['x-widget'] === 'textarea',
    placeholder: String(draftCard.value?.[key] || resolveLocale(schema.title, key)),
  }
}))
const translationToAdd = ref('')
const translationLocales = computed(() => Object.keys(draftCard.value?.[translationProperty.value] || {})
  .sort((a, b) => localeLabel(a).localeCompare(localeLabel(b))))
const translationLocaleOptions = computed(() => LANGUAGE_CATALOG.filter(item => {
  const map = draftCard.value?.[translationProperty.value]
  return !map || !Object.prototype.hasOwnProperty.call(map, item.code)
}))
function localeLabel(locale: string): string {
  return getLanguageLabel(locale)
}
function cloneTranslationMap(value: any): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [locale, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const strings: Record<string, string> = {}
    for (const [key, text] of Object.entries(entry)) if (typeof text === 'string') strings[key] = text
    out[locale] = strings
  }
  return out
}
function cleanTranslationMap(value: any): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const [locale, entry] of Object.entries(cloneTranslationMap(value))) {
    const translated: Record<string, string> = {}
    for (const field of translationFields.value) {
      const text = String(entry[field.key] || '').trim()
      if (text) translated[field.key] = text
    }
    if (Object.keys(translated).length) out[locale] = translated
  }
  return out
}
function addTranslation() {
  if (!draftCard.value) return
  const locale = normalizeLanguageCode(translationToAdd.value)
  const property = translationProperty.value
  if (!locale || draftCard.value[property]?.[locale]) return
  draftCard.value[property] = { ...(draftCard.value[property] || {}), [locale]: {} }
  translationToAdd.value = ''
}
function removeTranslation(locale: string) {
  if (!draftCard.value) return
  const property = translationProperty.value
  const next = { ...(draftCard.value[property] || {}) }
  delete next[locale]
  draftCard.value[property] = next
}

// ── Internal state ──
const cards = ref<Record<string, any>[]>([])
const isModalOpen = ref(false)
const editingIndex = ref<number | null>(null)
const draftCard = ref<Record<string, any> | null>(null)

const modalTitle = ref(t('settings.friendCardAdd'))
const sourceMode = ref<'profile' | 'custom'>(noProfile.value ? 'custom' : 'profile')
const modalError = ref('')
const newModalTitle = computed(() => resolveLocale(props.schema['x-card-add-title'], t('settings.friendCardDialogTitleNew')))
const editModalTitle = computed(() => resolveLocale(props.schema['x-card-edit-title'], t('settings.friendCardDialogTitleEdit')))
const unnamedLabel = computed(() => resolveLocale(props.schema['x-card-unnamed-label'], t('settings.friendCardUnnamed')))

const identityKeys = new Set(['profile', 'name', 'avatar', 'link'])
const commonFields = computed(() => cardFields.value
  .filter(field => !identityKeys.has(field.key))
  .map(field => field.key === 'intro' && sourceMode.value === 'custom'
    ? { ...field, schema: { ...field.schema, title: { en: 'Intro', 'zh-CN': '简介' } } }
    : field))
const customFields = computed(() => cardFields.value
  .filter(field => field.key === 'name' || field.key === 'avatar' || field.key === 'link')
  .map(field => {
    const titles: Record<string, any> = {
      name: { en: 'Name', 'zh-CN': '名称' },
      avatar: { en: 'Avatar', 'zh-CN': '头像' },
      link: { en: 'Link', 'zh-CN': '链接' },
    }
    return {
      ...field,
      schema: { ...field.schema, title: titles[field.key] || field.schema.title },
    }
  }))

const profileOptions = computed(() => Object.entries(profiles.value)
  .map(([id, value]: [string, any]) => ({ id, name: String(value?.name || id) }))
  .sort((a, b) => a.name.localeCompare(b.name)))

const selectedProfile = computed(() => {
  const id = draftCard.value?.profile
  return id ? profiles.value[id] || null : null
})

const sourceName = computed(() => selectedProfile.value?.name || draftCard.value?.[titleKey.value] || draftCard.value?.name || '')
const sourceAvatar = computed(() => selectedProfile.value?.avatar || draftCard.value?.[imageKey.value] || draftCard.value?.avatar || '')
const sourceBio = computed(() => selectedProfile.value?.bio || draftCard.value?.[subtitleKey.value] || draftCard.value?.intro || '')

function setSourceMode(mode: 'profile' | 'custom') {
  sourceMode.value = mode
  modalError.value = ''
  if (!draftCard.value) return
  if (mode === 'custom') {
    const profile = selectedProfile.value
    draftCard.value.profile = ''
    draftCard.value.name = profile?.name || draftCard.value.name || ''
    draftCard.value.avatar = profile?.avatar || draftCard.value.avatar || ''
    draftCard.value.link = profile?.link || draftCard.value.link || ''
  } else {
    draftCard.value.name = ''
    draftCard.value.avatar = ''
    draftCard.value.link = ''
  }
}

// Build display cards for CardListEditor. Profile references resolve their
// identity fields without duplicating them into the friends file.
const profiles = ref<Record<string, any>>({})
onMounted(async () => {
  try {
    const raw = (await readYaml<Record<string, any>>('data/profile.yml')) || {}
    profiles.value = raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)
      ? raw.profiles
      : raw.name ? { site: raw } : {}
  } catch { /* no profiles yet */ }
})

const displayCards = computed(() => cards.value.map(c => {
  const profile = c.profile ? profiles.value[c.profile] : null
  return {
    ...c,
    _localId: c._localId || '',
    name: c[titleKey.value] || profile?.name || c.name || c.profile || '',
    avatar: c[imageKey.value] || profile?.avatar || c.avatar || '',
    intro: c[subtitleKey.value] || profile?.bio || c.intro || '',
    link: c.link || profile?.link || '',
    storyPostId: c.storyPostId || '',
  }
}))

// ── Data binding ──
watch(() => props.modelValue, (v) => {
  if (isCompactList.value) {
    compactItems.value = Array.isArray(v) ? v.map(String) : []
    return
  }
  const source = v?.cards || (Array.isArray(v) ? v : [])
  cards.value = source.map((item: any) => {
    const card: Record<string, any> = { _localId: item._localId || `c_${Math.random().toString(36).slice(2, 7)}` }
    for (const key of Object.keys(cardPropSchemas.value)) {
      card[key] = item[key] ?? cardPropSchemas.value[key]?.default ?? ''
    }
    if (translationConfig.value) card[translationProperty.value] = cloneTranslationMap(card[translationProperty.value])
    return card
  })
}, { immediate: true, deep: true })

function emitUpdate() {
  if (isCompactList.value) {
    emit('update:modelValue', compactItems.value)
    return
  }
  // Keep _localId — it flows to the server and back, giving the watch a stable key
  const stripped = cards.value.map(c => {
    const out: Record<string, any> = { _localId: c._localId }
    for (const key of Object.keys(cardPropSchemas.value)) {
      if (translationConfig.value && key === translationProperty.value) {
        const translated = cleanTranslationMap(c[key])
        if (Object.keys(translated).length) out[key] = translated
      } else {
        out[key] = c[key]
      }
    }
    // Profile references own identity; do not persist empty legacy copies.
    if (out.profile) {
      for (const [key, value] of Object.entries(out)) {
        if (key === '_localId' || key === 'profile') continue
        if (value === '') delete out[key]
      }
      for (const key of ['name', 'avatar', 'link']) {
        if (!out[key]) delete out[key]
      }
    }
    return out
  })
  if (props.schema.type === 'object' && props.schema.properties?.cards) {
    emit('update:modelValue', { cards: stripped })
  } else {
    emit('update:modelValue', stripped)
  }
}

// ── CRUD ──
function makeCard(): Record<string, any> {
  const card: Record<string, any> = { _localId: `c_${Math.random().toString(36).slice(2, 9)}` }
  for (const key of Object.keys(cardPropSchemas.value)) {
    card[key] = cardPropSchemas.value[key]?.default ?? ''
  }
  if (translationConfig.value) card[translationProperty.value] = {}
  return card
}

/**
 * Add entry point. With a type chosen from the + popup:
 *   - compact/string mode → the type IS the value → add it directly (no modal);
 *   - object cards → open the modal pre-filled with the type.
 * Without a preset type → create directly (modal).
 */
function onAdd(typeValue?: string) {
  if (isCompactList.value) {
    if (typeValue) {
      compactItems.value = [...compactItems.value, typeValue]
      emitUpdate()
      return
    }
    openCreate()
    return
  }
  openCreate(typeValue)
}

function openCreate(typeValue?: string) {
  editingIndex.value = null
  translationToAdd.value = ''
  draftCard.value = isCompactList.value ? { value: '' } : makeCard()
  if (typeValue && !isCompactList.value) draftCard.value[typeField.value] = typeValue
  if (!isCompactList.value) {
    sourceMode.value = noProfile.value ? 'custom' : (profileOptions.value.length ? 'profile' : 'custom')
    if (sourceMode.value === 'profile') draftCard.value.profile = ''
  }
    modalTitle.value = newModalTitle.value
  modalError.value = ''
  isModalOpen.value = true
}

function openEdit(index: number) {
  if (isCompactList.value) {
    const target = compactItems.value[index]
    if (target === undefined) return
    editingIndex.value = index
    draftCard.value = { value: target }
    modalTitle.value = editModalTitle.value
    isModalOpen.value = true
    return
  }
  const target = cards.value[index]
  if (!target) return
  editingIndex.value = index
  translationToAdd.value = ''
  draftCard.value = translationConfig.value
    ? { ...target, [translationProperty.value]: cloneTranslationMap(target[translationProperty.value]) }
    : { ...target }
  sourceMode.value = noProfile.value ? 'custom' : (target.profile ? 'profile' : 'custom')
  modalTitle.value = editModalTitle.value
  modalError.value = ''
  isModalOpen.value = true
}

function closeModal() { isModalOpen.value = false; draftCard.value = null; translationToAdd.value = ''; modalError.value = '' }

function saveDraft() {
  if (!draftCard.value) return
  if (isCompactList.value) {
    const v = String(draftCard.value.value || '')
    if (!v) { closeModal(); return }
    if (editingIndex.value === null) {
      compactItems.value = [...compactItems.value, v]
    } else {
      const next = [...compactItems.value]
      next.splice(editingIndex.value, 1, v)
      compactItems.value = next
    }
    closeModal()
    emitUpdate()
    return
  }

  if (sourceMode.value === 'profile') {
    if (!draftCard.value.profile) {
      modalError.value = t('settings.friendCardProfileRequired')
      return
    }
    draftCard.value.name = ''
    draftCard.value.avatar = ''
    draftCard.value.link = ''
  } else {
    if (!noProfile.value && !String(draftCard.value.name || '').trim()) {
      modalError.value = t('settings.friendCardNameRequired')
      return
    }
    draftCard.value.profile = ''
  }

  const saved = { ...draftCard.value }
  if (editingIndex.value === null) {
    cards.value.push(saved)
  } else {
    cards.value.splice(editingIndex.value, 1, saved)
  }
  closeModal()
  emitUpdate()
}

function removeCard(index: number) {
  // compact/string 模式数据在 compactItems（cards 恒空）——按模式分流，否则删除/拖动不生效
  if (isCompactList.value) {
    compactItems.value = compactItems.value.filter((_, i) => i !== index)
    emitUpdate()
    return
  }
  cards.value.splice(index, 1)
  emitUpdate()
}

function moveCard(from: number, to: number) {
  if (isCompactList.value) {
    const next = compactItems.value.slice()
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    compactItems.value = next
    emitUpdate()
    return
  }
  const next = cards.value.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  cards.value = next
  emitUpdate()
}
</script>

<style scoped>
.modal-overlay { z-index: 10040; position: fixed; inset: 0; background: rgba(0,0,0,.45); display: grid; place-items: center; padding: 1rem; }
.card-modal { width: min(720px, 100%); max-height: min(88vh, 900px); display: grid; grid-template-rows: auto 1fr auto; gap: 1rem; padding: 1rem; border-radius: 18px; background: var(--comp-bg); border: 1px solid var(--border-color); box-shadow: var(--shadow-elev-2); overflow: hidden; }
.card-modal__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.card-modal__header h3 { margin: 0; font-size: 1.25rem; }
.card-modal__body { min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 1rem; }
.card-modal__preview { display: flex; gap: 1rem; align-items: center; padding: .75rem; border-radius: 12px; background: var(--comp-bg-blur); border: 1px solid var(--border-color); }
.card-modal__preview-media { width: 64px; height: 64px; border-radius: 10px; overflow: hidden; flex-shrink: 0; }
.card-modal__preview-media img { width: 100%; height: 100%; object-fit: cover; }
.card-modal__preview-text { min-width: 0; }
.card-modal__preview-text strong { display: block; }
.card-modal__preview-text p { margin: .25rem 0 0; color: var(--comp-text-sec); font-size: .9rem; }

/* (Simple/string mode uses CardListEditor's compact variant — see CardListEditor.vue) */
.card-modal__fields { display: flex; flex-direction: column; gap: .75rem; }
.card-source { display: grid; gap: .6rem; }
.card-source__switch { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
.card-source__option { display: grid; gap: .15rem; text-align: left; padding: .65rem .75rem; border: 1px solid transparent; border-radius: 12px; background: color-mix(var(--comp-bg-glass) 28%, transparent); color: var(--comp-text-pri); cursor: pointer; font: inherit; }
.card-source__option strong { font-size: .88rem;}
.card-source__option span { font-size: .76rem; color: var(--comp-text-sec); }
.card-source__option:hover { background: color-mix(var(--comp-bg-glass) 45%, transparent); }
.card-source__option.active { border-color: color-mix(var(--accent) 45%, transparent); background: color-mix(var(--accent) 10%, transparent); }
.card-source__panel { display: grid; gap: .6rem; padding: .75rem; border-radius: 12px; background: color-mix(var(--comp-bg-glass) 24%, transparent); }
.card-source__panel .field { display: grid; gap: .4rem; }
.card-source__panel .field > span { color: var(--comp-text-sec); font-size: .8rem; }
.card-source__select { width: 100%; box-sizing: border-box; padding: .5rem 2rem .5rem .7rem; border: 1px solid var(--border-color); border-radius: 10px; background: var(--comp-bg-inset); color: var(--comp-text-pri); font: inherit; font-size: .88rem; cursor: pointer; }
.card-source__select:focus { border-color: var(--accent); outline: none; }
.card-source__hint { margin: 0; color: var(--comp-text-sec); font-size: .8rem; }
.card-modal__error { margin: 0; color: var(--status-error); font-size: .82rem; }
@media (max-width: 620px) {
  .card-source__switch { grid-template-columns: 1fr; }
}
.card-modal__actions { display: flex; justify-content: flex-end; gap: .5rem; }
.close-btn { background: none; border: none; color: var(--comp-text-sec); cursor: pointer; padding: 4px; display: flex; align-items: center; justify-content: center; border-radius: 4px; }
.close-btn :deep(svg) { width: 24px; height: 24px; }
.card-i18n { display: grid; gap: .6rem; padding-top: .85rem; border-top: 1px solid var(--border-color); }
.card-i18n__head { display: flex; align-items: flex-start; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
.card-i18n__head h4 { margin: 0; font-size: .92rem; }
.card-i18n__head p { margin: .25rem 0 0; max-width: 390px; color: var(--comp-text-sec); font-size: .78rem; }
.card-i18n__add { display: flex; align-items: center; gap: .35rem; flex: 0 1 250px; }
.card-i18n__add :deep(.language-select) { flex: 1; min-width: 0; }
.card-i18n__empty { margin: 0; color: var(--comp-text-sec); font-size: .82rem; }
.card-i18n__locale { display: grid; gap: .5rem; padding: .65rem; border: 1px solid var(--border-color); border-radius: 12px; background: color-mix(in srgb, var(--comp-bg-glass) 28%, transparent); }
.card-i18n__locale-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.card-i18n__locale-head strong { font-size: .86rem; color: var(--comp-text-pri); }
.card-i18n__fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .65rem; }
.card-i18n__field { display: grid; gap: .3rem; }
.card-i18n__field > span { color: var(--comp-text-sec); font-size: .78rem; }
.card-i18n__field input, .card-i18n__field textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 9px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .42rem .55rem; font: inherit; font-size: .86rem; }
.card-i18n__field textarea { resize: vertical; min-height: 2.8rem; }
</style>
