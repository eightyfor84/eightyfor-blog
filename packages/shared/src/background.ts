export type BackgroundLayerType = 'image' | 'video' | 'html'
export type BackgroundHtmlType = 'texture' | 'fx' | 'overlay' | 'custom'
export type BackgroundFit = 'cover' | 'contain' | 'fill' | 'tile' | 'custom'

export interface BackgroundLayer {
  id?: string
  type: BackgroundLayerType
  /** Image/video URL (usually /data/background/...). */
  src?: string
  /** Static fallback/poster image. */
  fallback?: string
  mode?: BackgroundFit
  posX?: number
  posY?: number
  size?: number
  /** HTML layer visual preset. */
  preset?: string
  /** HTML layer texture overlay. */
  texture?: string
  /** Blur applied to the HTML layer. */
  blur?: number
  /** HTML layer kind. Determines which inspector fields apply. */
  htmlType?: BackgroundHtmlType
  /** Preset-specific parameters (colors, angle, intensity, speed, …). */
  params?: Record<string, string | number | boolean>
  /** Enable the built-in scan highlight for scan-capable textures. */
  scan?: boolean
  /** @deprecated use params.color1 */
  color?: string
  /** @deprecated use params.color2 */
  color2?: string
  /** Layer opacity, 0–100. */
  opacity?: number
  /** Custom HTML fragment. */
  html?: string
  /** Theme visibility. Defaults to both. */
  displayMode?: 'both' | 'light' | 'dark'
  autoplay?: boolean
  loop?: boolean
  playbackRate?: number
}

export interface BackgroundPresetParam {
  key: string
  type: 'color' | 'range' | 'toggle' | 'number'
  label: { en: string; 'zh-CN': string }
  default: string | number | boolean
  /** A numeric value that can also be set to the `time` sentinel. */
  randomizable?: boolean
  min?: number
  max?: number
  step?: number
  unit?: string
}

export interface BackgroundPreset {
  id: string
  label: { en: string; 'zh-CN': string }
  params: BackgroundPresetParam[]
}

