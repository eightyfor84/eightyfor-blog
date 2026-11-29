/**
 * Pane scroll synchronisation.
 *
 * Panes are matched by the document they show, never by column index:
 * source edit ↔ source preview, en edit ↔ en preview.
 * A missing counterpart is a silent no-op.
 */

export type PaneView = 'edit' | 'preview'

export interface ScrollPaneRef {
  id: string
  docId: string
  view: PaneView
}

export function findScrollCounterpart<T extends ScrollPaneRef>(
  panes: readonly T[],
  paneId: string,
): T | null {
  const pane = panes.find(item => item.id === paneId)
  if (!pane) return null
  const targetView: PaneView = pane.view === 'edit' ? 'preview' : 'edit'
  return panes.find(item => item.docId === pane.docId && item.view === targetView) || null
}

export interface ScrollMetrics {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

export function scrollRatio(metrics: ScrollMetrics): number {
  const max = metrics.scrollHeight - metrics.clientHeight
  if (max <= 0) return 0
  return Math.min(1, Math.max(0, metrics.scrollTop / max))
}

export function applyScrollRatio(target: HTMLElement | null, ratio: number): void {
  if (!target) return
  const max = target.scrollHeight - target.clientHeight
  if (max <= 0) return
  target.scrollTop = ratio * max
}

/** Synchronise one pane to its same-document counterpart. Missing target = no-op. */
export function syncPaneScroll(
  source: HTMLElement | null,
  target: HTMLElement | null,
): void {
  if (!source || !target) return
  applyScrollRatio(target, scrollRatio(source))
}
