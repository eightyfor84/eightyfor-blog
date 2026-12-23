/**
 * Chronicle Manager — Astro Build Trigger
 *
 * Triggers an Astro SSG build via the Electron IPC bridge.
 * The main process runs `npx astro build` in the template-astro directory.
 *
 * No HTTP, no auth — just IPC.
 */

import { getNotificationCenter } from './useNotificationCenter'
import type { BuildPhaseProgress } from '@chronicle/shared/src/buildProgress'

export interface BuildOptions {
  /** Human-readable trigger source, e.g. "Publish · Post Title" */
  source: string
  /** Optional post ID that triggered the build */
  postId?: string
  /** i18n translator function */
  t: (key: string) => string
  /** Optional key for sidebar-triggered builds */
  reason?: string
  /** Browser pipeline: build AND start the preview listener on the configured port. */
  preview?: boolean
}

export interface BuildTriggerResult {
  previewUrl?: string
}

function isElectron(): boolean {
  return !!(typeof window !== 'undefined' && (window as any).chronicleElectron?.isElectron)
}

function getBridge(): any {
  return (window as any).chronicleElectron
}

function localizedBuildPhase(label: string, t: (key: string) => string): string {
  if (label === 'content-model preflight') return t('settings.buildPhasePreflight')
  if (label === 'astro build') return t('settings.buildPhaseAstro')
  if (label === 'sync output') return t('settings.buildPhaseSync')
  return label
}

export async function triggerBuild(opts: BuildOptions): Promise<BuildTriggerResult | null> {
  const nc = getNotificationCenter()
  const { t } = opts

  const detailLabels = {
    id: t('notification.detailId'),
    trigger: t('notification.detailTrigger'),
    time: t('notification.detailTime'),
  }

  const bt = nc.startBuild(`${t('settings.building')} · ${opts.source}`)
  if (!bt) return null
  const { nid, clientBuildId } = bt
  const baseMsg = nc.buildDetail(detailLabels, clientBuildId, opts.source)
  nc.update(nid, { message: baseMsg })
  const applyProgress = (progress: any) => {
    const current = Number(progress?.current)
    const total = Number(progress?.total)
    if (!Number.isFinite(current) || !Number.isFinite(total) || current <= 0 || total <= 0) return
    nc.update(nid, {
      progress: {
        current,
        total,
        unit: '%',
        label: localizedBuildPhase(String(progress?.label || ''), t),
      },
    })
  }

  if (!isElectron()) {
    // Browser mode: use vite dev server endpoint
    const timer = setInterval(() => {
      void fetch('/api/preview/status', { cache: 'no-store' })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => { if (data?.building) applyProgress(data.buildProgress) })
        .catch(() => {})
    }, 250)
    try {
      const resp = await fetch(opts.preview ? '/api/build/preview' : '/api/build', { method: 'POST' })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || !data.success) throw new Error(data.error || 'Build failed')
      nc.update(nid, { state: 'completed', level: 'success', title: t('settings.buildCompleted'), message: baseMsg })
      return opts.preview && data.previewUrl ? { previewUrl: String(data.previewUrl) } : {}
    } catch (e: any) {
      nc.update(nid, { state: 'failed', level: 'error', title: t('settings.buildFailed'), message: e.message })
      throw e
    } finally {
      clearInterval(timer)
    }
  }

  try {
    const bridge = getBridge()
    const stopProgress = typeof bridge?.on === 'function'
      ? bridge.on('build:progress', (progress: BuildPhaseProgress) => applyProgress(progress))
      : undefined
    try {
      const result = await bridge.triggerBuild({
        codeDir: undefined, // main process uses default
        granularity: 'full',
        postId: opts.postId,
        reason: opts.reason || 'publish',
      })

      if (!result.success) {
        throw new Error(result.error || 'Build failed')
      }

      nc.update(nid, {
        state: 'completed',
        level: 'success',
        title: t('settings.buildCompleted'),
        message: baseMsg,
      })
      return {}
    } finally {
      if (typeof stopProgress === 'function') stopProgress()
    }
  } catch (e: any) {
    nc.update(nid, {
      state: 'failed',
      level: 'error',
      title: t('settings.buildFailed'),
      message: `${nc.buildDetail(detailLabels, clientBuildId, opts.source)}\n${t('notification.detailError')}: ${e?.message || ''}`,
      actions: [{ label: t('nav.buildNow'), handler: 'retry-build' }],
    })
    throw e
  }
}
