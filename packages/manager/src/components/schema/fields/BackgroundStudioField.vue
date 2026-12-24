<template>
  <div class="background-studio-shell">
    <label v-if="label" class="background-studio-shell__label">{{ label }}</label>
    <div class="background-card">
      <div class="background-card__preview">
        <video v-if="previewVideoUrl" class="bg-preview bg-preview-video" :src="previewVideoUrl" muted playsinline preload="metadata"></video>
        <iframe v-else-if="previewHtml" class="bg-preview bg-preview-html" :srcdoc="previewHtml" sandbox="allow-scripts" title="Custom HTML background"></iframe>
        <div v-else-if="previewUrl" class="bg-preview" :style="previewStyle"></div>
        <div v-else-if="hasEffectsOnly" class="bg-preview bg-preview-effects" :title="t('backgroundEditor.htmlEffectActive')"><span class="bg-preview-effects__label">{{ emptyLabel }}</span></div>
        <div v-else class="background-card__empty">{{ emptyLabel }}</div>
      </div>
      <div class="background-card__body">
        <div class="background-card__actions">
          <button class="chr-fb-btn primary narrow" @click.prevent="openStudio">{{ hasMedia ? t('backgroundEditor.edit') : t('backgroundEditor.add') }}</button>
          <button v-if="hasMedia" class="chr-fb-btn danger narrow" @click.prevent="clearBg">{{ t('backgroundEditor.delete') }}</button>
        </div>
      </div>
    </div>
    <Teleport to="body">
      <div v-if="saving" class="bg-save-overlay">
        <div class="bg-save-card">
          <span class="bg-save-spinner" />
          <span>{{ t('backgroundEditor.saving') }}</span>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { openBackgroundStudio } from '../../../composables/useBackgroundStudio'
import { readYaml, uploadFile, writeYaml } from '../../../data/dataAccess'
import { convertBackgroundVideo } from '../../../utils/backgroundSettings'
import { previewCssImage, previewMediaPending, primePreviewImageMeta } from '../../../utils/responsivePreview'
import { backgroundVideoMaxHeight, isLayerVideoOutputAtHeight, layerVideoOutputBase, type BackgroundLayer } from '@chronicle/shared/src/background'

const { t } = useI18n()
const props = defineProps<{  modelValue: Record<string, any> | string
  schema: Record<string, any>
  label?: string
  meta?: any
  sourcePath?: string
  sourceName?: string
  storage?: 'site' | 'none'
  addLabel?: string
  editLabel?: string
  clearLabel?: string
  allowVideo?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: any]; 'update:meta': [value: any] }>()
const saving = ref(false)
const internalMeta = ref<Record<string, any>>({ ...(props.meta || {}) })
const layers = computed<BackgroundLayer[]>(() => Array.isArray(internalMeta.value.layers) ? internalMeta.value.layers : [])
const allowVideo = computed(() => props.allowVideo === true)
const persistTarget = computed(() => (props.storage === 'none' ? null : 'data/background/background.yml'))

watch(
  () => props.meta,
  (value) => {
    const incoming = value && typeof value === 'object' ? value : null
    if (!incoming) return
    const incomingLayers = Array.isArray(incoming.layers) ? incoming.layers : []
    // Keep whatever the studio already produced when the incoming meta has no
    // layers (legacy records), otherwise mirror the stored value so the preview
    // matches workspace.json as soon as it loads. An explicit [] is a real
    // empty layer stack and must clear previous layers, not revive them.
    internalMeta.value = {
      ...incoming,
      layers: Array.isArray(incoming.layers) ? incomingLayers : internalMeta.value.layers,
    }
  },
  { immediate: true },
)

onMounted(async () => {
  try {
    // Site field reads its own file; the CMS field takes whatever the parent
    // passed as meta (workspace.json) and never touches the site background.
    const existing = persistTarget.value ? await readYaml<Record<string, any>>(persistTarget.value) : null
    if (existing) {
      internalMeta.value = { ...existing }
      if (!Array.isArray(existing.layers)) {
        const legacyUrl = typeof props.modelValue === 'string'
          ? props.modelValue
          : (props.modelValue as any)?.url || ''
        const legacyLayers: BackgroundLayer[] = []
        if (existing.customHtml) legacyLayers.push({ type: 'html', preset: 'none', html: String(existing.customHtml) })
        if (existing.videoUrl) legacyLayers.push({ type: 'video', src: String(existing.videoUrl) })
        if (legacyUrl) legacyLayers.push({ type: 'image', src: legacyUrl })
        internalMeta.value = { ...internalMeta.value, layers: legacyLayers }
      }
    }
  } catch { /* keep initial */ }
})

