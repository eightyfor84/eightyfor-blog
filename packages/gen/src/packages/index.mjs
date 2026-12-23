/**
 * Chronicle package acquisition.
 *
 * Packages are ordinary npm packages. A package opts in with a `chronicle`
 * field in package.json:
 *
 *   "chronicle": {
 *     "type": "plugin" | "language",
 *     "key": "example",            // plugin: directory under src/plugins
 *     "code": "ja",                // language: locale code
 *     "segment": "ja",
 *     "label": "日本語",
 *     "dictionary": "ja.json",     // language: relative to the package root
 *     "name": "Example",
 *     "description": "...",
 *     "featureFlag": "enabled",
 *     "schemaId": "chronicle:example",
 *     "filePath": "data/plugins/example/config.yml",
 *     "schema": "schema.json"
 *   }
 *
 * The package manager downloads the tarball with `npm pack`, validates the
 * package, then installs into the template source tree so the existing plugin
 * scanner and locale loader pick it up. This mirrors DSH's package-by-name
 * acquisition without introducing a profile or a separate package store.
 */
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import * as tar from 'tar'

const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/
const VERSION_PART_RE = /^[A-Za-z0-9*^~<>=|.+-]+$/
const PLUGIN_KEY_RE = /^[a-z0-9][a-z0-9-]*$/
const LANGUAGE_CODE_RE = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9-]*$/
const TARBALL_RE = /\.(?:tgz|tar\.gz)$/i
const PACKAGE_FIELD = 'chronicle'

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

/** Parse a registry name or, when enabled, a local tarball. */
export function parsePackageSpec(raw, { allowLocal = true } = {}) {
  const spec = String(raw ?? '').trim()
  if (!spec) fail('invalid-spec', 'A package name is required.')
  if (/^(?:git|https?|link):/i.test(spec)) {
    fail('invalid-spec', 'Use an npm package name, optionally followed by @version.')
  }
  if (TARBALL_RE.test(spec) || /^file:/i.test(spec)) {
    if (!allowLocal) fail('invalid-spec', 'Local package paths are not accepted here.')
    const rawPath = spec.replace(/^file:/i, '')
    if (!rawPath) fail('invalid-spec', 'A local package path is required.')
    const path = isAbsolute(rawPath) ? rawPath : resolve(process.cwd(), rawPath)
    if (!existsSync(path) || !statSync(path).isFile()) {
      fail('not-found', `Package tarball not found: ${path}`)
    }
    return { type: 'tarball', spec, path }
  }
  if (/^(?:git|https?|link):/i.test(spec) || spec.startsWith('.') || spec.startsWith('/') || spec.includes('\\')) {
    fail('invalid-spec', 'Use an npm package name, optionally followed by @version.')
  }
  const at = spec.indexOf('@', 1)
  const name = at === -1 ? spec : spec.slice(0, at)
  const version = at === -1 ? undefined : spec.slice(at + 1)
  if (!PACKAGE_NAME_RE.test(name)) {
    fail('invalid-spec', `Not a valid npm package name: ${name || spec}`)
  }
  if (version !== undefined && (!version || !VERSION_PART_RE.test(version))) {
    fail('invalid-spec', 'The version/tag after @ must not be empty or contain whitespace.')
  }
  return version === undefined
    ? { type: 'registry', spec, name }
    : { type: 'registry', spec, name, version }
}