export const HTML_PRESETS: BackgroundPreset[] = [
  { id: 'none', label: { en: 'None', 'zh-CN': '无' }, params: [] },
  {
    id: 'aurora',
    label: { en: 'Aurora', 'zh-CN': '极光' },
    params: [
      { key: 'color1', type: 'color', label: { en: 'Color 1', 'zh-CN': '颜色 1' }, default: '#22d3ee' },
      { key: 'color2', type: 'color', label: { en: 'Color 2', 'zh-CN': '颜色 2' }, default: '#34d399' },
      { key: 'speed', type: 'range', label: { en: 'Speed', 'zh-CN': '速度' }, default: 1, min: 0.25, max: 3, step: 0.25, unit: '×' },
    ],
  },
  {
    id: 'ribbon-drift',
    label: { en: 'Ribbon Drift', 'zh-CN': '光带漂移' },
    params: [
      { key: 'color1', type: 'color', label: { en: 'Main glow', 'zh-CN': '主光晕' }, default: '#ff9664' },
      { key: 'color2', type: 'color', label: { en: 'Secondary glow', 'zh-CN': '次光晕' }, default: '#dd406e' },
      { key: 'color3', type: 'color', label: { en: 'Accent glow', 'zh-CN': '点缀光' }, default: '#ffc56e' },
    ],
  },
  {
    id: 'starfield',
    label: { en: 'Starfield', 'zh-CN': '星点' },
    params: [
      { key: 'color', type: 'color', label: { en: 'Star color', 'zh-CN': '星点颜色' }, default: '#ffffff' },
      { key: 'density', type: 'range', label: { en: 'Density', 'zh-CN': '密度' }, default: 140, min: 20, max: 360, step: 10 },
      { key: 'size', type: 'range', label: { en: 'Star size', 'zh-CN': '星点大小' }, default: 1.6, min: 0.5, max: 6, step: 0.1, unit: 'px' },
      { key: 'twinkleSpeed', type: 'range', label: { en: 'Twinkle speed', 'zh-CN': '闪烁速度' }, default: 1, min: 0.25, max: 4, step: 0.25, unit: '×' },
      { key: 'twinkleDensity', type: 'range', label: { en: 'Twinkle density', 'zh-CN': '闪烁密度' }, default: 60, min: 0, max: 100, step: 5, unit: '%' },
      { key: 'seed', type: 'number', label: { en: 'Twinkle seed', 'zh-CN': '闪烁种子' }, default: 2026, min: 1, max: 999999, step: 1, randomizable: true },
    ],
  },
  {
    id: 'spotlight',
    label: { en: 'Spotlight', 'zh-CN': '单点光源' },
    params: [
      { key: 'color', type: 'color', label: { en: 'Color', 'zh-CN': '颜色' }, default: '#22d3ee' },
      { key: 'x', type: 'range', label: { en: 'X', 'zh-CN': '水平位置' }, default: 50, min: 0, max: 100, step: 1, unit: '%' },
      { key: 'y', type: 'range', label: { en: 'Y', 'zh-CN': '垂直位置' }, default: 35, min: 0, max: 100, step: 1, unit: '%' },
      // Radius is a share of the layer's shorter side (cqmin), so the glow is
      // always a circle: 1 ≈ a small dot, 100 = one full short side, 200 covers
      // a wide viewport edge to edge.
      { key: 'radius', type: 'range', label: { en: 'Radius', 'zh-CN': '发光半径' }, default: 45, min: 1, max: 200, step: 1, unit: '%' },
      { key: 'intensity', type: 'range', label: { en: 'Intensity', 'zh-CN': '亮度' }, default: 80, min: 10, max: 100, step: 5, unit: '%' },
      { key: 'animated', type: 'toggle', label: { en: 'Blink', 'zh-CN': '闪烁' }, default: false },
      { key: 'amplitude', type: 'range', label: { en: 'Blink depth', 'zh-CN': '闪烁幅度' }, default: 20, min: 0, max: 100, step: 5, unit: '%' },
      { key: 'speed', type: 'range', label: { en: 'Blink speed', 'zh-CN': '闪烁速度' }, default: 1, min: 0.25, max: 4, step: 0.25, unit: '×' },
    ],
  },
  {
    id: 'nexttale',
    label: { en: 'Next Tale', 'zh-CN': '新篇' },
    params: [
      { key: 'color1', type: 'color', label: { en: 'Color 1', 'zh-CN': '颜色 1' }, default: '#214f4a' },
      { key: 'color2', type: 'color', label: { en: 'Color 2', 'zh-CN': '颜色 2' }, default: '#8f4a2f' },
      { key: 'speed', type: 'range', label: { en: 'Speed', 'zh-CN': '速度' }, default: 1, min: 0.25, max: 3, step: 0.25, unit: '×' },
    ],
  },
  {
    id: 'gradient',
    label: { en: 'Gradient', 'zh-CN': '渐变' },
    params: [
      { key: 'color1', type: 'color', label: { en: 'Color 1', 'zh-CN': '颜色 1' }, default: '#0ea5e9' },
      { key: 'color2', type: 'color', label: { en: 'Color 2', 'zh-CN': '颜色 2' }, default: '#14b8a6' },
      { key: 'angle', type: 'range', label: { en: 'Angle', 'zh-CN': '角度' }, default: 135, min: 0, max: 360, step: 1, unit: 'deg' },
    ],
  },
  {
    id: 'mesh',
    label: { en: 'Mesh', 'zh-CN': '网格光晕' },
    params: [
      { key: 'color1', type: 'color', label: { en: 'Color 1', 'zh-CN': '颜色 1' }, default: '#ff2d95' },
      { key: 'color2', type: 'color', label: { en: 'Color 2', 'zh-CN': '颜色 2' }, default: '#00e5ff' },
      { key: 'color3', type: 'color', label: { en: 'Color 3', 'zh-CN': '颜色 3' }, default: '#a855f7' },
      { key: 'scale', type: 'range', label: { en: 'Scale', 'zh-CN': '缩放' }, default: 100, min: 50, max: 200, step: 5, unit: '%' },
    ],
  },
  {
    id: 'noise',
    label: { en: 'Noise', 'zh-CN': '噪点' },
    params: [
      { key: 'color', type: 'color', label: { en: 'Color', 'zh-CN': '颜色' }, default: '#94a3b8' },
      { key: 'density', type: 'range', label: { en: 'Density', 'zh-CN': '密度' }, default: 3, min: 1, max: 12, step: 1, unit: 'px' },
    ],
  },
]

