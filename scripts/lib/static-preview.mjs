/** Start the dependency-free static preview server for tests and benchmarks. */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getFreePort, sleep } from './chrome-cdp.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..')

export async function startStaticPreview(distDir, options = {}) {
  const port = options.port || await getFreePort()
  const host = options.host || '127.0.0.1'
  if (!fs.existsSync(distDir)) throw new Error(`Built directory not found: ${distDir}`)
  const child = spawn(process.execPath, [
    path.join(repoRoot, 'scripts', 'serve-dist.mjs'),
    '--dir', distDir,
    '--port', String(port),
    '--host', host,
  ], { stdio: 'ignore', windowsHide: true })
  const url = `http://${host}:${port}`
  const deadline = Date.now() + 15000
  let ready = false
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Preview server exited early with ${child.exitCode}`)
    try {
      const response = await fetch(`${url}/`, { method: 'HEAD' })
      if (response.status > 0) {
        ready = true
        break
      }
    } catch {}
    await sleep(100)
  }
  if (!ready) {
    try { child.kill() } catch {}
    throw new Error(`Preview server did not start on ${url}`)
  }
  let closed = false
  return {
    url,
    port,
    child,
    async close() {
      if (closed) return
      closed = true
      try { child.kill() } catch {}
      await sleep(250)
      if (child.exitCode === null && process.platform === 'win32') {
        try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 }) } catch {}
      }
    },
  }
}