/** Validate an optional npm registry URL supplied by the UI, CLI or package config. */
export function normalizeRegistry(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return undefined
  let url
  try {
    url = new URL(value)
  } catch {
    fail('invalid-registry', `Invalid registry URL: ${value}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    fail('invalid-registry', 'A registry URL must use http or https.')
  }
  if (url.username || url.password) {
    fail('invalid-registry', 'Do not put credentials in the registry URL; configure them in npm.')
  }
  if (url.hash) {
    fail('invalid-registry', 'A registry URL must not contain a fragment.')
  }
  return value
}

function npmCommand(args) {
  const npmExecPath = process.env.npm_execpath
  if (npmExecPath) {
    return {
      command: process.execPath,
      args: [npmExecPath, ...args],
      shell: false,
    }
  }
  // A direct `node` invocation does not set npm_execpath. Node usually ships
  // npm beside its executable; use its JS entry point to avoid spawning a
  // `.cmd` through a shell (and avoid shell-quoting version ranges).
  for (const candidate of [
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ]) {
    if (existsSync(candidate)) {
      return {
        command: process.execPath,
        args: [candidate, ...args],
        shell: false,
      }
    }
  }
  return {
    command: process.platform === 'win32' ? 'npm.cmd' : 'npm',
    args,
    shell: process.platform === 'win32',
  }
}

function parsePackOutput(stdout) {
  const text = String(stdout || '').trim()
  if (!text) fail('download-failed', 'npm pack returned no output.')
  const start = text.search(/[[{]/)
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'))
  if (start < 0 || end < start) fail('download-failed', 'Could not read npm pack output.')
  let parsed
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    fail('download-failed', 'Could not parse npm pack output.')
  }
  const item = Array.isArray(parsed) ? parsed[0] : parsed
  if (item && typeof item === 'object' && item.filename) return item
  if (typeof parsed === 'string') return { filename: parsed }
  fail('download-failed', 'npm pack did not report a tarball.')
}

function downloadWithNpm(spec, destination, registry) {
  const args = [
    'pack',
    spec,
    '--json',
    '--ignore-scripts',
    '--pack-destination',
    destination,
    ...(registry ? ['--registry', registry] : []),
  ]
  const npm = npmCommand(args)
  // With `shell: true` on Windows Node joins arguments without quoting. Quote
  // arguments that carry shell characters (semver ranges, Windows paths).
  const commandArgs = npm.shell
    ? npm.args.map((arg) => (/[^A-Za-z0-9_./:@=+-]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg))
    : npm.args
  const result = spawnSync(npm.command, commandArgs, {
    cwd: process.cwd(),
    encoding: 'utf8',
    shell: npm.shell,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 180_000,
  })
  if (result.error) {
    fail('download-failed', `Could not run npm to download ${spec}: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-4).join(' ')
    fail('download-failed', detail ? `npm pack failed for ${spec}: ${detail}` : `npm pack failed for ${spec}.`)
  }
  const item = parsePackOutput(result.stdout)
  const tarball = isAbsolute(item.filename) ? item.filename : join(destination, item.filename)
  if (!existsSync(tarball)) fail('download-failed', `npm pack completed without a tarball for ${spec}.`)
  return tarball
}

async function extractTarball(tarball, destination) {
  mkdirSync(destination, { recursive: true })
  try {
    await tar.x({
      file: tarball,
      cwd: destination,
      strict: true,
      preservePaths: false,
    })
  } catch (error) {
    fail('invalid-package', `Could not extract ${tarball}: ${error.message}`)
  }
  const packageRoot = join(destination, 'package')
  if (!existsSync(packageRoot) || !statSync(packageRoot).isDirectory()) {
    fail('not-a-package', 'The downloaded tarball has no package/ directory.')
  }
  assertNoSymlinks(packageRoot)
  return packageRoot
}

function assertNoSymlinks(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (lstatSync(full).isSymbolicLink()) {
      fail('invalid-package', `Package contains a symbolic link: ${entry.name}`)
    }
    if (entry.isDirectory()) assertNoSymlinks(full)
  }
}

function readJsonFile(file, code = 'invalid-package') {
  try {
    return JSON.parse(readFileSync(file, 'utf-8').replace(/^\uFEFF/, ''))
  } catch (error) {
    fail(code, `Could not read valid JSON from ${file}: ${error.message}`)
  }
}

function resolveInside(root, relativePath, label) {
  const path = String(relativePath ?? '').trim()
  if (!path || isAbsolute(path)) fail('invalid-package', `${label} must be a relative path.`)
  const resolved = resolve(root, path)
  const rel = relative(root, resolved)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    fail('invalid-package', `${label} escapes the package root.`)
  }
  return resolved
}