const topImage = computed(() => [...layers.value].reverse().find(layer => layer.type === 'image' && layer.src)?.src || '')
const topVideo = computed(() => layers.value.find(layer => layer.type === 'video' && layer.src)?.src || '')
const topHtml = computed(() => {
  const layer = layers.value.find(item => item.type === 'html')
  if (!layer) return ''
  return layer.html || ''
})
// The preview shows the top-most media layer: layers render bottom-up, so the
// last matching entry is the one on top.
const previewUrl = computed(() => {
  if (topImage.value) return topImage.value
  // Legacy records store only a URL; show it rather than an empty card.
  const raw = props.modelValue
  if (typeof raw === 'string') return raw
  return (raw && typeof raw === 'object' && typeof raw.url === 'string') ? raw.url : ''
})
const hasEffectsOnly = computed(() => layers.value.length > 0 && !previewUrl.value && !previewVideoUrl.value)
const previewVideoUrl = computed(() => topVideo.value)
const previewHtml = computed(() => topHtml.value)
const previewStyle = computed(() => {
  const url = previewUrl.value
  if (!url || previewMediaPending(url)) return {}
  return { backgroundImage: previewCssImage(url, 'hero') }
})
watch(layers, (list) => {
  for (const layer of list) {
    if (layer.type === 'image') {
      primePreviewImageMeta(layer.src)
      primePreviewImageMeta(layer.fallback)
    } else if (layer.type === 'video') {
      primePreviewImageMeta(layer.fallback)
    }
  }
}, { deep: true, immediate: true })
const hasMedia = computed(() => layers.value.length > 0)
const emptyLabel = computed(() => {
  if (!layers.value.length) return t('backgroundEditor.unset')
  if (!previewUrl.value && !previewVideoUrl.value && !previewHtml.value) return t('backgroundEditor.noMedia')
  return ''
})

const studioInitial = computed(() => ({
  ...internalMeta.value,
  layers: layers.value,
  ...(topImage.value ? { url: topImage.value } : {}),
  ...(topVideo.value ? { videoUrl: topVideo.value } : {}),
  ...(topHtml.value ? { customHtml: topHtml.value } : {}),
}))

async function openStudio() {
  const result = await openBackgroundStudio({
    initial: studioInitial.value,
    allowVideo: allowVideo.value,
  })
  if (result) await applyResult(result)
}

async function clearBg() {
  internalMeta.value = { ...internalMeta.value, layers: [] }
  emit('update:modelValue', '')
  emit('update:meta', internalMeta.value)
  await persist()
}

async function applyResult(payload: any) {
  saving.value = true
  try {
    const normalized: BackgroundLayer[] = Array.isArray(payload.layers) ? payload.layers : []
    const layersWithMedia: BackgroundLayer[] = []
    for (const layer of normalized) {
      const next: BackgroundLayer = { ...layer }
      if (next.type === 'image') {
        if (next.src) next.src = await prepareImage(next.src)
        if (next.fallback) next.fallback = await prepareImage(next.fallback)
      } else if (next.type === 'video') {
        if (next.src) {
          const prepared = await prepareVideo(next.src, next)
          next.src = prepared.src
          if (!next.fallback && prepared.poster) next.fallback = prepared.poster
        }
        if (next.fallback) next.fallback = await prepareImage(next.fallback)
      }
      layersWithMedia.push(next)
    }
    internalMeta.value = { ...payload, layers: layersWithMedia, customHtml: '', url: '', videoUrl: '' }
    emit('update:modelValue', '')
    emit('update:meta', internalMeta.value)
    await persist()
  } finally {
    saving.value = false
  }
}

async function prepareVideo(url: string, layer: BackgroundLayer): Promise<{ src: string; poster?: string }> {
  const maxHeight = backgroundVideoMaxHeight(layer)
  if (isLayerVideoOutputAtHeight(url, maxHeight)) return { src: url }
  const placed = await ensureBackgroundMedia(url, 'video')
  const converted = await convertBackgroundVideo(placed, {
    maxHeight,
    outputBase: layerVideoOutputBase(placed, maxHeight),
  })
  if (converted?.videoUrl) return { src: converted.videoUrl, poster: converted.posterUrl }
  return { src: placed }
}

