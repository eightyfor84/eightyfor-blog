import { importAppearance, resolveAppearanceSource } from '../appearance/import.mjs'

function help() {
  console.log(`Chronicle appearance design import

Usage:
  npx chronicle-gen appearance import <source> [options]

Source:
  /local/theme             Local Astro theme directory
  astro-paper@2            npm package or npm:<package>@<version>
  git+https://.../theme.git#ref
  github:user/repo#ref     Git URL/tag/branch; use --ref as an alternative

Options:
  --name <id>        Profile id and display name (default: source package name)
  --dataDir <path>   Chronicle data directory (default: data)
  --dry-run          Read and report only; do not write files
  --no-apply         Save the profile without changing data/site.yml
  --ref <ref>        Git branch/tag for git sources (or use #ref in the URL)
  --json             Print the result as JSON
`)
}

export function appearanceCommand(argv = []) {
  const args = [...argv]
  const sub = args.shift()
  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') { help(); return }
  if (sub !== 'import') {
    console.error(`Unknown appearance subcommand: ${sub}`)
    help()
    process.exitCode = 1
    return
  }
  let sourceDir = ''
  let name = ''
  let dataDir = 'data'
  let dryRun = false
  let apply = true
  let json = false
  let ref = ''
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--name') name = args[++i] || ''
    else if (arg === '--dataDir' || arg === '-d') dataDir = args[++i] || dataDir
    else if (arg === '--dry-run' || arg === '-n') dryRun = true
    else if (arg === '--no-apply') apply = false
    else if (arg === '--ref') ref = args[++i] || ''
    else if (arg === '--json') json = true
    else if (arg === '--help' || arg === '-h') { help(); return }
    else if (!sourceDir) sourceDir = arg
    else { console.error(`Unexpected argument: ${arg}`); process.exitCode = 1; return }
  }
  if (!sourceDir) { help(); process.exitCode = 1; return }
  let resolved = null
  try {
    resolved = resolveAppearanceSource(sourceDir, { ref })
    const result = importAppearance({ sourceDir: resolved.dir, dataDir, name, dryRun, apply })
    result.sourceKind = resolved.kind
    if (json) console.log(JSON.stringify(result, null, 2))
    else {
      console.log(`Appearance profile: ${result.profile.id}`)
      console.log(`  extracted from ${result.files} CSS file(s)`)
      console.log(`  profile: ${result.profileFile || '(dry run)'}`)
      console.log(`  site.yml: ${result.applied ? 'updated' : dryRun ? '(dry run)' : 'unchanged'}`)
      if (result.unmapped.length) console.log(`  ${result.unmapped.length} variable(s) were not mapped`)
    }
  } catch (error) {
    console.error(error?.message || String(error))
    process.exitCode = 1
  } finally {
    resolved?.cleanup?.()
  }
}
