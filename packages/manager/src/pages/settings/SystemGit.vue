<template>
  <div class="appearance-page">
    <h2>{{ $t('settings.git') || 'Git & Preview' }}</h2>
    <p class="hint">{{ $t('settings.gitHint') || 'Git sync and local Astro preview settings.' }}</p>

    <section class="settings-grid">
      <!-- ── Git ── -->
      <div class="settings-card">
        <h3>Git</h3>
        <div class="form-row">
          <CheckRow v-model="gitAutoCommit" :title="$t('settings.gitAutoCommit') || 'Auto-commit on save'" />
          <span class="desc">{{ $t('settings.gitAutoCommitHint') || 'Automatically git commit after each save.' }}</span>
        </div>
        <div class="form-row">
          <CheckRow v-model="gitAutoPush" :title="$t('settings.gitAutoPush') || 'Auto-push after commit'" />
          <span class="desc">{{ $t('settings.gitAutoPushHint') || 'Automatically git push after each commit.' }}</span>
        </div>
        <div class="form-row">
          <label>{{ $t('settings.gitCommitTemplate') || 'Commit message template' }}</label>
          <input v-model="gitCommitTemplate" class="modern-input" style="max-width:320px"
            :placeholder="'Update: {title}'" />
          <span class="desc">{{ $t('settings.gitCommitTemplateHint') || 'Use {title} and {slug} as placeholders.' }}</span>
        </div>
        <div class="form-row">
          <button class="primary" @click="syncNow">{{ $t('nav.syncNow') || 'Sync Now' }}</button>
          <span v-if="lastSync" class="desc">Last sync: {{ lastSync }}</span>
        </div>
      </div>

      


      <!-- ── Local Preview ── -->
      <div class="settings-card">
        <h3>{{ $t('settings.localPreview') || 'Local Preview' }}</h3>
        <div class="form-row">
          <CheckRow v-model="previewAutoOpen" :title="$t('settings.previewAutoOpen') || 'Auto-open after build'" />
          <span class="desc">{{ $t('settings.previewAutoOpenHint') || 'Open browser preview automatically after local build.' }}</span>
        </div>
        <div class="form-row">
          <label>{{ $t('settings.previewPort') || 'Preview port' }}</label>
          <input v-model.number="previewPort" type="number" class="modern-input" style="max-width:100px"
            min="1024" max="65535" />
        </div>
        <div class="form-row" style="flex-direction:row; gap:8px; align-items:center; flex-wrap:wrap">
          <button class="primary" @click="buildNow" :disabled="buildBusy">
            {{ buildLabel }}
          </button>
          <button @click="previewOnly" :disabled="buildBusy">
            {{ previewOnlyLabel }}
          </button>
          <button v-if="previewRunning && !buildBusy" @click="stopPreview">
            {{ $t('nav.stopPreview') || 'Stop Preview' }}
          </button>
        </div>
        <div v-if="previewListening && !previewValid" class="form-row">
          <span class="desc" style="color:var(--status-error)">{{ $t('dashboard.previewInvalid') }}</span>
        </div>
        <div v-if="previewUrl" class="form-row">
          <span class="desc">🔗 <a :href="previewUrl" target="_blank" rel="noopener">{{ previewUrl }}</a></span>
        </div>
      </div>

      <!-- Development-only design gallery -->
      <div class="settings-card gallery-entry">
        <h3>{{ $t('settings.galleryTitle') || 'Development Gallery' }}</h3>
        <p class="desc gallery-entry__hint">{{ $t('settings.galleryHint') }}</p>
        <div class="gallery-entry__actions">
          <button class="primary" @click="openGallery" :disabled="galleryStarting">
            {{ galleryActionLabel }}
          </button>
          <button v-if="galleryReady" @click="stopGalleryAction">{{ t('dashboard.stopGallery') }}</button>
          <code>npm run gallery</code>
        </div>
        <div v-if="galleryReady && galleryPort" class="desc gallery-entry__url">
          <span>{{ t('dashboard.galleryListeningPrefix') }}</span><b class="gallery-port">{{ galleryPort }}</b><span>{{ t('dashboard.galleryListeningSuffix') }}</span>
          · <a :href="galleryServerUrl" target="_blank" rel="noopener">{{ galleryServerUrl }}</a>
        </div>
        <span v-else class="desc gallery-entry__url">{{ galleryUrl }}</span>
        <span v-if="galleryInvalid" class="desc" style="display:block;color:var(--status-error)">{{ t('dashboard.galleryInvalid') }}</span>
        <span v-if="galleryError" class="desc" style="display:block;color:var(--status-error)">{{ galleryError }}</span>
      </div>
      

      <TemplateUpdateCard />

      <div class="actions-wrapper">
        <div class="actions">
          <button @click="save" class="primary">{{ $t('settings.saveSettings') }}</button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { readJson, writeJson } from '../../data/dataAccess'
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import TemplateUpdateCard from '../../components/TemplateUpdateCard.vue'
import useToast from '../../composables/useToast.ts'
import { triggerBuild } from '../../composables/useAstroBuild'
import { usePreviewStatus } from '../../composables/usePreviewStatus'
import { useGalleryStatus } from '../../composables/useGalleryStatus'
import CheckRow from '../../components/ui/CheckRow.vue'
import { galleryDevUrl } from '../../utils/localTools'