async function prepareImage(url: string): Promise<string> {
  // Local CMS: copy the chosen file into data/background/ as-is. The build
  // pipeline (sharp) produces WebP/AVIF variants later, so re-encoding here
  // only destroyed the original bytes.
  return ensureBackgroundMedia(url, 'image')
}
async function persist() {
  try {
    if (!persistTarget.value) return // CMS field: the parent saves update:meta
    const existing = (await readYaml<Record<string, any>>(persistTarget.value)) || {}
    const payload = { ...internalMeta.value }
    delete payload.customHtml
    delete payload.url
    delete payload.videoUrl
    await writeYaml(persistTarget.value as string, { ...existing, ...payload })
  } catch { /* surfaced by schema save */ }
}

async function ensureBackgroundMedia(url: string, kind: 'image' | 'video'): Promise<string> {
  if (!url || /^https?:\/\//i.test(url)) return url
  const existing = url.startsWith('/data/background/') || url.startsWith('data/background/')
  if (existing) return url.startsWith('/') ? url : `/${url}`
  const source = url.startsWith('asset://') ? `data/assets/${url.slice(8)}` : url.replace(/^\/+/, '').replace(/^server\//, '')
  const ext = (source.match(/\.\w+$/)?.[0]) || (kind === 'video' ? '.mp4' : '.jpg')
  const dest = `data/background/${kind}-${Date.now().toString(36)}${ext}`
  try {
    const isElectron = typeof window !== 'undefined' && !!(window as any).chronicleElectron?.isElectron
    if (isElectron) {
      await (window as any).chronicleElectron.copyFile(source, dest)
    } else {
      const resp = await fetch('/api/copy-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, dest }),
      })
      if (!resp.ok) throw new Error('copy failed')
    }
    return `/${dest}`
  } catch {
    return url
  }
}

</script>

<style scoped>
.background-studio-shell { width: 100%; display: grid; gap: .35rem; }
.background-studio-shell__label { font-size: .8rem; color: var(--comp-text-sec); }
.background-card { display: flex; align-items: stretch; gap: .7rem; padding: .65rem; border: 1px solid var(--border-color); border-radius: 12px; background: transparent; width: fit-content; max-width: 100%; }
.background-card__preview { width: 150px; height: 90px; flex: 0 0 150px; border-radius: 8px; overflow: hidden; background: var(--app-bg-pri); display: grid; place-items: center; }
.background-card__preview .bg-preview { width: 100%; height: 100%; border: none; border-radius: 0; background-size: cover; background-position: center; }
.bg-preview-html { border: 0; pointer-events: none; }
.background-card__empty { color: var(--comp-text-sec); font-size: .72rem; text-align: center; padding: .4rem; }
.background-card__body { display: flex; flex-direction: column; justify-content: center; gap: .45rem; min-width: 0; }
.background-card__actions { display: flex; gap: .55rem; flex-wrap: nowrap; }
.background-card__actions button {border-radius: 8px; padding: .4rem .8rem;}
.bg-preview { width: 100px; height: 60px; background-size: cover; background-position: center; border-radius: 6px; border: 1px solid var(--border-color); }
.bg-preview-video { object-fit: cover; background: transparent; }
.bg-save-overlay { position: fixed; inset: 0; z-index: 11000; display: grid; place-items: center; background: rgba(0,0,0,.45); backdrop-filter: blur(6px); }
.bg-save-card { display: flex; align-items: center; gap: .65rem; padding: .8rem 1.1rem; border-radius: 12px; background: var(--app-bg-sec); border: 1px solid var(--border-color); box-shadow: var(--shadow-elev-2); font-size: .85rem; }
.bg-save-spinner { width: 16px; height: 16px; border: 2px solid var(--border-color); border-top-color: var(--accent); border-radius: 50%; animation: bg-save-spin .7s linear infinite; }
@keyframes bg-save-spin { to { transform: rotate(360deg); } }
.bg-preview-effects {
  background-image:
    radial-gradient(circle at 30% 35%, rgba(56, 189, 248, 0.28), transparent 55%),
    radial-gradient(circle at 70% 65%, rgba(45, 212, 191, 0.26), transparent 60%),
    linear-gradient(135deg, rgba(56, 189, 248, 0.10), rgba(45, 212, 191, 0.10));
}
.bg-preview-effects {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bg-preview-effects__label {
  position: relative;
  z-index: 1;
  font-size: 0.8rem;
  color: var(--comp-text-sec);
  background: var(--hover);
  padding: 2px 8px;
  border-radius: 999px;
}
</style>
