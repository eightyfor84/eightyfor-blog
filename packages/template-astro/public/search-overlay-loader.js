/**
 * Lazy global search overlay loader.
 *
 * Idle time prefetches the pre-rendered fragment. Full DOM injection and script
 * boot happen only when the reader actually opens search. While the fragment
 * boots, the real search backdrop is shown immediately; it can be clicked to
 * cancel the opening.
 */
(() => {
  const root = document.documentElement
  const base = root.dataset.base || '/'
  const lang = root.lang || 'en'
  const src = `${base}search-overlay.${lang}.html`
  let fragmentPromise = null
  let installPromise = null
  let mask = null
  let surface = null
  let maskHideTimer = 0
  let openRequest = 0
  let idleScheduled = false

  const hasOverlay = () => !!document.querySelector('[data-global-search-overlay]')
  const getMask = () => document.querySelector('[data-search-loading-mask]')

  function showMask() {
    if (maskHideTimer) {
      window.clearTimeout(maskHideTimer)
      maskHideTimer = 0
    }
    const host = getMask() || (surface?.isConnected ? surface : null)
    if (host) {
      surface = host
      host.hidden = false
      host.classList.remove('is-open')
      // Let the browser commit the hidden→visible styles before enabling the
      // same opacity transition the real search overlay uses.
      void host.offsetWidth
      host.classList.add('is-open')
      mask = host
      return
    }
    if (mask) return
    mask = document.createElement('div')
    mask.className = 'global-search-overlay'
    mask.setAttribute('data-search-loading-mask', '')
    mask.setAttribute('aria-hidden', 'true')
    mask.innerHTML = '<div class="global-search-backdrop" data-global-search-backdrop data-search-loading-backdrop></div>'
    document.body.appendChild(mask)
    surface = mask
    void mask.offsetWidth
    mask.classList.add('is-open')
  }

  function hideMask({ immediate = false } = {}) {
    if (maskHideTimer) {
      window.clearTimeout(maskHideTimer)
      maskHideTimer = 0
    }
    const target = mask || getMask() || (surface?.isConnected ? surface : null)
    if (!target) return
    target.classList.remove('is-open')
    if (immediate) {
      target.hidden = true
      mask = null
      return
    }
    maskHideTimer = window.setTimeout(() => {
      target.hidden = true
      maskHideTimer = 0
      mask = null
    }, 220)
  }

  function cancelOpen() {
    openRequest += 1
    hideMask()
  }

  function runScripts(panel) {
    const scripts = [...panel.querySelectorAll('script')]
    return scripts.reduce((chain, original) => chain.then(() => {
      if ((original.getAttribute('type') || '').toLowerCase() === 'application/json') return
      const script = document.createElement('script')
      for (const attr of original.attributes) {
        if (attr.name === 'src' || attr.name === 'type') continue
        script.setAttribute(attr.name, attr.value)
      }
      if (original.getAttribute('type')) script.type = original.getAttribute('type')
      if (original.src) {
        script.src = original.src
        script.async = false
        document.body.appendChild(script)
        return new Promise((resolve) => {
          script.onload = script.onerror = () => resolve()
        })
      }
      script.textContent = original.textContent
      document.body.appendChild(script)
      return undefined
    }), Promise.resolve())
  }

  function loadFragment() {
    if (fragmentPromise) return fragmentPromise
    fragmentPromise = fetch(src, { credentials: 'same-origin' }).then((res) => {
      if (!res.ok) throw new Error(`search overlay ${res.status}`)
      return res.text()
    })
    return fragmentPromise
  }

  function ensureOverlay() {
    if (hasOverlay()) return Promise.resolve(true)
    if (installPromise) return installPromise
    installPromise = loadFragment()
      .then(async (html) => {
        const holder = document.createElement('div')
        holder.innerHTML = html.trim()
        const fragment = holder.firstElementChild
        const panel = fragment?.querySelector('[data-global-search-panel]')
        const host = getMask() || (surface?.isConnected ? surface : null)
        if (!fragment || !panel || !host) throw new Error('search overlay fragment is incomplete')

        // Reuse the already-mounted loading backdrop as the real overlay. This
        // avoids two dark backdrops overlapping during the handoff.
        host.removeAttribute('aria-hidden')
        for (const child of [...fragment.children]) {
          if (child.matches('[data-global-search-backdrop]')) continue
          host.appendChild(child)
        }

        // The host is already `is-open` for the loading mask; animate only the
        // panel from its closed transform into place.
        const mountedPanel = host.querySelector('[data-global-search-panel]')
        if (mountedPanel) {
          mountedPanel.style.transition = 'none'
          mountedPanel.style.transform = 'translateY(-16px) scale(0.98)'
          void mountedPanel.offsetWidth
          mountedPanel.style.transition = ''
          mountedPanel.style.transform = ''
        }

        await runScripts(host)
        // Only expose the real overlay landmark once its scripts are wired.
        host.setAttribute('data-global-search-overlay', '')
        return true
      })
      .catch(() => {
        fragmentPromise = null
        hideMask({ immediate: true })
        return false
      })
      .finally(() => { installPromise = null })
    return installPromise
  }

  function openSearch(detail = {}) {
    const request = ++openRequest
    showMask()
    ensureOverlay().then((ok) => {
      if (request !== openRequest) {
        const staleMask = getMask()
        if (staleMask) staleMask.removeAttribute('data-search-loading-mask')
        hideMask({ immediate: true })
        return
      }
      if (!ok) {
        hideMask({ immediate: true })
        window.location.href = `${base}${lang}/search/`
        return
      }
      if (mask) {
        mask.removeAttribute('data-search-loading-mask')
        mask = null
      }
      document.dispatchEvent(new CustomEvent('chronicle:open-search', { detail }))
    })
  }

  function triggerDetail(el) {
    if (!el) return {}
    return {
      keyword: el.getAttribute('data-search-keyword') || '',
      tags: el.getAttribute('data-search-tags') || '',
      view: el.getAttribute('data-search-view') || '',
    }
  }

  function searchRouteParams(anchor) {
    try {
      const url = new URL(anchor.href, location.origin)
      if (url.origin !== location.origin) return null
      const path = url.pathname.replace(/\/+$/, '')
      if (path !== '/search' && path !== '/en/search' && path !== '/zh/search') return null
      return {
        keyword: url.searchParams.get('keyword') || '',
        tags: url.searchParams.get('tags') || '',
        view: url.searchParams.get('view') || '',
      }
    } catch {
      return null
    }
  }

  function consumePending() {
    try {
      const raw = sessionStorage.getItem('chronicle:search-pending')
      if (!raw) return
      sessionStorage.removeItem('chronicle:search-pending')
      const detail = JSON.parse(raw)
      openSearch(detail && typeof detail === 'object' ? detail : {})
    } catch { /* ignore malformed pending state */ }
  }

  function preloadOverlay() {
    if (hasOverlay()) return
    if (navigator.connection && navigator.connection.saveData) return
    loadFragment().catch(() => { fragmentPromise = null })
  }

  function scheduleIdlePreload() {
    if (idleScheduled || hasOverlay()) return
    if (navigator.connection && navigator.connection.saveData) return
    idleScheduled = true
    const run = () => {
      idleScheduled = false
      preloadOverlay()
    }
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(run, { timeout: 2500 })
    } else {
      window.setTimeout(run, 2000)
    }
  }

  if (document.readyState === 'complete') consumePending()
  else window.addEventListener('load', consumePending, { once: true })
  window.addEventListener('load', scheduleIdlePreload, { once: true })
  document.addEventListener('astro:page-load', () => {
    consumePending()
    scheduleIdlePreload()
  })

  function closeSearchSurface(overlay) {
    openRequest += 1
    // Reset the real overlay controller's _overlayOpen state as well; hiding
    // the host directly would leave it thinking search is still open.
    document.dispatchEvent(new CustomEvent('chronicle:close-search'))
    overlay.removeAttribute('data-search-loading-mask')
    if (mask === overlay) mask = null
    document.body.style.overflow = ''
    // Let the shared 0.2s opacity/panel transition play. The external close
    // handler also schedules this, but keep a fallback for safety.
    overlay.classList.remove('is-open')
    window.setTimeout(() => {
      if (!overlay.classList.contains('is-open')) {
        overlay.hidden = true
        overlay.setAttribute('aria-hidden', 'true')
      }
    }, 220)
  }

  // Capture clicks before ClientRouter / the original overlay wiring. The
  // overlay is usually prefetched during idle; this path covers the first few
  // seconds and all tag/search links while it is still absent.
  document.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const interactive = target.closest('.search-box-wrapper, .content-wrapper')

    // Clicking the loading backdrop (or the blank panel area, once it exists)
    // cancels a pending open. The host is part of the initial HTML, so this
    // works even before the overlay fragment has arrived.
    if (target.closest('[data-search-loading-mask]') && !interactive) {
      event.preventDefault()
      event.stopImmediatePropagation()
      cancelOpen()
      return
    }

    // Once the real panel is open, the backdrop and the panel's blank area
    // close it; the search box and results area stay interactive.
    const openOverlay = target.closest('[data-global-search-overlay]')
    if (openOverlay && !interactive) {
      event.preventDefault()
      event.stopImmediatePropagation()
      closeSearchSurface(openOverlay)
      return
    }

    if (hasOverlay()) return
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return

    const cardTag = target.closest('.post-tags .tag')
    if (cardTag) {
      event.preventDefault()
      event.stopImmediatePropagation()
      let tagName = (cardTag.textContent || '').replace(/^#\s*/, '').trim()
      if (tagName === 'Featured' || tagName === '精选') tagName = 'featured'
      openSearch({ tags: tagName })
      return
    }

    const trigger = target.closest('[data-global-search]')
    if (trigger) {
      event.preventDefault()
      event.stopImmediatePropagation()
      openSearch(triggerDetail(trigger))
      return
    }

    const anchor = target.closest('a[href]')
    if (anchor) {
      const params = searchRouteParams(anchor)
      if (params) {
        event.preventDefault()
        event.stopImmediatePropagation()
        openSearch(params)
      }
    }
  }, true)

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mask) {
      event.preventDefault()
      cancelOpen()
      return
    }
    if (hasOverlay()) return
    const key = event.key.toLowerCase()
    const typing = document.activeElement instanceof HTMLElement && (
      document.activeElement.tagName === 'INPUT' ||
      document.activeElement.tagName === 'TEXTAREA' ||
      document.activeElement.isContentEditable
    )
    if (((event.ctrlKey || event.metaKey) && key === 'k') || (event.key === '/' && !typing)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      openSearch()
    }
  }, true)

  // If a soft navigation happens while the overlay is being loaded, do not
  // leave the loading backdrop behind.
  document.addEventListener('astro:before-swap', cancelOpen)
})()
