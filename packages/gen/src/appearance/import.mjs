/**
 * Offline appearance importer: reads an existing Astro theme's CSS custom
 * properties and writes a portable Design Profile plus the matching values in
 * data/site.yml. The source theme is never executed or loaded at runtime.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

export const APPEARANCE_PROFILE_SCHEMA = 1
export const APPEARANCE_IMPORTER_VERSION = 1

const COLOR_KEYS = {
  accent: ['accent', 'color-accent', 'primary', 'color-primary', 'brand', 'theme-accent'],
  background: ['background', 'background-color', 'bg', 'color-bg', 'body-bg', 'bg-base'],
  foreground: ['foreground', 'foreground-color', 'color-fg', 'text', 'color-text', 'fg', 'body-color', 'text-primary'],
}
const FONT_KEYS = ['font-sans', 'font-family', 'font-body', 'app-font-stack']

function slug(value, fallback = 'imported') {
  const id = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return id || fallback
}

function normalizeName(value) {
  return String(value || '').replace(/^--/, '').trim().toLowerCase()
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
}

function normalizeColor(value) {
  let v = String(value || '').trim().replace(/^["']|["']$/g, '')
  if (/^#[0-9a-f]{3}$/i.test(v)) return '#' + v.slice(1).split('').map((x) => x + x).join('')
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase()
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i)
  if (rgb) return rgbToHex(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]))
  return ''
}

function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return 0
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function readCssVars(text) {
  const vars = new Map()
  const re = /(--[\w-]+)\s*:\s*([^;{}]+);/g
  let match
  while ((match = re.exec(text))) {
    vars.set(normalizeName(match[1]), match[2].trim())
  }
  return vars
}

function collectMediaBlocks(css) {
  const blocks = []
  const re = /@media\b/g
  let match
  while ((match = re.exec(css))) {
    const open = css.indexOf('{', match.index)
    if (open < 0) break
    let depth = 0
    let end = -1
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
        depth--
        if (depth === 0) { end = i + 1; break }
      }
    }
    if (end < 0) break
    const header = css.slice(match.index, open)
    const mode = /prefers-color-scheme\s*:\s*(light|dark)/i.exec(header)?.[1]
    if (mode) {
      blocks.push({ mode: mode.toLowerCase(), vars: readCssVars(css.slice(open + 1, end - 1)) })
    }
    re.lastIndex = end
  }
  return blocks
}

function stripMediaBlocks(css) {
  let out = ''
  let i = 0
  while (i < css.length) {
    const at = css.indexOf('@media', i)
    if (at < 0) { out += css.slice(i); break }
    out += css.slice(i, at)
    const open = css.indexOf('{', at)
    if (open < 0) break
    let depth = 0
    let end = css.length
    for (let j = open; j < css.length; j++) {
      if (css[j] === '{') depth++
      else if (css[j] === '}') {
        depth--
        if (depth === 0) { end = j + 1; break }
      }
    }
    i = end
  }
  return out
}

function resolveValue(value, vars, seen = new Set()) {
  if (typeof value !== 'string') return value
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)$/.exec(value.trim())
  if (!ref) return value
  const key = normalizeName(ref[1])
  if (seen.has(key)) return ''
  seen.add(key)
  if (vars.has(key)) return resolveValue(vars.get(key), vars, seen)
  return ref[2]?.trim() || ''
}

function resolveVars(vars) {
  const out = {}
  for (const [key, value] of vars) out[key] = resolveValue(value, vars)
  return out
}

function pick(map, names) {
  for (const name of names) {
    const value = map[name]
    if (value) return value
  }
  return ''
}

function classifyFont(value) {
  const v = String(value || '').toLowerCase()
  if (!v) return ''
  if (v.includes('mono')) return 'mono'
  if (v.includes('serif') && !v.includes('sans-serif')) return 'serif'
  return 'sans'
}

function listFiles(dir, { extensions, limit = 600 }) {
  const files = []
  const walk = (current) => {
    if (files.length >= limit) return
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', '.astro'].includes(entry.name)) continue
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) files.push(full)
      if (files.length >= limit) break
    }
  }
  walk(dir)
  return files
}

export function extractAppearanceFromCss(sourceDir) {
  const cssFiles = listFiles(sourceDir, { extensions: ['.css'] })
  const baseVars = new Map()
  const light = new Map()
  const dark = new Map()
  for (const file of cssFiles) {
    const css = fs.readFileSync(file, 'utf8')
    // Only declarations in the top-level are the baseline; media blocks are
    // read separately and override the baseline for their colour scheme.
    const withoutMedia = stripMediaBlocks(css)
    for (const [key, value] of readCssVars(withoutMedia)) baseVars.set(key, value)
    for (const block of collectMediaBlocks(css)) {
      const target = block.mode === 'light' ? light : dark
      for (const [key, value] of block.vars) target.set(key, value)
    }
  }

  const base = resolveVars(baseVars)
  const lightVars = resolveVars(new Map([...baseVars, ...light]))
  const darkVars = resolveVars(new Map([...baseVars, ...dark]))

  const backgroundLight = normalizeColor(pick(lightVars, COLOR_KEYS.background))
  const backgroundDark = normalizeColor(pick(darkVars, COLOR_KEYS.background))
  const baseBackground = normalizeColor(pick(base, COLOR_KEYS.background))
  const accent = normalizeColor(pick(darkVars, COLOR_KEYS.accent) || pick(lightVars, COLOR_KEYS.accent) || pick(base, COLOR_KEYS.accent))
  const font = classifyFont(pick(base, FONT_KEYS) || pick(darkVars, FONT_KEYS) || pick(lightVars, FONT_KEYS))

  const tokens = {}
  if (accent) tokens.accent = accent
  if (backgroundLight) tokens.baseColorLight = backgroundLight
  if (backgroundDark) tokens.baseColorDark = backgroundDark
  if (baseBackground) tokens.colorScheme = luminance(baseBackground) < 0.45 ? 'dark' : 'light'
  else if (backgroundDark && luminance(backgroundDark) < 0.45) tokens.colorScheme = 'dark'
  if (font) tokens.font = font

  const mapped = new Set()
  for (const key of ['accent', 'background', 'foreground', 'font-sans', 'font-family', 'font-body', 'app-font-stack']) mapped.add(key)
  const unmapped = [...baseVars.keys()].filter((key) => !mapped.has(key) && ![...Object.values(COLOR_KEYS).flat()].includes(key))

  return { tokens, files: cssFiles.length, unmapped }
}

function readSourceMeta(sourceDir) {
  const pkgFile = path.join(sourceDir, 'package.json')
  let pkg = {}
  try { pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) } catch {}
  return {
    name: String(pkg.name || path.basename(sourceDir)),
    version: String(pkg.version || ''),
    license: String(pkg.license || ''),
  }
}

export function writeAppearanceProfile(dataDir, profile) {
  const profilesDir = path.join(dataDir, 'appearance', 'profiles')
  fs.mkdirSync(profilesDir, { recursive: true })
  const file = path.join(profilesDir, `${slug(profile.id)}.json`)
  fs.writeFileSync(file, JSON.stringify(profile, null, 2) + '\n')
  return file
}

export function applyAppearanceTokens(siteFile, tokens) {
  const source = fs.existsSync(siteFile) ? fs.readFileSync(siteFile, 'utf8') : ''
  const doc = YAML.parseDocument(source) || new YAML.Document({})
  if (!doc.contents || !YAML.isMap(doc.contents)) doc.contents = doc.createNode({})
  const allowed = ['accent', 'colorScheme', 'baseColorLight', 'baseColorDark', 'font']
  for (const key of allowed) {
    if (tokens[key] !== undefined && tokens[key] !== '') doc.setIn(['appearance', key], tokens[key])
  }
  const next = String(doc)
  fs.mkdirSync(path.dirname(siteFile), { recursive: true })
  if (next !== source) fs.writeFileSync(siteFile, next)
  return next !== source
}

export function importAppearance(options = {}) {
  const sourceDir = path.resolve(options.sourceDir || '')
  if (!sourceDir || !fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`Appearance source directory not found: ${options.sourceDir || '(missing)'}`)
  }
  const dataDir = path.resolve(options.dataDir || 'data')
  const { tokens, files, unmapped } = extractAppearanceFromCss(sourceDir)
  if (Object.keys(tokens).length === 0) {
    throw new Error('No supported design tokens were found in this theme.')
  }
  const meta = readSourceMeta(sourceDir)
  const id = slug(options.name || meta.name)
  const profile = {
    schemaVersion: APPEARANCE_PROFILE_SCHEMA,
    id,
    name: options.name || meta.name,
    source: { type: 'astro-theme', name: meta.name, version: meta.version, license: meta.license },
    generatedBy: { app: 'chronicle', extractor: `appearance-import@${APPEARANCE_IMPORTER_VERSION}` },
    tokens,
  }
  let profileFile = ''
  let applied = false
  if (!options.dryRun) {
    profileFile = writeAppearanceProfile(dataDir, profile)
    if (options.apply !== false) applied = applyAppearanceTokens(path.join(dataDir, 'site.yml'), tokens)
  }
  return { profile, profileFile, applied, files, unmapped }
}