function safePackagePath(relativePath, label) {
  const path = String(relativePath ?? '').trim()
  if (!path || isAbsolute(path) || path.includes('\\')) {
    fail('invalid-package', `${label} must be a relative path using forward slashes.`)
  }
  const normalized = path.replace(/^\.\//, '')
  if (normalized.split('/').some((part) => part === '..' || part === '')) {
    fail('invalid-package', `${label} must stay inside the package.`)
  }
  return normalized
}

function readPackageRoot(packageRoot) {
  const packageJsonPath = join(packageRoot, 'package.json')
  if (!existsSync(packageJsonPath)) fail('not-a-package', 'The package has no package.json.')
  const pkg = readJsonFile(packageJsonPath)
  if (!pkg || typeof pkg !== 'object') fail('not-a-package', 'The package.json is not an object.')
  if (!pkg.name) fail('not-a-package', 'The package has no name.')
  return { packageJsonPath, pkg }
}

function detectFeatureFlag(packageRoot, rawMeta, manifestFile) {
  if (typeof rawMeta.featureFlag === 'string' && rawMeta.featureFlag.trim()) return rawMeta.featureFlag.trim()
  try {
    const manifestPath = resolveInside(packageRoot, manifestFile, 'manifest')
    if (existsSync(manifestPath)) {
      const source = readFileSync(manifestPath, 'utf-8')
      return source.match(/featureFlag:\s*['"]([^'"]+)['"]/)?.[1] ?? null
    }
  } catch {}
  return null
}

function readSchemaMetadata(packageRoot, rawMeta, key) {
  const declared = typeof rawMeta.schema === 'string' ? rawMeta.schema : (existsSync(join(packageRoot, 'schema.json')) ? 'schema.json' : null)
  let schema = null
  let schemaFile = null
  let schemaId = typeof rawMeta.schemaId === 'string' ? rawMeta.schemaId : ''
  if (declared) {
    schemaFile = safePackagePath(declared, 'schema')
    const schemaPath = resolveInside(packageRoot, schemaFile, 'schema')
    if (!existsSync(schemaPath)) fail('invalid-package', `Declared schema file is missing: ${schemaFile}`)
    schema = readJsonFile(schemaPath)
    if (!schema || typeof schema !== 'object') fail('invalid-package', 'Plugin schema must be a JSON object.')
    if (!schemaId && typeof schema.$id === 'string') schemaId = schema.$id
  }
  return { schemaFile, schemaId: schemaId || `chronicle:${key}` }
}

function normalizePlugin(packageRoot, pkg, rawMeta) {
  const key = String(rawMeta.key ?? '').trim()
  if (!PLUGIN_KEY_RE.test(key)) fail('invalid-package', 'Plugin metadata needs a lowercase key (a-z, 0-9, -).')
  const name = String(rawMeta.name || pkg.name).trim()
  if (!name) fail('invalid-package', 'Plugin metadata needs a name.')
  const manifestFile = safePackagePath(rawMeta.manifest || 'manifest.ts', 'manifest')
  const manifestPath = resolveInside(packageRoot, manifestFile, 'manifest')
  if (!existsSync(manifestPath)) fail('invalid-package', `Plugin manifest is missing: ${manifestFile}`)
  const { schemaFile, schemaId } = readSchemaMetadata(packageRoot, rawMeta, key)
  const filePath = String(rawMeta.filePath || `data/plugins/${key}/config.yml`).trim()
  if (!filePath.startsWith('data/') || filePath.includes('\\') || filePath.split('/').includes('..') || filePath.split('/').some((part) => part === '')) {
    fail('invalid-package', 'Plugin filePath must be a safe path under data/.')
  }
  const format = rawMeta.format === 'json' ? 'json' : 'yaml'
  return {
    type: 'plugin',
    key,
    name,
    description: String(rawMeta.description || pkg.description || '').trim(),
    featureFlag: detectFeatureFlag(packageRoot, rawMeta, manifestFile),
    schemaId,
    filePath,
    format,
    storage: typeof rawMeta.storage === 'string' ? rawMeta.storage : 'file',
    builtin: false,
    manifestFile,
    schemaFile,
    entries: Array.isArray(rawMeta.entries) ? rawMeta.entries : [],
    ...(rawMeta.coverDeck === true ? { coverDeck: true } : {}),
    ...(typeof rawMeta.coverDeckSettingsKey === 'string' ? { coverDeckSettingsKey: rawMeta.coverDeckSettingsKey } : {}),
    ...(typeof rawMeta.coverDeckSettingsEditor === 'string' ? { coverDeckSettingsEditor: rawMeta.coverDeckSettingsEditor } : {}),
    ...(Array.isArray(rawMeta.homeCardTypes) ? { homeCardTypes: rawMeta.homeCardTypes } : {}),
    ...(rawMeta.contentEditor ? { contentEditor: true } : {}),
    ...(typeof rawMeta.contentFile === 'string' ? { contentFile: rawMeta.contentFile } : {}),
    ...(Array.isArray(rawMeta.contentKeys) ? { contentKeys: rawMeta.contentKeys } : {}),
    packageName: pkg.name,
    version: pkg.version || '',
  }
}

function normalizeLanguage(packageRoot, pkg, rawMeta) {
  const code = String(rawMeta.code ?? '').trim()
  const segment = String(rawMeta.segment ?? '').trim()
  const label = String(rawMeta.label ?? '').trim()
  if (!LANGUAGE_CODE_RE.test(code)) fail('invalid-package', 'Language metadata needs a BCP 47 code (for example ja or pt-BR).')
  if (!SEGMENT_RE.test(segment)) fail('invalid-package', 'Language metadata needs a URL-safe segment (for example ja or pt-BR).')
  if (!label) fail('invalid-package', 'Language metadata needs a label.')
  const dictionaryFile = safePackagePath(rawMeta.dictionary || `${code}.json`, 'dictionary')
  const dictionaryPath = resolveInside(packageRoot, dictionaryFile, 'dictionary')
  if (!existsSync(dictionaryPath)) fail('invalid-package', `Language dictionary is missing: ${dictionaryFile}`)
  const dictionary = readJsonFile(dictionaryPath)
  if (!dictionary || typeof dictionary !== 'object' || Array.isArray(dictionary)) {
    fail('invalid-package', 'Language dictionary must be a JSON object.')
  }
  return {
    type: 'language',
    code,
    segment,
    label,
    builtin: false,
    packageName: pkg.name,
    version: pkg.version || '',
    dictionaryFile,
  }
}

function normalizeMetadata(packageRoot, pkg) {
  const rawMeta = pkg[PACKAGE_FIELD]
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    fail('not-a-chronicle-package', `Package ${pkg.name} has no "${PACKAGE_FIELD}" field.`)
  }
  const kind = String(rawMeta.type || rawMeta.kind || '').toLowerCase()
  if (kind === 'plugin') return normalizePlugin(packageRoot, pkg, rawMeta)
  if (kind === 'language' || kind === 'language-pack') return normalizeLanguage(packageRoot, pkg, rawMeta)
  fail('not-a-chronicle-package', `Package ${pkg.name} must declare chronicle.type as "plugin" or "language".`)
}

