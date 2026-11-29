import { reactive } from 'vue'

export interface BackgroundStudioOptions {
  initial?: Record<string, any>
  allowVideo?: boolean
}

export interface BackgroundStudioState {
  open: boolean
  initial: Record<string, any>
  allowVideo: boolean
}

type Resolve = (value: any | null) => void

const state = reactive<BackgroundStudioState>({
  open: false,
  initial: {},
  allowVideo: false,
})

let resolveCurrent: Resolve | null = null

export function getBackgroundStudioState(): BackgroundStudioState {
  return state
}

/** Imperative API: open the background studio and await its result. */
export function openBackgroundStudio(options: BackgroundStudioOptions = {}): Promise<any | null> {
  resolveCurrent?.(null)
  state.initial = options.initial || {}
  state.allowVideo = options.allowVideo === true
  state.open = true
  return new Promise<any | null>((resolve) => {
    resolveCurrent = resolve
  })
}

export function closeBackgroundStudio(result: any | null = null): void {
  state.open = false
  const resolve = resolveCurrent
  resolveCurrent = null
  resolve?.(result)
}