const { t } = useI18n()
const { show } = useToast()

const gitAutoCommit = ref(false)
const gitAutoPush = ref(false)
const gitCommitTemplate = ref('Update: {title}')
const previewAutoOpen = ref(true)
const previewPort = ref(4321)
const lastSync = ref('')
const previewBuilding = ref(false)
const {
  running: previewRunning,
  previewUrl,
  listening: previewListening,
  valid: previewValid,
  building: previewServerBuilding,
  refreshPreviewStatus,
} = usePreviewStatus()
const buildBusy = computed(() => previewBuilding.value || previewServerBuilding.value)
const galleryUrl = computed(() => galleryDevUrl())
const galleryError = ref('')
const {
  running: galleryRunning,
  starting: galleryStarting,
  port: galleryPort,
  url: galleryServerUrl,
  invalid: galleryInvalid,
  startGalleryServer,
  stopGalleryServer,
} = useGalleryStatus()
const galleryReady = computed(() => !galleryStarting.value && galleryRunning.value && Boolean(galleryServerUrl.value))
const galleryActionLabel = computed(() =>
  galleryStarting.value
    ? t('dashboard.galleryStarting')
    : galleryReady.value
      ? t('dashboard.galleryOpen')
      : t('dashboard.galleryStart'))

const buildLabel = computed(() =>
  buildBusy.value ? t('dashboard.previewStarting') : t('nav.buildNow') || 'Build')
const previewOnlyLabel = computed(() =>
  buildBusy.value ? t('dashboard.previewStarting') : t('settings.preview') || 'Preview')

async function load() {
  try {
    const ws = await readJson<Record<string, any>>('.chronicle/workspace.json') ?? {}
    if (ws.gitAutoCommit !== undefined) gitAutoCommit.value = !!ws.gitAutoCommit
    if (ws.gitAutoPush !== undefined) gitAutoPush.value = !!ws.gitAutoPush
    if (ws.gitCommitTemplate) gitCommitTemplate.value = ws.gitCommitTemplate
    if (ws.previewAutoOpen !== undefined) previewAutoOpen.value = !!ws.previewAutoOpen
    if (ws.previewPort) previewPort.value = ws.previewPort
    if (ws.gitLastSync) lastSync.value = ws.gitLastSync
  } catch {}
}

onMounted(() => { load() })

async function save() {
  try {
    const ws = await readJson<Record<string, any>>('.chronicle/workspace.json') ?? {}
    Object.assign(ws, {
      gitAutoCommit: gitAutoCommit.value,
      gitAutoPush: gitAutoPush.value,
      gitCommitTemplate: gitCommitTemplate.value,
      previewAutoOpen: previewAutoOpen.value,
      previewPort: previewPort.value,
    })
    await writeJson('.chronicle/workspace.json', ws)
    show(t('settings.savedNeedRebuild') as string, { status: 'success' })
  } catch { show('Save failed', { status: 'error' }) }
}

