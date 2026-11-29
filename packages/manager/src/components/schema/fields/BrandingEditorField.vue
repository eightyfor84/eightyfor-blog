<template>
  <div class="branding-field" :class="{ 'branding-field--disabled': avatarAsIcon }">
    <p class="branding-field__hint">{{ t('branding.hint') }}</p>
    <p class="branding-field__hint branding-field__drop">{{ t('branding.dragHint') }}</p>
    <p v-if="avatarAsIcon" class="branding-field__notice">{{ t('branding.avatarFallbackActive') }}</p>
    <div class="branding-grid">
      <div
        v-for="slot in slots"
        :key="slot.file"
        class="branding-slot"
        :class="{ 'is-dragover': dragSlot === slot.file }"
        @dragover.prevent="dragSlot = slot.file"
        @dragleave="dragSlot = null"
        @drop.prevent="onDrop(slot.file, slot.accept, $event)"
      >
        <div class="branding-slot__head">
          <strong>{{ slot.label }}</strong>
          <code>{{ slot.file }}</code>
        </div>
        <div class="branding-slot__preview">
          <img v-if="files[slot.file]" :src="`/server/data/branding/${slot.file}`" alt="" />
          <span v-else>{{ t('branding.empty') }}</span>
        </div>
        <div class="branding-slot__actions">
          <label class="chr-fb-btn narrow" :class="{ disabled: avatarAsIcon }">
            {{ files[slot.file] ? t('branding.replace') : t('branding.upload') }}
            <input type="file" :accept="slot.accept" hidden :disabled="avatarAsIcon" @change="onPick(slot.file, $event)" />
          </label>
          <button type="button" class="chr-fb-btn narrow" :disabled="avatarAsIcon" :title="t('branding.choose')" @click="pickerSlot = slot.file">
            <span class="icon-svg" v-html="Icons.folder" />
          </button>
          <button v-if="files[slot.file]" type="button" class="chr-fb-btn chr-fb-btn--danger narrow" :disabled="avatarAsIcon" @click="remove(slot.file)">×</button>
        </div>
      </div>
    </div>
    <p v-if="status" class="branding-field__status">{{ status }}</p>

    <div v-if="pickerSlot" class="branding-picker-overlay" @click.self="pickerSlot = null">
      <div class="branding-picker-modal">
        <header>
          <strong>{{ t('branding.choose') }}</strong>
          <button type="button" class="close-btn" @click="pickerSlot = null">×</button>
        </header>
        <FilePicker
          selection-mode="single"
          :restricted-types="['image']"
          :allow-upload="true"
          @select="onWorkspacePick"
          @cancel="pickerSlot = null"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { deleteFile, readDir, uploadFile } from '../../../data/dataAccess'
import FilePicker from '../../FilePicker.vue'
import { Icons } from '../../../utils/icons'

const props = withDefaults(defineProps<{ modelValue?: any; schema?: Record<string, any>; label?: string; hint?: string; formData?: Record<string, any> }>(), {})
const avatarAsIcon = computed(() => Boolean(props.formData?.appearance?.useAvatarAsIcon ?? props.formData?.useAvatarAsIcon))

const { t } = useI18n()
const DIR = 'data/branding'
const slots = [
  { file: 'favicon.svg', label: 'Favicon SVG', accept: '.svg,image/svg+xml' },
  { file: 'favicon-32.png', label: 'Favicon 32', accept: '.png,image/png' },
  { file: 'favicon.ico', label: 'Favicon ICO', accept: '.ico,image/x-icon' },
  { file: 'apple-touch-icon.png', label: 'Apple Touch Icon', accept: '.png,image/png' },
  { file: 'icon-192.png', label: 'PWA 192', accept: '.png,image/png' },
  { file: 'icon-512.png', label: 'PWA 512', accept: '.png,image/png' },
  { file: 'og-default.png', label: 'OG Image', accept: '.png,.jpg,.jpeg,.webp,image/*' },
]
const files = reactive<Record<string, boolean>>({})
const status = ref('')
const dragSlot = ref<string | null>(null)
const pickerSlot = ref<string | null>(null)

onMounted(load)

async function load() {
  const names = (await readDir(DIR)) || []
  for (const slot of slots) files[slot.file] = names.includes(slot.file)
}

