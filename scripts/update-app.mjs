#!/usr/bin/env node
/**
 * Run scripts/update-app.sh with a real Bash, even on Windows.
 *
 * `npm run update` used to call `bash` directly. On Windows that can resolve to
 * WSL's bash (which sees a different Git worktree and reports false dirty
 * files). Prefer Git Bash when it is installed; on Unix, fall back to bash.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function findBash() {
  if (process.env.CHRONICLE_BASH) return process.env.CHRONICLE_BASH
  if (process.platform !== 'win32') return 'bash'

  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ].filter(Boolean)
  // Git may be installed on another drive (D:\Program Files\Git); derive its
  // root from the actual git executable rather than assuming C:.
  const gitExec = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout?.trim()
  if (gitExec) roots.push(path.resolve(gitExec, '..', '..', '..', '..'))
  for (const base of roots) {
    for (const candidate of [
      path.join(base, 'Git', 'bin', 'bash.exe'),
      path.join(base, 'Git', 'usr', 'bin', 'bash.exe'),
      path.join(base, 'Git', 'git-bash.exe'),
    ]) {
      if (existsSync(candidate)) return candidate
    }
  }
  return ''
}

const bash = findBash()
if (!bash) {
  console.error('[update] Could not find Git Bash.')
  console.error('Install Git for Windows, or set CHRONICLE_BASH to bash.exe and retry.')
  process.exit(1)
}

const result = spawnSync(bash, [path.join(root, 'scripts', 'update-app.sh'), ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
