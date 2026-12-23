<template>
  <div class="cover-deck-field">
    <NativeDropdown
      :model-value="selected"
      :schema="{ ...schema, 'x-options': options }"
      :label="label"
      :hint="hint"
      :disabled="disabled"
      @update:model-value="onModelUpdate"
    />
    <p v-if="selectedWarning" class="cover-deck-field__warning">{{ selectedWarning }}</p>
    <InstanceSettingsField
      v-if="canConfigureCarousel && selectedProvider"
      :model-value="providerConfig(selectedProvider)"
      :schema="selectedInstanceSchema || {}"
      :title="String(t('settings.coverCarouselTitle'))"
      :description="String(t('settings.coverCarouselEntryHint'))"
      :disabled="disabled"
      @update:model-value="onCarouselInstanceUpdate"
    />
    <p v-if="carouselStaged" class="cover-deck-field__status">{{ t('settings.coverCarouselStaged') }}</p>

    <details class="cover-deck-html" :open="htmlOpen" @toggle="onToggleHtml">
      <summary>
        <span>{{ t('settings.coverDeckHtmlTitle') }}</span>
        <span class="cover-deck-html__badge" :class="{ 'is-present': customFileExists }">
          {{ customFileExists ? t('settings.coverDeckHtmlPresent') : t('settings.coverDeckHtmlMissing') }}
        </span>
      </summary>
      <div class="cover-deck-html__body">
        <p class="cover-deck-field__hint">{{ t('settings.coverDeckHtmlHint') }}</p>
        <textarea
          v-model="coverHtmlDraft"
          class="cover-deck-html__editor"
          spellcheck="false"
          :placeholder="t('settings.coverDeckHtmlPlaceholder')"
          :disabled="disabled || htmlLoading"
        ></textarea>
        <div class="cover-deck-html__actions">
          <button type="button" class="primary" :disabled="disabled || htmlSaving || htmlLoading" @click="saveCoverHtml">
            {{ htmlSaving ? t('settings.coverDeckSaving') : t('settings.coverDeckSaveHtml') }}
          </button>
          <button type="button" class="secondary" :disabled="disabled || htmlSaving || htmlLoading" @click="reloadCoverHtml">
            {{ t('settings.coverDeckReloadHtml') }}
          </button>
          <button type="button" class="danger" :disabled="disabled || htmlSaving || htmlLoading || !customFileExists" @click="removeCoverHtml">
            {{ t('settings.coverDeckRemoveHtml') }}
          </button>
        </div>
        <p v-if="htmlStatus" class="cover-deck-field__status" :class="{ 'is-error': htmlError }">{{ htmlStatus }}</p>
      </div>
    </details>

  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { deleteFile, listInstalledPlugins, readText, readYaml, writeText } from '../../../data/dataAccess'
import { TEMPLATE_MANIFEST } from '../../../data/schemaRegistry'
import { schemaStore } from '../../../composables/schemaApi'
import NativeDropdown from './NativeDropdown.vue'
import InstanceSettingsField from './InstanceSettingsField.vue'

interface CoverProvider {
  key: string
  value: string
  label: string
  enabled: boolean
  slideCount?: number
  /** Plugin-wide behavior defaults, used only to seed a new instance editor. */
  defaultsConfig?: Record<string, any>
  coverDeckSettingsKey?: string
  coverDeckSettingsEditor?: string
}

const props = defineProps<{
  modelValue?: string
  schema?: Record<string, any>
  label?: string
  hint?: string
  disabled?: boolean
  /** Full settings form data; coverCarousel is a sibling of coverDeck. */
  formData?: Record<string, any>
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:data': [value: Record<string, any>]
}>()
const { t } = useI18n()

function onModelUpdate(value: unknown) {
  carouselStaged.value = false
  emit('update:modelValue', String(value || 'auto'))
}

const COVER_HTML_PATH = 'data/homepage-cover.html'
const providers = ref<CoverProvider[]>([])
const customFileExists = ref(false)
const htmlOpen = ref(false)
const htmlLoading = ref(false)
const htmlSaving = ref(false)
const coverHtmlDraft = ref('')
const htmlStatus = ref('')
const htmlError = ref(false)
const carouselStaged = ref(false)