async function onPick(fileName: string, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const accept = slots.find(slot => slot.file === fileName)?.accept || ''
  if (!isAllowed(file.name, accept)) {
    status.value = t('branding.invalidFormat', { file: fileName })
    return
  }
  await uploadSlot(fileName, file)
}

async function onDrop(fileName: string, accept: string, event: DragEvent) {
  dragSlot.value = null
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  if (!isAllowed(file.name, accept)) {
    status.value = t('branding.invalidFormat', { file: fileName })
    return
  }
  await uploadSlot(fileName, file)
}

function isAllowed(name: string, accept: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  return accept.split(',').some(item => item.trim() === `.${ext}`)
}

async function uploadSlot(fileName: string, file: File) {
  status.value = t('branding.uploading')
  const ok = await uploadFile(`${DIR}/${fileName}`, file)
  status.value = ok ? t('branding.uploaded') : t('branding.uploadFailed')
  if (ok) await load()
}

async function onWorkspacePick(entry: any) {
  const slot = pickerSlot.value
  if (!slot || !entry) return
  const picked = Array.isArray(entry) ? entry[0] : entry
  const url = picked?.uploadedUrl || picked?.url
  if (!url) return
  const source = url.startsWith('asset://') ? `data/assets/${url.slice(8)}` : url.replace(/^\//, '')
  const dest = `${DIR}/${slot}`
  if (source !== dest) {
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
    } catch {
      status.value = t('branding.uploadFailed')
      return
    }
  }
  pickerSlot.value = null
  status.value = t('branding.uploaded')
  await load()
}

async function remove(fileName: string) {
  if (!window.confirm(t('branding.confirmRemove', { file: fileName }))) return
  const ok = await deleteFile(`${DIR}/${fileName}`)
  status.value = ok ? t('branding.removed') : t('branding.removeFailed')
  if (ok) await load()
}
</script>

<style scoped>
.branding-field { display: grid; gap: .8rem; }
.branding-field__hint { margin: 0; color: var(--comp-text-sec); font-size: .82rem; }
.branding-field__drop { font-size: .74rem; opacity: .8; }
.branding-field--disabled .branding-grid { opacity: .45; }
.branding-field__notice { margin: 0; padding: .4rem .55rem; border-radius: 8px; background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--comp-text-sec); font-size: .78rem; }
.chr-fb-btn.disabled { opacity: .45; cursor: not-allowed; }
.branding-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: .7rem; }
.branding-slot { display: grid; gap: .45rem; padding: .65rem; border: 1px solid var(--border-color); border-radius: 12px; background: var(--app-bg-sec); transition: border-color .15s, background .15s; }
.branding-slot.is-dragover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, var(--app-bg-sec)); }
.branding-slot__head { display: flex; justify-content: space-between; gap: .4rem; align-items: baseline; }
.branding-slot__head strong { font-size: .82rem; }
.branding-slot__head code { font-size: .66rem; color: var(--comp-text-sec); }
.branding-slot__preview { min-height: 56px; display: grid; place-items: center; border-radius: 8px; background: var(--app-bg-pri); }
.branding-slot__preview img { max-width: 48px; max-height: 48px; object-fit: contain; }
.branding-slot__preview span { color: var(--comp-text-sec); font-size: .72rem; }
.branding-slot__actions { display: flex; gap: .35rem; align-items: center; }
.branding-slot__actions label { cursor: pointer; }
.branding-field__status { margin: 0; color: var(--comp-text-sec); font-size: .8rem; }
.branding-picker-overlay { position: fixed; inset: 0; z-index: 10020; display: grid; place-items: center; padding: 1rem; background: rgba(0,0,0,.45); backdrop-filter: blur(8px); }
.branding-picker-modal { width: min(900px, 94vw); height: min(680px, 88vh); display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; border: 1px solid var(--border-color); background: var(--app-bg-sec); }
.branding-picker-modal header { display: flex; align-items: center; justify-content: space-between; padding: .7rem 1rem; border-bottom: 1px solid var(--border-color); }
.branding-picker-modal header .close-btn { border: none; background: transparent; color: var(--comp-text-sec); cursor: pointer; font-size: 1.2rem; }
.branding-picker-modal :deep(.file-picker) { flex: 1; min-height: 0; }
</style>
