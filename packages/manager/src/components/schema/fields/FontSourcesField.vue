<template>
  <div class="font-sources">
    <p class="font-sources__warning">{{ t('fontSources.warning') }}</p>
    <div class="font-sources__grid">
      <div v-for="category in categories" :key="category.id" class="font-source">
        <div class="font-source__head">
          <strong>{{ category.label }}</strong>
          <span>{{ t('fontSources.customSource') }}</span>
        </div>
        <label class="font-source__field">
          <span>{{ t('fontSources.family') }}</span>
          <input :value="valueFor(category.id).family" :placeholder="t('fontSources.familyPlaceholder')" @input="update(category.id, 'family', $event)" />
        </label>
        <label class="font-source__field">
          <span>{{ t('fontSources.url') }}</span>
          <input :value="valueFor(category.id).url" :placeholder="defaultPlaceholder(category.id)" @input="update(category.id, 'url', $event)" />
          <small class="font-source__hint">{{ t('fontSources.urlHint') }}</small>
        </label>
        <div class="font-source__actions">
          <label class="chr-fb-btn narrow">
            {{ t('fontSources.upload') }}
            <input type="file" accept=".woff2,.woff,.ttf,.otf" hidden @change="onUpload(category.id, $event)" />
          </label>
          <select v-if="availableFonts.length" :value="fileName(valueFor(category.id).url)" class="font-source__dir" @change="chooseDirectoryFont(category.id, $event)">
            <option value="">{{ t('fontSources.chooseFromDirectory') }}</option>
            <option v-for="font in availableFonts" :key="font" :value="font">{{ font }}</option>
          </select>
          <span v-if="valueFor(category.id).url" class="font-source__file">{{ fileName(valueFor(category.id).url) }}</span>
        </div>
        <div class="font-source__preview" :style="{ fontFamily: previewStack(category.id) }">
          {{ t('fontSources.preview') }}
        </div>
        <code class="font-source__stack">{{ stackVar(category.id) }}</code>
        <p v-if="sizeWarning[category.id]" class="font-source__size">{{ sizeWarning[category.id] }}</p>
      </div>
    </div>
    <p v-if="status" class="font-sources__status">{{ status }}</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { uploadFile, readDir } from '../../../data/dataAccess'

interface FontSource { family: string; url: string }
type FontSources = Record<'sans' | 'serif' | 'mono', FontSource>

const props = defineProps<{ modelValue?: Record<string, any> }>()
const emit = defineEmits<{ 'update:modelValue': [value: FontSources] }>()
const { t } = useI18n()
const status = ref('')
const sizeWarning = reactive<Record<string, string>>({})
const availableFonts = ref<string[]>([])
const categories = [
  { id: 'sans' as const, label: 'Sans-serif' },
  { id: 'serif' as const, label: 'Serif' },
  { id: 'mono' as const, label: 'Monospace' },
]

const local = ref<FontSources>(normalize(props.modelValue))
watch(() => props.modelValue, (value) => { local.value = normalize(value) }, { deep: true })

onMounted(async () => {
  await loadFontDirectory()
  for (const category of categories) void loadPreviewFont(category.id)
})

async function loadFontDirectory() {
  try {
    const names = await readDir('data/assets/fonts')
    availableFonts.value = names.filter(name => /\.(woff2|woff|ttf|otf)$/i.test(name))
  } catch {
    availableFonts.value = []
  }
}

async function chooseDirectoryFont(id: keyof FontSources, event: Event) {
  const name = (event.target as HTMLSelectElement).value
  if (!name) return
  local.value[id].url = `/assets/fonts/${name}`
  if (!local.value[id].family.trim()) local.value[id].family = name.replace(/\.[^.]+$/, '')
  emit('update:modelValue', { ...local.value, [id]: { ...local.value[id] } })
  await loadPreviewFont(id)
}

function normalize(value: any): FontSources {
  return {
    sans: { family: String(value?.sans?.family || ''), url: String(value?.sans?.url || '') },
    serif: { family: String(value?.serif?.family || ''), url: String(value?.serif?.url || '') },
    mono: { family: String(value?.mono?.family || ''), url: String(value?.mono?.url || '') },
  }
}

function valueFor(id: keyof FontSources): FontSource {
  return local.value[id]
}

function update(id: keyof FontSources, key: keyof FontSource, event: Event) {
  local.value[id][key] = (event.target as HTMLInputElement).value
  emit('update:modelValue', { ...local.value, [id]: { ...local.value[id] } })
  if (key === 'url' || key === 'family') void loadPreviewFont(id)
}