const selected = computed(() => String(props.modelValue || 'auto'))
const selectedProvider = computed(() =>
  providers.value.find((item) => item.value === selected.value) || null,
)
const selectedSettingsKey = computed(() => selectedProvider.value?.coverDeckSettingsKey || '')
const selectedInstanceSchema = computed<Record<string, any> | null>(() => {
  const editor = selectedProvider.value?.coverDeckSettingsEditor
  return editor ? schemaStore[`chronicle:${editor}`] || null : null
})
const canConfigureCarousel = computed(() =>
  Boolean(selectedProvider.value?.enabled && selectedSettingsKey.value && selectedInstanceSchema.value),
)

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function ownCoverCarousel(key = selectedSettingsKey.value): Record<string, any> | undefined {
  const data = props.formData
  if (!data || !key) return undefined
  const homepage = isRecord(data.homepage) ? data.homepage : data
  return isRecord(homepage[key]) ? homepage[key] : undefined
}

function providerConfig(provider: CoverProvider): Record<string, any> {
  const key = provider.coverDeckSettingsKey
  const editor = provider.coverDeckSettingsEditor
  if (!key || !editor) return {}
  const modelKeys = Object.keys(schemaStore[`chronicle:${editor}`]?.properties || {})
  const own = ownCoverCarousel(key)
  if (own) {
    // Drop plugin-control/unknown keys from legacy or hand-written objects.
    return Object.fromEntries(modelKeys.filter((key) => Object.prototype.hasOwnProperty.call(own, key)).map((key) => [key, own[key]]))
  }
  const defaults = provider.defaultsConfig || {}
  return Object.fromEntries(
    modelKeys
      .filter((key) => key !== 'slides' && Object.prototype.hasOwnProperty.call(defaults, key))
      .map((key) => [key, defaults[key]]),
  )
}

function countManualSlides(config: Record<string, any>): number {
  if (!Array.isArray(config.slides)) return 0
  return config.slides.filter((slide: any) => {
    if (!isRecord(slide)) return false
    return ['image', 'title', 'description', 'link', 'cta'].some((key) =>
      typeof slide[key] === 'string' && slide[key].trim().length > 0,
    ) || Object.keys(slide.i18n || {}).length > 0
  }).length
}

function slideCountFor(provider: CoverProvider): number | undefined {
  if (provider.key !== 'carousel') return provider.slideCount
  const config = providerConfig(provider)
  if (config.source === 'recent') return undefined
  return countManualSlides(config)
}

const options = computed(() => {
  const base = [
    { value: 'auto', label: t('settings.coverDeckAuto') },
    { value: 'theme', label: t('settings.coverDeckTheme') },
    { value: 'custom-html', label: t('settings.coverDeckCustom') },
  ]
  const enabled = providers.value
    .filter((provider) => provider.enabled)
    .map((provider) => ({
      value: provider.value,
      label: slideCountFor(provider) === 0 ? `${provider.label} · ${t('settings.coverDeckNoSlides')}` : provider.label,
    }))
  const all = [...base, ...enabled]
  if (selected.value.startsWith('plugin:') && !all.some((option) => option.value === selected.value)) {
    const key = selected.value.slice('plugin:'.length)
    all.push({ value: selected.value, label: `${key} · ${t('settings.coverDeckUnavailable')}` })
  }
  return all
})

const selectedWarning = computed(() => {
  if (selected.value.startsWith('plugin:')) {
    const provider = providers.value.find((item) => item.value === selected.value)
    if (!provider) return t('settings.coverDeckUnavailableHint')
    if (!provider.enabled) return t('settings.coverDeckDisabledHint')
    if (provider.enabled && provider.key === 'carousel' && slideCountFor(provider) === 0) {
      return t('settings.coverDeckNoSlidesHint')
    }
  }
  if (selected.value === 'custom-html' && !customFileExists.value) return t('settings.coverDeckCustomMissingHint')
  return ''
})

function onCarouselInstanceUpdate(value: Record<string, any>) {
  // Modal apply only stages the instance object in the Homepage form. It is
  // written to site.yml when the page-level Save runs, never immediately.
  const current = props.formData || {}
  const key = selectedSettingsKey.value
  if (!key) return
  const merged = isRecord(current.homepage)
    ? { ...current, homepage: { ...current.homepage, [key]: value } }
    : { ...current, [key]: value }
  emit('update:data', merged)
  carouselStaged.value = true
}

