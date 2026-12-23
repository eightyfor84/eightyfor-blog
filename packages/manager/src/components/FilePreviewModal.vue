<template>
  <Teleport to="body">
    <!-- One shell for every mode: header (title + actions) over a body.
         Images zoom/pan inside the body instead of taking over a second overlay. -->
    <div v-if="state.visible" class="file-preview-overlay" @click.self="closePreview">
      <div class="file-preview-container">
        <header class="file-preview-header">
          <h3 class="file-preview-title">{{ title }}</h3>
          <div class="preview-header-actions">
            <select v-if="showEncoding" v-model="encoding" class="encoding-select" title="Change text encoding">
              <option value="utf-8">UTF-8</option>
              <option value="gbk">GBK</option>
              <option value="iso-8859-1">ISO-8859-1</option>
              <option value="windows-1252">Windows-1252</option>
            </select>
            <a :href="downloadHref" download target="_blank" rel="noopener" class="preview-action-btn" title="Download">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </a>
            <button class="preview-action-btn" @click="closePreview" title="Close">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </header>

        <main class="file-preview-body">
          <!-- Image -->
          <div v-if="state.mode === 'image'" class="fp-image"
            @wheel.prevent="onImgWheel" @mousedown="onImgMouseDown"
            @touchstart.prevent="onImgTouchStart" @touchmove.prevent="onImgTouchMove"
            @touchend="onImgTouchEnd" @touchcancel="onImgTouchEnd">
            <img :src="state.imageSrc" :alt="title" draggable="false"
              :class="{ 'is-dragging': imgState.isDragging }"
              :style="{ transform: `translate(${imgState.x}px, ${imgState.y}px) scale(${imgState.scale})` }"
              @dragstart.prevent />
          </div>

          <!-- Audio -->
          <div v-else-if="state.file?.type === 'Audio'" class="fp-media">
            <audio :src="state.file?.path" controls preload="metadata" style="width:70%" />
          </div>

          <!-- Video -->
          <div v-else-if="state.file?.type === 'Video'" class="fp-media">
            <video :src="state.file?.path" controls preload="metadata" style="width:90%" />
          </div>

          <!-- PDF -->
          <div v-else-if="isPdf" class="fp-doc">
            <object :data="state.file?.path" type="application/pdf" width="100%" height="100%">
              <div class="fp-file" style="flex-direction:column">
                <p>PDF preview not supported in this browser.</p>
                <p><a :href="state.file?.path" target="_blank" rel="noopener" style="color:var(--accent)">Download PDF</a></p>
              </div>
            </object>
          </div>

          <!-- Text -->
          <div v-else-if="isTextFile" class="text-wrapper">
            <div class="text-scroll-container">
              <div v-if="loading" class="loading-state">Loading…</div>
              <pre v-else-if="textHtml" class="fp-text" v-html="textHtml" />
              <div v-else class="fp-file" style="flex-direction:column">
                <p v-if="textError" class="fp-unsupported">{{ textError }}</p>
                <p v-else class="fp-unsupported">No text content</p>
              </div>
            </div>
          </div>

          <!-- Unsupported -->
          <div v-else class="fp-file" style="flex-direction:column">
            <p style="font-size:1.2rem;color:var(--app-text-pri)">{{ state.file?.name }}</p>
            <p class="fp-unsupported">Preview not available for this file type.</p>
          </div>
        </main>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import '@chronicle/shared/src/styles/chronicle-markdown.css'
import '@chronicle/shared/src/styles/chronicle-markdown.math.css'
import '@chronicle/shared/src/styles/chronicle-markdown.mermaid.css'
import { readText } from '../data/dataAccess'
import { ref, watch, computed, onMounted, onUnmounted } from 'vue'
import { usePreview } from '../composables/usePreview'
import DOMPurify from 'dompurify'

const { state, imgState, closePreview } = usePreview()
const loading = ref(false)
const encoding = ref('utf-8')
const textHtml = ref('')
const textError = ref('')

const TEXT_EXTENSIONS = /\.(txt|json|js|ts|jsx|tsx|css|scss|less|html|xml|svg|log|csv|yml|yaml|py|java|c|cpp|h|hpp|sh|bat|ps1|toml|ini|cfg|env|nginx|conf)$/i

const isTextFile = computed(() => {
  if (state.directText) return true
  const name = state.file?.name || ''
  return state.file?.type === 'Code/Text' || TEXT_EXTENSIONS.test(name)
})

const isPdf = computed(() => {
  const name = state.file?.name || ''
  return (state.file?.type === 'Document' && name.endsWith('.pdf')) || name.endsWith('.pdf')
})

/** Encoding only matters for text in file mode. */
const showEncoding = computed(() => state.mode === 'file' && isTextFile.value)

/** Header title: file name in file mode, file name from the URL in image mode. */
const title = computed(() => {
  if (state.mode === 'image') {
    if (state.imageTitle) return state.imageTitle
    const raw = state.imageSrc || ''
    const name = raw.split('?')[0].split('#')[0].split('/').pop() || ''
    try { return decodeURIComponent(name) } catch { return name }
  }
  return state.file?.name || 'Preview'
})

const downloadHref = computed(() => state.mode === 'image' ? state.imageSrc : (state.file?.path || ''))

