/**
 * Lazy global search overlay loader.
 *
 * The overlay markup is pre-rendered into /search-overlay.<lang>.html at build
 * time. This tiny script injects it only when the reader actually opens search,
 * keeping the ~7 KB panel out of every page's initial HTML.
 */
(() => {
  const root = document.documentElement
  const base = root.dataset.base || '/'
  const lang = root.lang || 'en'
  const src = `${base}search-overlay.${lang}.html`
  let pending = null

  const hasOverlay = () => !!document.querySelector('[data-global-search-overlay]')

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

  function ensureOverlay() {
    if (hasOverlay()) return Promise.resolve(true)
    if (pending) return pending
    pending = fetch(src, { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error(`search overlay ${res.status}`)
        return res.text()
      })
      .then(async (html) => {
        const holder = document.createElement('div')
        holder.innerHTML = html.trim()
        const panel = holder.firstElementChild
        if (!panel) throw new Error('search overlay fragment is empty')
        document.body.appendChild(panel)
        await runScripts(panel)
        return true
      })
      .catch(() => {
        // Static fallback: the dedicated search page still works.
        window.location.href = `${base}${lang}/search/`
        return false
      })
      .finally(() => { pending = null })
    return pending
  }

  function openSearch(detail = {}) {
    ensureOverlay().then((ok) => {
      if (!ok) return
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

  function consumePending() {
    try {
      const raw = sessionStorage.getItem('chronicle:search-pending')
      if (!raw) return
      sessionStorage.removeItem('chronicle:search-pending')
      const detail = JSON.parse(raw)
      openSearch(detail && typeof detail === 'object' ? detail : {})
    } catch { /* ignore malformed pending state */ }
  }

  // The /search route hands its query to the home page via sessionStorage.
  // The original overlay script only consumes it when the overlay is already
  // mounted; here it is mounted on demand.
  if (document.readyState === 'complete') consumePending()
  else window.addEventListener('load', consumePending, { once: true })
  document.addEventListener('astro:page-load', consumePending)

  // Capture click before the original overlay script: if the overlay has been
  // stripped from this page, fetch it first and then replay the open event.
  document.addEventListener('click', (event) => {
    if (hasOverlay()) return
    const target = event.target
    if (!(target instanceof Element)) return
    const trigger = target.closest('[data-global-search], .post-tags .tag')
    if (!trigger) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const detail = triggerDetail(trigger)
    if (!detail.tags) {
      const text = (trigger.textContent || '').replace(/^#\s*/, '').trim()
      if (trigger.classList.contains('tag') && text) detail.tags = text
    }
    openSearch(detail)
  }, true)

  document.addEventListener('keydown', (event) => {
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
})()