export interface BackgroundTexture {
  id: string
  label: { en: string; 'zh-CN': string }
  params?: BackgroundPresetParam[]
  /** Texture accepts the built-in scan highlight overlay. */
  supportsScan?: boolean
}

export const HTML_TYPES: { id: BackgroundHtmlType; label: { en: string; 'zh-CN': string } }[] = [
  { id: 'texture', label: { en: 'Texture', 'zh-CN': '纹理' } },
  { id: 'fx', label: { en: 'FX', 'zh-CN': '特效' } },
  { id: 'overlay', label: { en: 'Overlay', 'zh-CN': '叠层' } },
  { id: 'custom', label: { en: 'Custom HTML', 'zh-CN': '自定义 HTML' } },
]

/** Resolve a preset's parameter defaults, then apply saved overrides. */
export function resolvePresetParams(presetId: string | undefined, params: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const preset = HTML_PRESETS.find(item => item.id === (presetId || 'none'))
  return resolveParams(preset?.params || [], params)
}

export interface StarfieldStar {
  x: number
  y: number
  size: number
  opacity: number
  twinkle: boolean
  duration: number
  delay: number
}

/**
 * Deterministic star positions and twinkle phases for the Starfield FX. The
 * same seed always paints the same sky; changing density reveals more stars
 * without reshuffling the existing ones (the PRNG stream is sequential).
 */
export function starfieldStars(params: Record<string, unknown> = {}, options: { now?: number } = {}): StarfieldStar[] {
  const resolved = resolvePresetParams('starfield', params)
  const number = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(resolved[key])
    return Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback))
  }
  const count = Math.round(number('density', 140, 20, 360))
  const baseSize = number('size', 1.6, 0.5, 6)
  const speed = number('twinkleSpeed', 1, 0.25, 4)
  const twinklePercent = number('twinkleDensity', 60, 0, 100)
  const timeSeed = resolved.seed === 'time' || resolved.seed === 'random'
  const rawSeed = timeSeed ? options.now ?? Date.now() : number('seed', 2026, 1, 999999)
  let state = ((Math.floor(Number.isFinite(Number(rawSeed)) ? Number(rawSeed) : Date.now()) >>> 0) ^ 0x9e3779b9) >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  const round = (value: number, places: number) => Number(value.toFixed(places))
  return Array.from({ length: count }, () => {
    const x = round(random() * 100, 3)
    const y = round(random() * 100, 3)
    const size = round(Math.max(0.5, baseSize * (0.42 + random() ** 2 * 1.28)), 2)
    const opacity = round(0.28 + random() * 0.68, 2)
    const twinkle = random() * 100 < twinklePercent
    const duration = round((1.8 + random() * 3.2) / speed, 2)
    const delay = round(-random() * duration, 2)
    return { x, y, size, opacity, twinkle, duration, delay }
  })
}

/**
 * Derived Ribbon Drift paint tokens. Every value is anchored to the three
 * editable colors and becomes transparent when those colors are cleared, so
 * the original layered artwork never leaves an immutable base tint behind.
 */
export function resolveRibbonDriftTokens(colors: { color1?: unknown; color2?: unknown; color3?: unknown }): Record<string, string> {
  const color = (value: unknown) => {
    const text = typeof value === 'string' ? value.trim() : ''
    return text && text.toLowerCase() !== 'transparent' ? text : ''
  }
  const c1 = color(colors.color1)
  const c2 = color(colors.color2) || c1
  const c3 = color(colors.color3) || c2
  const dark = c2 || c3
  return {
    '--bg-ribbon-base1': c1 ? `color-mix(in srgb, ${c1} 22%, #140a17)` : 'transparent',
    '--bg-ribbon-base2': dark ? `color-mix(in srgb, ${dark} 28%, #2b1520)` : 'transparent',
    '--bg-ribbon-haze': c3 || 'transparent',
    '--bg-ribbon-light1': c1 ? `color-mix(in srgb, ${c1} 86%, #fff4ea)` : 'transparent',
    '--bg-ribbon-light2': c2 ? `color-mix(in srgb, ${c2} 84%, #fff1f4)` : 'transparent',
  }
}

export function resolveTextureParams(textureId: string | undefined, params: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const texture = HTML_TEXTURES.find(item => item.id === (textureId || 'none'))
  return resolveParams(texture?.params || [], params)
}