async function loadProviders() {
  const rows: Array<Record<string, any>> = Object.values(TEMPLATE_MANIFEST.plugins)
    .filter((plugin) => plugin.coverDeck === true)
    .map((plugin) => ({ ...plugin }))
  try {
    const external = await listInstalledPlugins()
    for (const plugin of external as Array<Record<string, any>>) {
      if (plugin.coverDeck === true) rows.push({ ...plugin, external: true })
    }
  } catch { /* plugin discovery is optional */ }

  const found: CoverProvider[] = []
  for (const plugin of rows) {
    const key = String(plugin.key || '')
    if (!key) continue
    let enabled = true
    let defaultsConfig: Record<string, any> = {}
    try {
      const config = (await readYaml<Record<string, any>>(plugin.filePath)) || {}
      enabled = !plugin.featureFlag || config[plugin.featureFlag] !== false
      defaultsConfig = { ...config }
    } catch { /* fall back to the enabled state above */ }
    found.push({
      key,
      value: `plugin:${key}`,
      label: String(plugin.name || key),
      enabled,
      defaultsConfig,
      coverDeckSettingsKey: typeof plugin.coverDeckSettingsKey === 'string' ? plugin.coverDeckSettingsKey : undefined,
      coverDeckSettingsEditor: typeof plugin.coverDeckSettingsEditor === 'string' ? plugin.coverDeckSettingsEditor : undefined,
    })
  }
  providers.value = found
}

async function reloadCoverHtml() {
  htmlLoading.value = true
  htmlError.value = false
  try {
    const raw = await readText(COVER_HTML_PATH)
    coverHtmlDraft.value = raw ?? ''
    customFileExists.value = raw !== null
    htmlStatus.value = ''
  } catch {
    htmlStatus.value = String(t('settings.coverDeckHtmlReadFailed'))
    htmlError.value = true
  } finally {
    htmlLoading.value = false
  }
}

function onToggleHtml(event: Event) {
  htmlOpen.value = (event.target as HTMLDetailsElement).open
  if (htmlOpen.value && !coverHtmlDraft.value && !customFileExists.value) void reloadCoverHtml()
}

async function saveCoverHtml() {
  htmlSaving.value = true
  htmlError.value = false
  try {
    const ok = await writeText(COVER_HTML_PATH, coverHtmlDraft.value)
    if (!ok) throw new Error('save failed')
    customFileExists.value = true
    htmlStatus.value = String(t('settings.coverDeckHtmlSaved'))
  } catch {
    htmlError.value = true
    htmlStatus.value = String(t('settings.coverDeckHtmlSaveFailed'))
  } finally {
    htmlSaving.value = false
  }
}

async function removeCoverHtml() {
  if (!window.confirm(String(t('settings.coverDeckRemoveConfirm')))) return
  htmlSaving.value = true
  htmlError.value = false
  try {
    const ok = await deleteFile(COVER_HTML_PATH)
    if (!ok) throw new Error('delete failed')
    coverHtmlDraft.value = ''
    customFileExists.value = false
    htmlStatus.value = String(t('settings.coverDeckHtmlRemoved'))
  } catch {
    htmlError.value = true
    htmlStatus.value = String(t('settings.coverDeckHtmlRemoveFailed'))
  } finally {
    htmlSaving.value = false
  }
}

onMounted(async () => {
  await loadProviders()
  await reloadCoverHtml()
})
</script>

<style scoped>
.cover-deck-field { display: grid; gap: .5rem; }
.cover-deck-field__hint { margin: 0; color: var(--comp-text-sec); font-size: .78rem; line-height: 1.55; }
.cover-deck-field__warning { margin: 0; color: #f59e0b; font-size: .78rem; }
.cover-deck-html {
  margin-top: .25rem;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: color-mix(in srgb, var(--comp-bg) 64%, transparent);
}
.cover-deck-html summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .65rem .8rem;
  cursor: pointer;
  font-size: .84rem;
  font-weight: 600;
}
.cover-deck-html__badge { color: var(--comp-text-sec); font-size: .7rem; font-weight: 400; }
.cover-deck-html__badge.is-present { color: var(--status-success, #10b981); }
.cover-deck-html__body { display: grid; gap: .55rem; padding: 0 .8rem .8rem; }
.cover-deck-html__editor {
  min-height: 220px;
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  padding: .7rem .8rem;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--app-bg-pri);
  color: var(--app-text-pri);
  font-family: var(--app-font-stack-mono, monospace);
  font-size: .78rem;
  line-height: 1.5;
  tab-size: 2;
}
.cover-deck-html__actions { display: flex; align-items: center; flex-wrap: wrap; gap: .45rem; }
.cover-deck-html__actions button { padding: .4rem .7rem; border-radius: 7px; font-size: .78rem; }
.cover-deck-field__status { margin: 0; color: var(--status-success, #10b981); font-size: .76rem; }
.cover-deck-field__status.is-error { color: var(--status-error); }
</style>
