/**
 * Explicit build milestones printed by `chronicle-gen build`:
 *   [chronicle-gen] ▸ 1/3 content-model preflight
 *   [chronicle-gen] ▸ 2/3 astro build
 *   [chronicle-gen] ▸ 3/3 sync output
 *
 * The CLI owns these three coarse phases. The manager mirrors them in build
 * notifications instead of inventing a time-based or output-line guess.
 */
export interface BuildPhaseProgress {
  current: number
  total: number
  label: string
}

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\u001b\[[0-?]*[ -/]*[@-~]/g
const PHASE_RE = /\[chronicle-gen\]\s*▸\s*(\d+)\s*\/\s*(\d+)\s+(.+?)\s*$/

export function parseBuildPhaseProgress(line: string): BuildPhaseProgress | null {
  const plain = String(line ?? '').replace(ANSI_RE, '').trim()
  const match = PHASE_RE.exec(plain)
  if (!match) return null
  const current = Number(match[1])
  const total = Number(match[2])
  if (!Number.isFinite(current) || !Number.isFinite(total) || current < 0 || total <= 0 || current > total) return null
  return { current, total, label: match[3].trim() }
}