function writeJsonAtomic(file, data) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
  renameSync(temp, file)
}

function readRegistry(codeDir, file) {
  const path = join(codeDir, 'src', 'locales', 'registry', file)
  if (!existsSync(path)) return []
  const value = readJsonFile(path, 'invalid-registry')
  if (!Array.isArray(value)) fail('invalid-registry', `Language registry is not an array: ${path}`)
  return value
}

function ensureWithin(root, target, label) {
  const rel = relative(root, target)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) fail('invalid-package', `${label} escapes the template directory.`)
  return target
}

function packageInstallResult(type, meta, extra = {}) {
  return {
    ok: true,
    type,
    ...meta,
    ...extra,
  }
}

/**
 * Download a package by npm name (or local tarball) and install it.
 *
 * @param {{ spec: string, kind?: 'plugin' | 'language', codeDir: string, force?: boolean, allowLocal?: boolean, cwd?: string }} options
 */
export async function installPackage(options) {
  const { spec, kind, codeDir, force = false, allowLocal = true, registry: rawRegistry } = options
  if (!codeDir) fail('invalid-options', 'codeDir is required.')
  const registry = normalizeRegistry(rawRegistry)
  const parsed = parsePackageSpec(spec, { allowLocal })
  const temporary = mkdtempSync(join(tmpdir(), 'chronicle-package-'))
  try {
    const tarball = parsed.type === 'tarball' ? parsed.path : downloadWithNpm(parsed.spec, temporary, registry)
    const packageRoot = await extractTarball(tarball, join(temporary, 'extract'))
    const { pkg } = readPackageRoot(packageRoot)
    const meta = normalizeMetadata(packageRoot, pkg)
    if (kind && meta.type !== kind) {
      fail('wrong-kind', `Package ${pkg.name} is a ${meta.type}, not a ${kind}.`)
    }

    if (meta.type === 'plugin') {
      const pluginsDir = join(codeDir, 'src', 'plugins')
      const target = join(pluginsDir, meta.key)
      ensureWithin(codeDir, target, 'plugin target')
      if (existsSync(target)) {
        if (!force) fail('already-installed', `Plugin "${meta.key}" is already installed.`)
        const existingManifest = join(target, 'package.json')
        if (!existsSync(existingManifest)) {
          fail('builtin', `Plugin "${meta.key}" is a built-in plugin and cannot be replaced.`)
        }
      }
      mkdirSync(pluginsDir, { recursive: true })
      const stage = join(pluginsDir, `.install-${meta.key}-${process.pid}-${Date.now()}`)
      try {
        cpSync(packageRoot, stage, {
          recursive: true,
          filter: (source) => !/[\\/]node_modules([\\/]|$)/.test(source),
        })
        if (existsSync(target)) {
          const backup = join(pluginsDir, `.backup-${meta.key}-${process.pid}-${Date.now()}`)
          renameSync(target, backup)
          try {
            renameSync(stage, target)
            rmSync(backup, { recursive: true, force: true })
          } catch (error) {
            try { renameSync(backup, target) } catch {}
            throw error
          }
        } else {
          renameSync(stage, target)
        }
      } finally {
        rmSync(stage, { recursive: true, force: true })
      }
      return packageInstallResult('plugin', meta, {
        packageName: pkg.name,
        version: pkg.version || '',
        registry: registry || undefined,
      })
    }

    const localesDir = join(codeDir, 'src', 'locales')
    const registryDir = join(localesDir, 'registry')
    const builtin = readRegistry(codeDir, 'builtin.json')
    const installed = readRegistry(codeDir, 'installed.json')
    if (builtin.some((pack) => pack.code === meta.code)) {
      fail('builtin', `Language pack "${meta.code}" is built in and cannot be replaced.`)
    }
    const existing = installed.find((pack) => pack.code === meta.code)
    if (existing && !force) fail('already-installed', `Language pack "${meta.code}" is already installed.`)
    const dictionaryTarget = join(localesDir, `${meta.code}.json`)
    ensureWithin(codeDir, dictionaryTarget, 'language dictionary')
    if (existsSync(dictionaryTarget) && !existing) {
      fail('builtin', `A built-in dictionary already exists for "${meta.code}".`)
    }
    mkdirSync(registryDir, { recursive: true })
    const dictionaryPath = resolveInside(packageRoot, meta.dictionaryFile, 'dictionary')
    const oldDictionary = existsSync(dictionaryTarget) ? readFileSync(dictionaryTarget) : null
    const oldRegistry = existsSync(join(registryDir, 'installed.json'))
      ? readFileSync(join(registryDir, 'installed.json'))
      : null
    const next = installed.filter((pack) => pack.code !== meta.code)
    next.push({ code: meta.code, segment: meta.segment, label: meta.label, builtin: false, packageName: pkg.name, version: pkg.version || '' })
    try {
      writeFileSync(dictionaryTarget, readFileSync(dictionaryPath))
      writeJsonAtomic(join(registryDir, 'installed.json'), next)
    } catch (error) {
      if (oldDictionary) writeFileSync(dictionaryTarget, oldDictionary)
      else rmSync(dictionaryTarget, { force: true })
      if (oldRegistry) writeFileSync(join(registryDir, 'installed.json'), oldRegistry)
      else rmSync(join(registryDir, 'installed.json'), { force: true })
      throw error
    }
    return packageInstallResult('language', meta, {
      packageName: pkg.name,
      version: pkg.version || '',
      registry: registry || undefined,
    })
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

/** Merged built-in and installed language packs for the CMS. */
export function listLanguagePacks(codeDir) {
  const builtin = readRegistry(codeDir, 'builtin.json').map((pack) => ({ ...pack, builtin: true }))
  const installed = readRegistry(codeDir, 'installed.json').map((pack) => ({ ...pack, builtin: false }))
  const installedCodes = new Set(installed.map((pack) => pack.code))
  return [...builtin.filter((pack) => !installedCodes.has(pack.code)), ...installed]
}

/**
 * Installed external plugins from their source directories. Built-in plugins
 * are intentionally not listed here; the manager already knows them.
 */
export function listInstalledPlugins(codeDir) {
  const pluginsDir = join(codeDir, 'src', 'plugins')
  if (!existsSync(pluginsDir)) return []
  const plugins = []
  for (const entry of readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const pluginDir = join(pluginsDir, entry.name)
    const packageJsonPath = join(pluginDir, 'package.json')
    if (!existsSync(packageJsonPath)) continue
    try {
      const pkg = readJsonFile(packageJsonPath)
      if (!pkg?.[PACKAGE_FIELD] || String(pkg[PACKAGE_FIELD].type || pkg[PACKAGE_FIELD].kind || '').toLowerCase() !== 'plugin') continue
      const metadata = normalizePlugin(pluginDir, pkg, pkg[PACKAGE_FIELD])
      plugins.push({
        ...metadata,
        packageName: pkg.name,
        version: pkg.version || '',
      })
    } catch {
      // A broken or half-written package is not listed; the plugin page still
      // has the remove control for the directory itself.
    }
  }
  return plugins
}
