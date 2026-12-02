import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STARTER_DIR = path.join(__dirname, 'starter')
const DEFAULT_REPO = 'https://github.com/vanvanhasnophi/chronicle'
const DEFAULT_REF = 'main'

/** Directories copied into a site (everything else from the checkout is dev-only). */
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.astro', '.chronicle', 'demo', 'coverage', '.github', 'docs',
])
const SKIP_FILES = new Set([
  'NEXT-SESSION.md', 'CHANGELOG.md', 'README.zh.md', 'package-lock.json',
])
const SKIP_SCRIPTS = new Set([
  'release', 'update', 'init',
  'demo:fetch', 'demo:commit', 'dev:demo', 'build:demo', 'preview:demo',
  'verify:isolation', 'verify:isolation:all',
])

export function usage() {
  return `Usage: npm create chronicle-blog <dir> [options]

Options:
  --from <path>   Copy from a local Chronicle checkout instead of GitHub
  --ref <ref>     Git ref for the GitHub tarball (default: ${DEFAULT_REF})
  --repo <url>    GitHub repository URL (default: ${DEFAULT_REPO})
  --no-install    Skip npm install
  --no-git        Skip git init
  --force         Scaffold into an existing (non-empty) directory
  --dry-run       Print what would happen without writing
  --help          Show this message`
}

export function parseArgs(argv) {
  const options = {
    target: '',
    from: '',
    ref: DEFAULT_REF,
    repo: DEFAULT_REPO,
    install: true,
    git: true,
    force: false,
    dryRun: false,
    help: false,
  }
  const valueFlags = new Map([
    ['--from', 'from'],
    ['--ref', 'ref'],
    ['--repo', 'repo'],
  ])
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (valueFlags.has(arg)) {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`)
      options[valueFlags.get(arg)] = value
      index += 1
      continue
    }
    if (arg === '--no-install') { options.install = false; continue }
    if (arg === '--no-git') { options.git = false; continue }
    if (arg === '--force') { options.force = true; continue }
    if (arg === '--dry-run') { options.dryRun = true; continue }
    if (arg === '--help' || arg === '-h') { options.help = true; continue }
    if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`)
    if (options.target) throw new Error(`Unexpected argument: ${arg}`)
    options.target = arg
  }
  if (!options.target) options.target = 'my-chronicle-blog'
  return options
}

/** Package name for a directory: lowercase, dashes only. */
export function packageNameFor(target) {
  const name = path.basename(path.resolve(target))
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return name || 'my-chronicle-blog'
}

function isDirectoryEmpty(dir) {
  try {
    return fs.readdirSync(dir).length === 0
  } catch {
    return false
  }
}

export function validateTarget(targetPath, { force }) {
  const resolved = path.resolve(targetPath)
  if (path.parse(resolved).root === resolved) throw new Error('Refusing to scaffold into a drive root')
  if (resolved === path.resolve(process.cwd())) throw new Error('Refusing to scaffold over the current directory')
  if (fs.existsSync(resolved)) {
    if (!fs.statSync(resolved).isDirectory()) throw new Error(`${resolved} exists and is not a directory`)
    if (!force && !isDirectoryEmpty(resolved)) {
      throw new Error(`${resolved} is not empty — pass --force to overwrite it`)
    }
  }
  return resolved
}

/** Validate a local checkout and return its absolute path. */
export function resolveLocalCheckout(from) {
  const source = path.resolve(from)
  const pkgFile = path.join(source, 'package.json')
  if (!fs.existsSync(pkgFile)) throw new Error(`--from ${source} is not a Chronicle checkout (no package.json)`)
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'))
  if (pkg.name !== 'chronicle') {
    throw new Error(`--from ${source} is not a Chronicle checkout (package name is "${pkg.name}")`)
  }
  if (!fs.existsSync(path.join(source, 'packages/template-astro/astro.config.mjs'))) {
    throw new Error(`--from ${source} is missing packages/template-astro`)
  }
  return source
}

