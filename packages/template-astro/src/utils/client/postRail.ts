/**
 * Right sidebar rail controller.
 *
 * Wide, pinned rails show every item in flow. Otherwise controls and TOC each
 * have three states derived from two variables (open, view):
 *   collapsed (open=false)  controls icon above the TOC line stack
 *   toggle    (other open)  full-width switch card
 *   expanded  (view match)  normal panel
 * All toggle buttons keep the mtl-container material in every state.
 * The two panels swap with a CSS squeeze animation.
 */
function setupRail(): void {
  const rail = document.querySelector<HTMLElement>('[data-rail-side="right"]')
  if (!rail || rail.dataset.bound === '1') return
  rail.dataset.bound = '1'

  const items = Array.from(rail.querySelectorAll<HTMLElement>('[data-rail-item]'))
  if (!items.length) return

  const tocItem = items.find((el) => el.dataset.railSlot === 'post-toc') ?? null
  const otherItems = items.filter((el) => el !== tocItem)
  const controls = rail.querySelector<HTMLButtonElement>('[data-rail-controls]')
  const tocToggle = rail.querySelector<HTMLButtonElement>('[data-rail-toc-toggle]')
  const tocGroup = rail.querySelector<HTMLElement>('[data-rail-toc-group]')
  const controlsGroup = rail.querySelector<HTMLElement>('[data-rail-controls-group]')
  tocGroup?.setAttribute('tabindex', '-1')
  controlsGroup?.setAttribute('tabindex', '-1')
  const alwaysFloat = rail.dataset.railAlwaysFloat === '1'
  const bp = rail.dataset.railBreakpoint || '959'
  const mq = window.matchMedia(`(max-width: ${bp}px)`)

  type View = 'toc' | 'controls'
  let view: View = tocItem ? 'toc' : 'controls'
  let open = false
  let closeTimer: number | undefined

  const isMini = () => mq.matches || alwaysFloat

  const focusGroup = (next: View) => {
    const target = next === 'toc' ? tocGroup : controlsGroup
    target?.focus({ preventScroll: true })
  }

  const syncToggleAccess = () => {
    const mini = isMini()
    const controlsHidden = !mini || (open && view === 'controls')
    const tocToggleHidden = !mini || !(open && view === 'controls')
    if (controls) {
      controls.tabIndex = controlsHidden ? -1 : 0
      controls.toggleAttribute('aria-hidden', controlsHidden)
    }
    if (tocToggle) {
      tocToggle.tabIndex = tocToggleHidden ? -1 : 0
      tocToggle.toggleAttribute('aria-hidden', tocToggleHidden)
    }
  }

  const apply = () => {
    if (!isMini()) {
      open = false
      rail.dataset.mode = 'expanded'
      delete rail.dataset.miniOpen
      delete rail.dataset.miniView
      tocGroup?.classList.remove('mtl-container')
      controlsGroup?.classList.remove('mtl-container')
      items.forEach((el) => { el.hidden = false })
      syncToggleAccess()
      return
    }

    rail.dataset.mode = 'mini'
    rail.dataset.miniView = view
    if (open) rail.dataset.miniOpen = '1'
    else delete rail.dataset.miniOpen
    // Toggles carry mtl-container permanently from the markup; only the opened
    // panel wrapper adds it when that panel is visible.
    tocGroup?.classList.toggle('mtl-container', open && view === 'toc')
    controlsGroup?.classList.toggle('mtl-container', open && view === 'controls')
    items.forEach((el) => { el.hidden = false })
    syncToggleAccess()
  }

  const openView = (next: View) => {
    if (next === 'toc' && !tocItem) return
    if (next === 'controls' && otherItems.length === 0) return
    if (closeTimer) {
      window.clearTimeout(closeTimer)
      closeTimer = undefined
    }
    view = next
    open = true
    apply()
  }

  const closeSoon = () => {
    if (closeTimer) window.clearTimeout(closeTimer)
    closeTimer = window.setTimeout(() => {
      closeTimer = undefined
      if (rail.dataset.mode !== 'mini') return
      open = false
      apply()
    }, 80)
  }

  const closeNow = () => {
    if (closeTimer) {
      window.clearTimeout(closeTimer)
      closeTimer = undefined
    }
    if (rail.dataset.mode !== 'mini') return
    open = false
    apply()
  }

  // The TOC toggle is the collapsed TOC: hovering/focusing it expands the TOC
  // panel. Once the TOC panel is open, its links navigate normally.
  tocToggle?.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    if (isMini() && !open) openView('toc')
  })
  tocToggle?.addEventListener('click', () => {
    if (!isMini()) return
    openView('toc')
    focusGroup('toc')
  })
  tocItem?.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    if (isMini() && !open) openView('toc')
  })
  tocItem?.addEventListener('click', (event) => {
    if (!isMini()) return
    if (!open || view === 'controls') {
      event.preventDefault()
      event.stopPropagation()
      openView('toc')
      focusGroup('toc')
    }
  }, true)
  controls?.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    if (isMini() && !open) openView('controls')
  })
  controls?.addEventListener('click', () => {
    if (!isMini()) return
    openView('controls')
    focusGroup('controls')
  })
  rail.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    if (closeTimer) {
      window.clearTimeout(closeTimer)
      closeTimer = undefined
    }
  })
  rail.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return
    if (rail.dataset.mode !== 'mini') return
    // A click pins the open panel: keep it open while focus is inside, until
    // the user clicks outside or tabs away.
    if (rail.matches(':focus-within')) return
    closeSoon()
  })
  rail.addEventListener('focusin', (event) => {
    if (!isMini()) return
    const target = event.target as Element | null
    if (target && (tocToggle?.contains(target) || tocItem?.contains(target)) && !open) openView('toc')
    else if (target && controls?.contains(target) && !open) openView('controls')
  })
  rail.addEventListener('focusout', (event) => {
    if (!isMini()) return
    const next = event.relatedTarget as Node | null
    if (!next || !rail.contains(next)) closeSoon()
  })
  document.addEventListener('pointerdown', (event) => {
    if (rail.dataset.mode !== 'mini' || rail.dataset.miniOpen !== '1') return
    if (!rail.contains(event.target as Node)) closeNow()
  }, true)

  const onChange = () => {
    open = false
    view = tocItem ? 'toc' : 'controls'
    apply()
  }
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange)
  else mq.addListener(onChange)

  apply()
}

document.addEventListener('astro:page-load', setupRail)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupRail, { once: true })
else setupRail()