/**
 * Equator-view sphere grid. Camera sits at the sphere centre looking along the
 * equator; latitude lines curve toward the poles while meridians bow naturally.
 */
export function sphereGridSvg(density = 30): string {
  const cx = 100
  const cy = 100
  const maxLon = 72
  const maxLat = 60
  const step = Math.max(5, Math.min(30, Math.round(density / 3)))
  const lonStep = Math.max(4, step)
  const project = (lat: number, lon: number) => {
    const phi = lat * Math.PI / 180
    const lambda = lon * Math.PI / 180
    const z = Math.cos(phi) * Math.cos(lambda)
    if (z <= 0.001) return null
    const x = Math.tan(lambda) / Math.tan(maxLon * Math.PI / 180)
    const y = (Math.tan(phi) / Math.cos(lambda)) / Math.tan(maxLat * Math.PI / 180)
    const r2 = x * x + y * y
    const barrel = 1 + 0.14 * r2
    return [cx + x * barrel * 100, cy - y * barrel * 100] as const
  }
  const paths: string[] = []
  for (let lat = -45; lat <= 45; lat += step) {
    const points: string[] = []
    for (let lon = -84; lon <= 84; lon += 2) {
      const point = project(lon, lat)
      if (point) points.push(`${points.length ? 'L' : 'M'}${point[0].toFixed(2)},${point[1].toFixed(2)}`)
      else if (points.length) break
    }
    if (points.length) paths.push(points.join(' '))
  }
  for (let lon = -80; lon <= 80; lon += lonStep) {
    const points: string[] = []
    for (let lat = -74; lat <= 74; lat += 2) {
      const point = project(lon, lat)
      if (point) points.push(`${points.length ? 'L' : 'M'}${point[0].toFixed(2)},${point[1].toFixed(2)}`)
    }
    if (points.length) paths.push(points.join(' '))
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="0.7" vector-effect="non-scaling-stroke">${paths.map(d => `<path d="${d}" />`).join('')}</g></svg>`
}

/** Mask-only version of the sphere grid: white lines, no fill. */
export function sphereGridMaskUrl(density = 30): string {
  const svg = sphereGridSvg(density).replace('stroke="currentColor"', 'stroke="white"')
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Mask-only SVG patterns for scan-capable textures. */
export function textureMaskUrl(textureId: string | undefined, density?: number): string {
  if ((textureId || 'none') === 'sphere') return sphereGridMaskUrl(density)
  const isDots = textureId === 'dots'
  const isScanlines = textureId === 'scanlines'
  const fallback = isDots ? 18 : isScanlines ? 4 : 42
  const size = Math.max(2, Math.round(density || fallback))
  const pattern = isDots
    ? `<pattern id="p" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><circle cx="${size / 2}" cy="${size / 2}" r="1.4" fill="white"/></pattern>`
    : isScanlines
      ? `<pattern id="p" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><rect width="${size}" height="1" fill="white"/></pattern>`
      : `<pattern id="p" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><path d="M${size} 0H0V${size}" fill="none" stroke="white" stroke-width="1"/></pattern>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" preserveAspectRatio="none"><defs>${pattern}</defs><rect width="${size}" height="${size}" fill="url(#p)"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function textureMaskSize(textureId: string | undefined, density?: number): string {
  if ((textureId || 'none') === 'sphere') return '100% 100%'
  const fallback = textureId === 'dots' ? 18 : textureId === 'scanlines' ? 4 : 42
  const size = Math.max(2, Math.round(density || fallback))
  return `${size}px ${size}px`
}

function resolveParams(definitions: BackgroundPresetParam[], params: Record<string, unknown>): Record<string, string | number | boolean> {
  const resolved: Record<string, string | number | boolean> = {}
  for (const param of definitions) resolved[param.key] = param.default
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') resolved[key] = value
  }
  return resolved
}

export const HTML_TEXTURES: BackgroundTexture[] = [
  { id: 'none', label: { en: 'None', 'zh-CN': '无' } },
  { id: 'grain', label: { en: 'Grain', 'zh-CN': '颗粒' } },
  { id: 'dots', label: { en: 'Dots', 'zh-CN': '点阵' }, supportsScan: true, params: [{ key: 'density', type: 'range', label: { en: 'Density', 'zh-CN': '密度' }, default: 18, min: 8, max: 80, step: 1, unit: 'px' }, { key: 'rotation', type: 'range', label: { en: 'Rotation', 'zh-CN': '旋转' }, default: 0, min: 0, max: 360, step: 1, unit: 'deg' }] },
  { id: 'grid', label: { en: 'Grid', 'zh-CN': '网格' }, supportsScan: true, params: [{ key: 'density', type: 'range', label: { en: 'Density', 'zh-CN': '密度' }, default: 42, min: 12, max: 120, step: 1, unit: 'px' }, { key: 'rotation', type: 'range', label: { en: 'Rotation', 'zh-CN': '旋转' }, default: 0, min: 0, max: 360, step: 1, unit: 'deg' }] },
  { id: 'scanlines', label: { en: 'Scanlines', 'zh-CN': '扫描线' }, supportsScan: true, params: [{ key: 'density', type: 'range', label: { en: 'Density', 'zh-CN': '密度' }, default: 4, min: 2, max: 24, step: 1, unit: 'px' }, { key: 'rotation', type: 'range', label: { en: 'Rotation', 'zh-CN': '旋转' }, default: 0, min: 0, max: 360, step: 1, unit: 'deg' }] },
]

/** Normalize the layers array from background.yml, keeping at most one video.
 *  Order is top-first: index 0 is the topmost layer, the last item the bottom. */
/**
 * Inline styles for an image/video background layer, shared by the Astro
 * renderer, the CMS shell and the Background Studio preview so the three never
 * drift apart.
 *
 * cover / contain / fill map to `object-fit`; tile and custom need
 * background-size / background-position / repeat, which an <img> cannot express.
 */
export function resolveMediaLayerStyle(layer: BackgroundLayer): Record<string, string> {
  const url = layer.src || layer.fallback || ''
  if (!url) return {}
  const size = Number(layer.size ?? 100)
  const mode = layer.mode || 'cover'

  if (layer.type === 'video') {
    if (mode === 'custom') {
      return {
        objectFit: 'cover',
        objectPosition: `${layer.posX ?? 50}% ${layer.posY ?? 50}%`,
        transform: `scale(${size / 100})`,
      }
    }
    return { objectFit: mode === 'contain' ? 'contain' : mode === 'fill' ? 'fill' : 'cover' }
  }

  if (mode === 'tile' || mode === 'custom') {
    return {
      backgroundImage: `url("${url}")`,
      backgroundSize: `${size}%`,
      backgroundPosition: mode === 'custom' ? `${layer.posX ?? 50}% ${layer.posY ?? 50}%` : '0 0',
      backgroundRepeat: mode === 'tile' ? 'repeat' : 'no-repeat',
    }
  }
  return { objectFit: mode === 'contain' ? 'contain' : mode === 'fill' ? 'fill' : 'cover' }
}

/** Cap for a full-viewport background video; decorative layers scale down from here. */
export const FULLSCREEN_VIDEO_MAX_HEIGHT = 1080

/**
 * Target maximum height for a layer-owned video, derived from the explicit
 * layer geometry only (never from a global blur radius). Full-screen/background
 * layers keep the 1080p cap; tile/custom layers scaled below 100% get a lower
 * cap proportional to their display scale (bounded to 360p..1080p).
 */
export function backgroundVideoMaxHeight(layer: Pick<BackgroundLayer, 'mode' | 'size'>): number {
  const mode = layer.mode || 'cover'
  const size = Number(layer.size ?? 100)
  const scaledLayer = mode === 'custom' || mode === 'tile'
  if (!scaledLayer || !Number.isFinite(size) || size >= 100) return FULLSCREEN_VIDEO_MAX_HEIGHT
  const proportional = Math.round((FULLSCREEN_VIDEO_MAX_HEIGHT * Math.max(0, size)) / 100 / 2) * 2
  return Math.max(360, Math.min(FULLSCREEN_VIDEO_MAX_HEIGHT, proportional))
}

export function isDecorativeVideoLayer(layer: Pick<BackgroundLayer, 'mode' | 'size'>): boolean {
  return backgroundVideoMaxHeight(layer) < FULLSCREEN_VIDEO_MAX_HEIGHT
}

/** Stable output stem for a layer video encoded at `maxHeight`. */
export function layerVideoOutputBase(sourceUrl: string, maxHeight: number): string {
  const clean = String(sourceUrl || '').split(/[?#]/)[0]
  let file = clean.split('/').pop() || 'video-layer'
  try { file = decodeURIComponent(file) } catch {}
  const stem = file.replace(/\.[^.]+$/, '').replace(/-h\d+$/i, '')
  const safe = stem.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '') || 'video-layer'
  const height = Math.max(144, Math.min(2160, Math.round(Number(maxHeight) || FULLSCREEN_VIDEO_MAX_HEIGHT)))
  return `${safe}-h${height}`
}

/** True when the URL already points at the converted output for this target height. */
export function isLayerVideoOutputAtHeight(sourceUrl: string, maxHeight: number): boolean {
  const clean = String(sourceUrl || '').split(/[?#]/)[0]
  if (!/\/data\/background\//.test(clean)) return false
  let file = clean.split('/').pop() || ''
  try { file = decodeURIComponent(file) } catch {}
  return file === `${layerVideoOutputBase(clean, maxHeight)}.mp4`
}

export function normalizeBackgroundLayers(input: unknown): BackgroundLayer[] {
  if (!Array.isArray(input)) return []
  const out: BackgroundLayer[] = []
  let videoSeen = false
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const layer = raw as Record<string, unknown>
    const type = layer.type
    if (type !== 'image' && type !== 'video' && type !== 'html') continue
    if (type === 'video') {
      if (videoSeen) continue
      videoSeen = true
    }
    out.push({
      ...(typeof layer.id === 'string' ? { id: layer.id } : {}),
      type,
      ...(type === 'html'
        ? {
            htmlType: layer.htmlType === 'texture' || layer.htmlType === 'fx' || layer.htmlType === 'overlay' || layer.htmlType === 'custom'
              ? layer.htmlType
              : typeof layer.html === 'string' && layer.html.trim()
                ? 'custom'
                : typeof layer.preset === 'string' && layer.preset !== 'none'
                  ? 'fx'
                  : typeof layer.texture === 'string' && layer.texture !== 'none'
                    ? 'texture'
                    : 'fx',
          }
        : {}),
      ...(typeof layer.src === 'string' ? { src: layer.src } : {}),
      ...(typeof layer.fallback === 'string' ? { fallback: layer.fallback } : {}),
      ...(typeof layer.mode === 'string' ? { mode: layer.mode as BackgroundFit } : {}),
      ...(typeof layer.posX === 'number' ? { posX: layer.posX } : {}),
      ...(typeof layer.posY === 'number' ? { posY: layer.posY } : {}),
      ...(typeof layer.size === 'number' ? { size: layer.size } : {}),
      ...(typeof layer.preset === 'string' ? { preset: layer.preset } : {}),
      ...(typeof layer.texture === 'string' ? { texture: layer.texture } : {}),
      ...(typeof layer.blur === 'number' ? { blur: layer.blur } : {}),
      ...(typeof layer.color === 'string' ? { color: layer.color } : {}),
      ...(typeof layer.color2 === 'string' ? { color2: layer.color2 } : {}),
      ...(layer.params && typeof layer.params === 'object' && !Array.isArray(layer.params)
        ? { params: Object.fromEntries(Object.entries(layer.params).filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) as Record<string, string | number | boolean> }
        : {}),
      ...(typeof layer.opacity === 'number' ? { opacity: layer.opacity } : {}),
      ...(typeof layer.scan === 'boolean' ? { scan: layer.scan } : {}),
      ...(typeof layer.html === 'string' ? { html: layer.html } : {}),
      ...(layer.displayMode === 'light' || layer.displayMode === 'dark' || layer.displayMode === 'both' ? { displayMode: layer.displayMode } : {}),
      ...(typeof layer.autoplay === 'boolean' ? { autoplay: layer.autoplay } : {}),
      ...(typeof layer.loop === 'boolean' ? { loop: layer.loop } : {}),
      ...(typeof layer.playbackRate === 'number' ? { playbackRate: layer.playbackRate } : {}),
    })
    const normalized = out[out.length - 1]
    if (normalized.type === 'html' && normalized.texture === 'scan') {
      normalized.texture = 'grid'
      normalized.scan = true
    }
    if (normalized.type === 'html' && normalized.texture === 'sphere') {
      normalized.texture = 'none'
    }
  }
  return out
}
