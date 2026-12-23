import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { installPackage, listInstalledPlugins, listLanguagePacks } from '../packages/index.mjs'

function parseArgs(argv) {
  const args = [...argv]
  const command = (args.shift() || 'help').toLowerCase()
  let codeDir = ''
  let registry = ''
  let force = false
  let json = false
  const positional = []
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '--codeDir' || arg === '-c') {
      codeDir = args[i + 1] || ''
      i += 1
    } else if (arg === '--registry' || arg === '-r') {
      registry = args[i + 1] || ''
      i += 1
    } else if (arg === '--force') {
      force = true
    } else if (arg === '--json') {
      json = true
    } else if (arg === '--help' || arg === '-h') {
      return { command: 'help', codeDir, registry, force, json, positional }
    } else {
      positional.push(arg)
    }
  }
  return { command, codeDir, registry, force, json, positional }
}

function resolveCodeDir(option) {
  if (option) return resolve(process.cwd(), option)
  const repoDefault = resolve(process.cwd(), 'packages', 'template-astro')
  if (existsSync(join(repoDefault, 'package.json'))) return repoDefault
  const cwdDefault = resolve(process.cwd())
  if (existsSync(join(cwdDefault, 'src', 'locales'))) return cwdDefault
  return repoDefault
}

function printHelp(kind) {
  console.log(`Chronicle ${kind} packages

Usage:
  npx chronicle-gen ${kind} add <package> [--registry <url>] [--force] [--json] [--codeDir <path>]
  npx chronicle-gen ${kind} list [--json] [--codeDir <path>]

Examples:
  npx chronicle-gen ${kind} add chronicle-${kind === 'plugin' ? 'plugin' : 'language'}-example
  npx chronicle-gen ${kind} add chronicle-${kind === 'plugin' ? 'plugin' : 'language'}-example@1.0.0
  npx chronicle-gen ${kind} add chronicle-${kind === 'plugin' ? 'plugin' : 'language'}-example --registry https://registry.npmmirror.com/
  npx chronicle-gen ${kind} add ./local-package.tgz

The package must declare a "chronicle" field in package.json with
"type": "${kind === 'plugin' ? 'plugin' : 'language'}".`)
}

function printPluginTable(rows) {
  if (!rows.length) {
    console.log('No external plugins installed.')
    return
  }
  for (const row of rows) {
    console.log(`${row.key}\t${row.name}\t${row.version || '-'}\t${row.packageName || ''}`)
  }
}

function printLanguageTable(rows) {
  if (!rows.length) {
    console.log('No language packs available.')
    return
  }
  for (const row of rows) {
    console.log(`${row.code}\t${row.segment}\t${row.label}\t${row.builtin ? 'builtin' : (row.packageName || 'installed')}`)
  }
}

export async function packageCommand(kind, argv) {
  if (kind !== 'plugin' && kind !== 'language') {
    console.error('Unknown package kind:', kind)
    process.exitCode = 1
    return
  }
  const { command, codeDir: codeDirOption, registry, force, json, positional } = parseArgs(argv)
  const codeDir = resolveCodeDir(codeDirOption)

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp(kind)
    return
  }

  try {
    if (command === 'add' || command === 'install') {
      const spec = positional[0]
      if (!spec) {
        console.error('A package name is required.')
        process.exitCode = 1
        return
      }
      const result = await installPackage({
        spec,
        kind,
        codeDir,
        registry,
        force,
        allowLocal: true,
      })
      if (json) {
        console.log(JSON.stringify(result, null, 2))
      } else if (result.type === 'plugin') {
        console.log(`Installed plugin "${result.name}" (${result.key}) ${result.version ? `v${result.version}` : ''}`)
        console.log(`  source: ${codeDir}/src/plugins/${result.key}`)
      } else {
        console.log(`Installed language pack "${result.label}" (${result.code}) ${result.version ? `v${result.version}` : ''}`)
        console.log(`  dictionary: ${codeDir}/src/locales/${result.code}.json`)
        console.log('  Enable it in Appearance → Language.')
      }
      return
    }

    if (command === 'list' || command === 'ls') {
      if (kind === 'language') {
        const rows = listLanguagePacks(codeDir)
        if (json) console.log(JSON.stringify(rows, null, 2))
        else printLanguageTable(rows)
      } else {
        const rows = listInstalledPlugins(codeDir)
        if (json) console.log(JSON.stringify(rows, null, 2))
        else printPluginTable(rows)
      }
      return
    }

    printHelp(kind)
    if (command !== 'help') process.exitCode = 1
  } catch (error) {
    if (json) {
      console.log(JSON.stringify({ ok: false, error: error?.message || String(error), errorCode: error?.code || 'package-command-failed' }))
    } else {
      console.error(error?.message || String(error))
    }
    process.exitCode = 1
  }
}