function fileName(url: string): string {
  return url.split('/').pop()?.split('?')[0] || url
}

function defaultPlaceholder(id: keyof FontSources): string {
  return `/assets/fonts/${id}.woff2`
}

function effectiveUrl(id: keyof FontSources): string {
  const explicit = local.value[id].url.trim()
  if (explicit) return explicit
  const family = local.value[id].family.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const candidates = [`${id}.woff2`, `${id}.woff`, `${id}.ttf`, `${id}.otf`]
  if (family) candidates.push(`${family}.woff2`, `${family}.woff`, `${family}.ttf`, `${family}.otf`)
  return candidates.find(name => availableFonts.value.includes(name)) ? `/assets/fonts/${candidates.find(name => availableFonts.value.includes(name))}` : ''
}

function previewStack(id: keyof FontSources): string {
  const family = local.value[id].family.trim().replace(/"/g, '')
  const stackVar = id === 'sans' ? 'var(--app-font-stack-inter)' : id === 'serif' ? 'var(--app-font-stack-serif)' : 'var(--app-font-stack-mono)'
  return family ? `"${family}", ${stackVar}` : stackVar
}

function stackVar(id: keyof FontSources): string {
  return id === 'sans' ? 'var(--app-font-stack-inter)' : id === 'serif' ? 'var(--app-font-stack-serif)' : 'var(--app-font-stack-mono)'
}

async function loadPreviewFont(id: keyof FontSources) {
  const source = local.value[id]
  const url = effectiveUrl(id)
  if (!source.family.trim() || !url) return
  try {
    const loaded = new FontFace(source.family.trim(), `url("${url}")`)
    await loaded.load()
    document.fonts.add(loaded)
  } catch {
    /* preview falls back to the stack; the build still has @font-face */
  }
}

async function onUpload(id: keyof FontSources, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!/\.(woff2|woff|ttf|otf)$/i.test(file.name)) {
    status.value = t('fontSources.invalidFormat')
    return
  }
  if (file.size > 500 * 1024) {
    sizeWarning[id] = t('fontSources.largeFile', { size: Math.round(file.size / 1024) })
  } else {
    delete sizeWarning[id]
  }
  status.value = t('fontSources.uploading')
  const ext = file.name.match(/\.(woff2|woff|ttf|otf)$/i)?.[0].toLowerCase() || '.woff2'
  const dest = `data/assets/fonts/${id}-${Date.now().toString(36)}${ext}`
  const ok = await uploadFile(dest, file)
  if (!ok) {
    status.value = t('fontSources.uploadFailed')
    return
  }
  local.value[id].url = `/${dest.replace(/^data\//, '')}`
  emit('update:modelValue', { ...local.value })
  await loadPreviewFont(id)
  status.value = t('fontSources.uploaded')
}
</script>

<style scoped>
.font-sources { display: grid; gap: .7rem; }
.font-sources__warning { margin: 0; padding: .5rem .65rem; border-radius: 8px; background: color-mix(in srgb, #f59e0b 12%, transparent); color: var(--comp-text-sec); font-size: .78rem; }
.font-sources__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .65rem; }
.font-source { display: grid; gap: .45rem; padding: .65rem; border: 1px solid var(--border-color); border-radius: 12px; background: var(--app-bg-sec); }
.font-source__head { display: flex; align-items: baseline; justify-content: space-between; gap: .4rem; }
.font-source__head strong { font-size: .84rem; }
.font-source__head span { color: var(--comp-text-sec); font-size: .68rem; }
.font-source__field { display: grid; gap: .2rem; }
.font-source__field span { color: var(--comp-text-sec); font-size: .7rem; }
.font-source__field input { width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 7px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .35rem .5rem; font-size: .76rem; }
.font-source__hint { color: var(--comp-text-sec); font-size: .66rem; line-height: 1.35; }
.font-source__actions { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
.font-source__dir { min-width: 0; max-width: 150px; border: 1px solid var(--border-color); border-radius: 7px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .3rem .4rem; font-size: .7rem; }
.font-source__file { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--comp-text-sec); font-size: .7rem; }
.font-source__preview { height: 3.4rem; padding: .5rem; border-radius: 7px; background: var(--app-bg-pri); font-size: 1rem; line-height: 1.55; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.font-source__stack { display: block; padding: .3rem .4rem; border-radius: 6px; background: var(--app-bg-pri); color: var(--comp-text-sec); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .68rem; overflow-wrap: anywhere; }
.font-source__size { margin: 0; color: #f59e0b; font-size: .7rem; }
.font-sources__status { margin: 0; color: var(--comp-text-sec); font-size: .78rem; }
</style>