function escapeHtml(str: string) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const MAX_LINES = 200, MAX_LINE_LEN = 300

function renderTextLines(decoded: string): string {
  const lines = decoded.split(/\r?\n/)
  const out: string[] = []
  for (let i = 0; i < Math.min(lines.length, MAX_LINES); i++) {
    const line = lines[i] || ''
    if (line.length > MAX_LINE_LEN) {
      out.push(escapeHtml(line.slice(0, MAX_LINE_LEN)) + '<span class="fp-truncated">…</span>')
    } else {
      out.push(escapeHtml(line))
    }
  }
  if (lines.length > MAX_LINES) out.push('<span class="fp-truncated">…</span>')
  return DOMPurify.sanitize(out.join('\n'), { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'] })
}

async function loadText() {
  if (!state.file?.path) { textError.value = 'No file URL'; return }
  loading.value = true; textError.value = ''; textHtml.value = ''
  try {
    // Normalize path: strip /api/, /server/data/, leading slashes
    const relPath = state.file.path.replace(/^\/?(api\/|server\/data\/)/, '').replace(/^\//, '')
    const text = await readText(relPath)
    if (!text) throw new Error('Failed to load file')
    // readText 已返回解码后的字符串（Electron IPC / browser 均 UTF-8）
    const decoded = text

    textHtml.value = renderTextLines(decoded)
  } catch (e: any) {
    const msg = e?.message || ''
    textError.value = msg.includes('ERR_FILE_NOT_FOUND') || msg.includes('blob:')
      ? 'This file was added in the current session and is no longer available. Save & reload to preview.'
      : (msg || 'Failed to load text')
  } finally { loading.value = false }
}

watch([() => state.file, encoding], ([newFile, _enc]) => {
  if (!state.visible || state.mode !== 'file') return
  if (state.directText) {
    loading.value = false
    textError.value = ''
    textHtml.value = state.directHtml
      ? DOMPurify.sanitize(state.directHtml, { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'] })
      : renderTextLines(state.directText)
    return
  }
  if (!newFile) return
  if (isTextFile.value) loadText()
  else { textHtml.value = ''; loading.value = false }
}, { immediate: true })

watch(() => state.file, () => { encoding.value = 'utf-8' })

// ── Image handlers ──────────────────────────────────────
function onImgWheel(e: WheelEvent) { imgState.scale = Math.min(Math.max(0.5, imgState.scale * (e.deltaY > 0 ? 0.9 : 1.1)), 5) }
function onImgMouseDown(e: MouseEvent) { imgState.isDragging = true; imgState.startX = e.clientX - imgState.x; imgState.startY = e.clientY - imgState.y }
function onImgMouseMove(e: MouseEvent) { if (!imgState.isDragging) return; imgState.x = e.clientX - imgState.startX; imgState.y = e.clientY - imgState.startY }
function onImgMouseUp() { imgState.isDragging = false }

// Touch: one finger pans, two fingers pinch-zoom.
let touchPanning = false
let pinchStartDist = 0
let pinchStartScale = 1
let pinchAnchorX = 0
let pinchAnchorY = 0
function onImgTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    touchPanning = true
    pinchStartDist = 0
    imgState.isDragging = true
    imgState.startX = e.touches[0].clientX - imgState.x
    imgState.startY = e.touches[0].clientY - imgState.y
  } else if (e.touches.length >= 2) {
    touchPanning = false
    const a = e.touches[0], b = e.touches[1]
    pinchStartDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
    pinchStartScale = imgState.scale
    pinchAnchorX = (a.clientX + b.clientX) / 2 - imgState.x
    pinchAnchorY = (a.clientY + b.clientY) / 2 - imgState.y
    imgState.isDragging = true
  }
}
function onImgTouchMove(e: TouchEvent) {
  if (e.touches.length === 1 && touchPanning) {
    imgState.x = e.touches[0].clientX - imgState.startX
    imgState.y = e.touches[0].clientY - imgState.startY
  } else if (e.touches.length >= 2 && pinchStartDist > 0) {
    const a = e.touches[0], b = e.touches[1]
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    imgState.scale = Math.min(Math.max(0.5, pinchStartScale * (dist / pinchStartDist)), 5)
    imgState.x = (a.clientX + b.clientX) / 2 - pinchAnchorX
    imgState.y = (a.clientY + b.clientY) / 2 - pinchAnchorY
  }
}
function onImgTouchEnd(e: TouchEvent) {
  if (e.touches.length === 1) {
    touchPanning = true
    pinchStartDist = 0
    imgState.startX = e.touches[0].clientX - imgState.x
    imgState.startY = e.touches[0].clientY - imgState.y
  } else if (e.touches.length === 0) {
    touchPanning = false
    pinchStartDist = 0
    imgState.isDragging = false
  }
}

// ── Keyboard / body scroll lock ─────────────────────────
function onKey(e: KeyboardEvent) { if (e.key === 'Escape') closePreview() }
watch(() => state.visible, (v) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = v ? 'hidden' : ''
})
onMounted(() => {
  document.addEventListener('keydown', onKey)
  window.addEventListener('mousemove', onImgMouseMove)
  window.addEventListener('mouseup', onImgMouseUp)
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('mousemove', onImgMouseMove)
  window.removeEventListener('mouseup', onImgMouseUp)
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})
</script>
