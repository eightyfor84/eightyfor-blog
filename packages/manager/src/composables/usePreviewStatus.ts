import { computed, onBeforeUnmount, onMounted, reactive } from 'vue'
import type { BuildPhaseProgress } from '@chronicle/shared/src/buildProgress'

interface PreviewStatusState {
  port: number | null
  listening: boolean
  valid: boolean
  running: boolean
  previewUrl: string
  reason: string
  building: boolean
  buildStartedAt: number
  buildMode: string
  buildProgress: BuildPhaseProgress | null
}

const state = reactive<PreviewStatusState>({
  port: null,
  listening: false,
  valid: false,
  running: false,
  previewUrl: '',
  reason: '',
  building: false,
  buildStartedAt: 0,
  buildMode: '',
  buildProgress: null,
})

let timer: number | undefined
let users = 0
let visibilityBound = false
let inFlight: Promise<void> | null = null

/**
 * Ask the manager for the real preview state. The server probes the configured
 * port (TCP) and verifies that the HTTP endpoint is a Chronicle instance.
 */
export function refreshPreviewStatus(): Promise<void> {
  if (typeof fetch !== 'function') return
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      const response = await fetch('/api/preview/status', { cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json().catch(() => null)
      if (!data || typeof data !== 'object') return
      const port = Number(data.port)
      state.port = Number.isFinite(port) && port > 0 ? port : null
      state.listening = data.listening === true
      state.valid = data.valid === true
      // Ready only when the port is listening AND the service is a Chronicle build.
      state.running = data.running === true && state.listening && state.valid
      state.previewUrl = state.running && typeof data.previewUrl === 'string' ? data.previewUrl : ''
      state.reason = typeof data.reason === 'string' ? data.reason : ''
      // This is the manager server's real build lock, not a client notification.
      state.building = data.building === true
      state.buildStartedAt = Number.isFinite(Number(data.buildStartedAt)) ? Number(data.buildStartedAt) : 0
      state.buildMode = typeof data.buildMode === 'string' ? data.buildMode : ''
      const progress = data.buildProgress
      state.buildProgress = progress && Number.isFinite(Number(progress.current)) && Number.isFinite(Number(progress.total)) && Number(progress.total) > 0
        ? { current: Number(progress.current), total: Number(progress.total), label: String(progress.label || '') }
        : null
    } catch {
      /* status is advisory; the next poll or a build result refreshes it */
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

function onPreviewVisibility() {
  if (typeof document !== 'undefined' && !document.hidden) void refreshPreviewStatus()
}

function startPolling() {
  if (typeof window === 'undefined' || timer !== undefined) return
  timer = window.setInterval(() => {
    if (!document.hidden) void refreshPreviewStatus()
  }, 1500)
  if (!visibilityBound) {
    visibilityBound = true
    window.addEventListener('focus', onPreviewVisibility)
    document.addEventListener('visibilitychange', onPreviewVisibility)
  }
}

function stopPolling() {
  if (typeof window !== 'undefined' && timer !== undefined) {
    window.clearInterval(timer)
    timer = undefined
  }
  if (visibilityBound) {
    visibilityBound = false
    window.removeEventListener('focus', onPreviewVisibility)
    document.removeEventListener('visibilitychange', onPreviewVisibility)
  }
}

/**
 * Shared CMS-wide preview status. ManagerLayout keeps one poller alive while
 * any CMS page is open; Dashboard / Build & Preview use the exact same refs.
 */
export function usePreviewStatus() {
  onMounted(() => {
    users += 1
    // Readiness/build state is advisory. Start after first paint/idle so the
    // CMS shell and its data can mount without competing with status probes.
    const start = () => {
      if (users <= 0) return
      startPolling()
      void refreshPreviewStatus()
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
    previewUrl: computed(() => state.running ? state.previewUrl : ''),
    invalid: computed(() => state.listening && !state.valid),
    reason: computed(() => state.reason),
    building: computed(() => state.building),
    buildStartedAt: computed(() => state.buildStartedAt),
    buildMode: computed(() => state.buildMode),
    buildProgress: computed(() => state.buildProgress),
    refreshPreviewStatus,
  }
}