/** Download and extract a Chronicle tarball; returns the extracted checkout path. */
export async function fetchCheckout({ repo, ref, log = console.log }) {
  const url = `${repo.replace(/\.git$/, '').replace(/\/+$/, '')}/archive/refs/heads/${ref}.tar.gz`
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-scaffold-'))
  const archive = path.join(temp, 'source.tar.gz')
  log(`Downloading ${url}`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Download failed (${response.status}) — use --from <checkout> instead`)
  fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()))
  const extractDir = path.join(temp, 'extract')
  fs.mkdirSync(extractDir, { recursive: true })
  const result = spawnSync('tar', ['-xzf', archive, '-C', extractDir], { stdio: 'inherit' })
  if (result.status !== 0) throw new Error('Failed to extract the tarball (is tar available?)')
  const entries = fs.readdirSync(extractDir).filter((name) => fs.statSync(path.join(extractDir, name)).isDirectory())
  if (!entries.length) throw new Error('Unexpected tarball layout')
  return path.join(extractDir, entries[0])
}

/** Recursively copy the checkout into the target, skipping dev-only entries. */
export function copyCheckout(source, target, { log = console.log } = {}) {
  const copy = (fromDir, toDir) => {
    fs.mkdirSync(toDir, { recursive: true })
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
      const name = entry.name
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(name) || /^dist[-_]/i.test(name) || name === 'dist') continue
        if (fromDir === source && name === 'data') continue
        // The scaffolder itself is not part of a scaffolded site.
        if (fromDir === path.join(source, 'packages') && name === 'create-chronicle-blog') continue
        copy(path.join(fromDir, name), path.join(toDir, name))
      } else {
        if (fromDir === source && SKIP_FILES.has(name)) continue
        if (name.startsWith('dist-')) continue
        fs.copyFileSync(path.join(fromDir, name), path.join(toDir, name))
      }
    }
  }
  copy(source, target)
  log(`Copied ${source} → ${target}`)
}

/** Install the starter content (replaces data/ entirely). */
export function installStarter(target, { log = console.log } = {}) {
  const starterData = path.join(STARTER_DIR, 'data')
  if (!fs.existsSync(starterData)) throw new Error('Starter content is missing from the scaffolder package')
  fs.rmSync(path.join(target, 'data'), { recursive: true, force: true })
  fs.cpSync(starterData, path.join(target, 'data'), { recursive: true })
  fs.copyFileSync(path.join(STARTER_DIR, 'README.md'), path.join(target, 'README.md'))
  log('Installed starter content in data/')
}

/** Rewrite package.json for a standalone site. */
export function rewritePackageJson(target, { log = console.log } = {}) {
  const file = path.join(target, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
  pkg.name = packageNameFor(target)
  pkg.version = '0.1.0'
  pkg.private = true
  pkg.description = 'A Chronicle blog — Astro + local-first CMS.'
  for (const key of ['repository', 'homepage', 'bugs', 'author', 'funding', 'packageManager']) {
    delete pkg[key]
  }
  for (const key of SKIP_SCRIPTS) delete pkg.scripts?.[key]
  // The scaffolder package is not copied; keep the unit tests that are.
  if (pkg.scripts?.test) pkg.scripts.test = 'node --test "packages/gen/test/*.test.mjs"'
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
  log(`Wrote package.json (${pkg.name})`)
}

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
}

/** git init + first commit; failures are warnings (missing user config, old git). */
export function initGit(target, { log = console.log } = {}) {
  const version = run('git', ['--version'], target)
  if (version.status !== 0) {
    log('git not found — skipping git init')
    return false
  }
  if (run('git', ['init'], target).status !== 0) return false
  if (run('git', ['add', '-A'], target).status !== 0) return false
  const commit = run('git', ['commit', '-m', 'Initial Chronicle site'], target)
  if (commit.status !== 0) {
    log('Files staged but the first commit failed — set git user.name/user.email, then commit.')
    return true
  }
  log('Initialised git with the first commit')
  return true
}

export async function main(argv) {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(usage())
    return
  }
  const target = validateTarget(options.target, options)
  const source = options.from ? resolveLocalCheckout(options.from) : await fetchCheckout(options)

  console.log(`\nScaffolding Chronicle into ${target}\n`)
  if (options.dryRun) {
    console.log(`Would copy ${source} (excluding dev-only files), install starter data and rewrite package.json.`)
    return
  }

  if (fs.existsSync(target)) {
    if (!isDirectoryEmpty(target)) fs.rmSync(target, { recursive: true, force: true })
    else fs.rmdirSync(target)
  }
  fs.mkdirSync(target, { recursive: true })

  copyCheckout(source, target)
  installStarter(target)
  rewritePackageJson(target)

  if (options.git) initGit(target)

  if (options.install) {
    console.log('\nInstalling dependencies (npm install)…\n')
    const result = run('npm', ['install', '--no-audit', '--no-fund'], target)
    if (result.status !== 0) {
      console.warn('\nDependency install failed — run `npm install` in the project before building.')
    }
  }

  console.log(`\nDone! Next steps:

  cd ${target}
  npm run dev            # Astro dev server (http://localhost:4321)
  npm run dev:cms        # CMS dev server (separate terminal)
  npm run build          # static build to dist/

Edit data/site.yml for the site title, and add posts under data/posts/.
`)
}
