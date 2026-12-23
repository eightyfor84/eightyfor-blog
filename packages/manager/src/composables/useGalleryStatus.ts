import { computed, onBeforeUnmount, onMounted, reactive } from 'vue'

interface GalleryStatusState {
  port: number | null
  listening: boolean
  valid: boolean
  running: boolean
  starting: boolean
  url: string
  reason: string
}

const state = reactive<GalleryStatusState>({
  port: null,
  listening: false,
  valid: false,
  running: false,
  starting: false,
  url: '',
  reason: '',
})

let timer: number | undefined
let users = 0
let visibilityBound = false
let inFlight: Promise<void> | null = null

/** Query the manager for the Gallery port and validate it is really a Gallery. */
export function refreshGalleryStatus(): Promise<void> {
  if (typeof fetch !== 'function') return
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      const response = await fetch('/api/gallery/status', { cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json().catch(() => null)
      if (!data || typeof data !== 'object') return
      const port = Number(data.port)
      state.port = Number.isFinite(port) && port > 0 ? port : null
      state.listening = data.listening === true
      state.valid = data.valid === true
      state.running = data.running === true && state.listening && state.valid
      state.starting = data.starting === true
      state.url = state.running && typeof data.url === 'string' ? data.url : ''
      state.reason = typeof data.reason === 'string' ? data.reason : ''
    } catch {
      /* advisory; the next poll refreshes it */
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

export async function startGalleryServer(): Promise<void> {
  if (state.starting || state.running) return
  state.starting = true
  try {
    const response = await fetch('/api/gallery/start', { method: 'POST' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.success) throw new Error(data.error || 'Gallery server could not be started')
    await refreshGalleryStatus()
  } catch (error) {
    state.starting = false
    throw error
  }
}

export async function stopGalleryServer(): Promise<void> {
  try {
    await fetch('/api/gallery/stop', { method: 'POST' })
  } catch {
    /* keep polling; a stopped process will be reflected by status */
  }
  await refreshGalleryStatus()
}

function onGalleryVisibility() {
  if (typeof document !== 'undefined' && !document.hidden) void refreshGalleryStatus()
}

function startPolling() {
  if (typeof window === 'undefined' || timer !== undefined) return
  timer = window.setInterval(() => {
    if (!document.hidden) void refreshGalleryStatus()
  }, 1500)
  if (!visibilityBound) {
    visibilityBound = true
    window.addEventListener('focus', onGalleryVisibility)
    document.addEventListener('visibilitychange', onGalleryVisibility)
  }
}

function stopPolling() {
  if (typeof window !== 'undefined' && timer !== undefined) {
    window.clearInterval(timer)
    timer = undefined
  }
  if (visibilityBound) {
    visibilityBound = false
    window.removeEventListener('focus', onGalleryVisibility)
    document.removeEventListener('visibilitychange', onGalleryVisibility)
  }
}

/** Shared CMS-wide Gallery status; ManagerLayout keeps the poller alive. */
export function useGalleryStatus() {
  onMounted(() => {
    users += 1
    const start = () => {
      if (users <= 0) return
      startPolling()
      void refreshGalleryStatus()
    }
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(start, { timeout: 1500 })
    else window.setTimeout(start, 250)
  })
  onBeforeUnmount(() => {
    users = Math.max(0, users - 1)
    if (users === 0) stopPolling()
  })
  return {
    port: computed(() => state.port),
    listening: computed(() => state.listening),
    valid: computed(() => state.valid),
    running: computed(() => state.running && state.listening && state.valid),
    starting: computed(() => state.starting),
    url: computed(() => state.running ? state.url : ''),
    invalid: computed(() => state.listening && !state.valid),
    reason: computed(() => state.reason),
    refreshGalleryStatus,
    startGalleryServer,
    stopGalleryServer,
  }
}