async function syncNow() {
  try {
    const isElec = typeof window !== 'undefined' && !!(window as any).chronicleElectron?.isElectron
    if (isElec) {
      const result = await (window as any).chronicleElectron.invoke('git:sync')
      if (!result?.ok) throw new Error(result?.message || 'Sync failed')
    } else {
      const resp = await fetch('/api/git/sync', { method: 'POST' })
      if (!resp.ok) throw new Error((await resp.json()).error || 'Sync failed')
    }
    lastSync.value = new Date().toLocaleString()
    const ws = await readJson<Record<string, any>>('.chronicle/workspace.json') ?? {}
    ws.gitLastSync = lastSync.value
    await writeJson('.chronicle/workspace.json', ws)
    show(t('nav.synced') as string, { status: 'success' })
  } catch (e: any) {
    show(e?.message || t('nav.syncFailed') as string, { status: 'error' })
  }
}

function openPreview(url: string) {
  window.open(url, '_blank', 'noopener')
}

async function buildNow() {
  if (buildBusy.value) return
  previewBuilding.value = true
  try {
    const shouldPreview = previewAutoOpen.value === true
    const result = await triggerBuild({
      source: t('notification.source.localPreview') as string,
      reason: 'preview',
      preview: shouldPreview,
      t: (k: string) => t(k) as string,
    })
    if (shouldPreview && result?.previewUrl) {
      await refreshPreviewStatus()
      if (previewRunning.value && previewUrl.value) openPreview(previewUrl.value)
      else show(t('dashboard.previewFailed') as string, { status: 'error' })
    }
  } catch {} finally {
    previewBuilding.value = false
  }
}

async function previewOnly() {
  if (buildBusy.value) return
  if (previewRunning.value && previewUrl.value) {
    openPreview(previewUrl.value)
    return
  }
  previewBuilding.value = true
  try {
    const resp = await fetch('/api/preview/start', { method: 'POST' })
    const data = await resp.json()
    if (data.success && data.previewUrl) {
      await refreshPreviewStatus()
      if (previewRunning.value && previewUrl.value) openPreview(previewUrl.value)
      else show(t('dashboard.previewInvalid') as string, { status: 'error' })
    } else if (!data.success) show(data.error || t('settings.buildFailed') as string, { status: 'error' })
  } catch {} finally {
    previewBuilding.value = false
  }
}

async function stopPreview() {
  try { await fetch('/api/preview/stop', { method: 'POST' }) } catch {}
  await refreshPreviewStatus()
}

async function openGallery() {
  if (galleryStarting.value) return
  if (galleryReady.value && galleryServerUrl.value) {
    window.open(galleryServerUrl.value, '_blank', 'noopener')
    return
  }
  galleryError.value = ''
  try {
    await startGalleryServer()
  } catch (e: any) {
    galleryError.value = e?.message || t('dashboard.galleryFailed') as string
  }
}

async function stopGalleryAction() {
  galleryError.value = ''
  await stopGalleryServer()
}
</script>

<style scoped>
.hint { color: var(--app-text-sec); margin-top: -4px; margin-bottom: 12px; }
.form-row { margin-bottom: 14px; display: flex; flex-direction: column; gap: 6px; }
.form-row:last-child { margin-bottom: 0; }
.desc { font-size: 0.82rem; color: var(--app-text-sec); }
button:disabled { opacity: 0.6; cursor: not-allowed; pointer-events: none; }
.gallery-entry__hint { max-width: 62ch; margin: 0 0 12px; }
.gallery-entry__actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.gallery-entry__actions code { padding: 5px 9px; border-radius: 6px; background: var(--comp-bg-alt); color: var(--app-text-sec); font-family: var(--app-font-stack-mono); font-size: 0.8rem; }
.gallery-entry__url { display: block; word-break: break-all; }
.gallery-port { color: var(--accent); font-weight: 800; font-variant-numeric: tabular-nums; }
</style>
