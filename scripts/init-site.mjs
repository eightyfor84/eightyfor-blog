#!/usr/bin/env node
/**
 * `npm run init` — strip the upstream presentation files from a site that was
 * created with GitHub's "Use this template".
 *
 * "Use this template" copies the whole tree, so a new site also gets the
 * framework's marketing screenshots and the demo content checkout. None of that
 * is needed to run the site, and skipping this command changes nothing about
 * the build — it only removes a few megabytes of files that are not yours.
 *
 * What it removes (only when present):
 *   .github/assets/   upstream README/theme-catalogue screenshots (~2.5 MB)
 *   demo/             the demo content checkout (gitignored anyway)
 *   NEXT-SESSION.md   upstream working notes
 *
 * What it replaces:
 *   README.md         the framework README → the starter site README
 *
 * Safe by default: prints what it would do, changes nothing unless `--apply`
 * is passed (or the run is interactive and you confirm).
 */
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = new Set(process.argv.slice(2))
const dryRun = argv.has('--dry-run') || argv.has('--dry')
const apply = argv.has('--apply') || argv.has('--yes') || argv.has('-y')

const REMOVABLE = [
  ['.github/assets', 'upstream screenshots (README + theme catalogue)'],
  ['demo', 'demo content checkout'],
  ['NEXT-SESSION.md', 'upstream working notes'],
]

function exists(rel) {
  return fs.existsSync(path.join(root, rel))
}

function dirSize(rel) {
  const abs = path.join(root, rel)
  if (!fs.existsSync(abs)) return 0
  const stat = fs.statSync(abs)
  if (!stat.isDirectory()) return stat.size
  let total = 0
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const child = path.join(rel, entry.name)
    total += entry.isDirectory() ? dirSize(child) : fs.statSync(path.join(root, child)).size
  }
  return total
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`

function siteName() {
  try {
    const yml = fs.readFileSync(path.join(root, 'data', 'site.yml'), 'utf-8')
    const match = yml.match(/^\s*siteName:\s*(.+)$/m)
    if (match) return match[1].trim().replace(/^["']|["']$/g, '')
  } catch {}
  return path.basename(root)
}

async function confirm(question) {
  if (!process.stdin.isTTY) return false
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = await rl.question(question)
    return /^y(es)?$/i.test(answer.trim())
  } finally {
    rl.close()
  }
}

async function main() {
  const targets = REMOVABLE.filter(([rel]) => exists(rel))
  const readmePath = path.join(root, 'README.md')
  const starterReadme = path.join(root, 'packages', 'create-chronicle-blog', 'starter', 'README.md')
  const hasFrameworkReadme =
    fs.existsSync(readmePath) &&
    fs.readFileSync(readmePath, 'utf-8').includes('Chronicle')
  const replaceReadme = hasFrameworkReadme && fs.existsSync(starterReadme)

  if (targets.length === 0 && !replaceReadme) {
    console.log('[init] Nothing to clean: this checkout already looks like a site.')
    return
  }

  console.log('[init] Template leftovers found:')
  for (const [rel, why] of targets) {
    console.log(`  - ${rel.padEnd(22)} ${why} (${mb(dirSize(rel))})`)
  }
  if (replaceReadme) console.log('  - README.md            framework README → starter README')

  const run = apply || dryRun ? apply : await confirm('\n[init] Remove these and rewrite README? [y/N] ')
  if (!run) {
    console.log('[init] Nothing changed.')
    return
  }

  for (const [rel] of targets) {
    fs.rmSync(path.join(root, rel), { recursive: true, force: true })
    console.log(`[init] removed ${rel}`)
  }

  if (replaceReadme) {
    let text = fs.readFileSync(starterReadme, 'utf-8')
    text = text.replace(/^#\s*.+$/m, `# ${siteName()}`)
    fs.writeFileSync(readmePath, text, 'utf-8')
    console.log('[init] rewrote README.md from the starter')
  }

  console.log('\n[init] Done. `npm run build:astro` works the same before and after this step.')
}

main().catch((error) => {
  console.error('[init] failed:', error?.message || error)
  process.exit(1)
})
