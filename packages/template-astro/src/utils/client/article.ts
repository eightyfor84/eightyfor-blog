/**
 * Article page interactive features.
 * Extracted from inline script to defer parsing and enable caching.
 *
 * Features: code copy, image viewer, Mermaid code block interactions.
 */

// ── Page lifecycle scope ──────────────────────────────────
interface ScopeEntry { t: EventTarget; ev: string; fn: EventListener; opts?: any }
let scope: { destroy(): void } | null = null;

function createScope() {
  const listeners: ScopeEntry[] = [];
  const bodyNodes: HTMLElement[] = [];
  return {
    on(ev: string, fn: EventListener, opts?: any) {
      document.addEventListener(ev, fn, opts);
      listeners.push({ t: document, ev, fn, opts });
    },
    onEl(el: EventTarget, ev: string, fn: EventListener, opts?: any) {
      el.addEventListener(ev, fn, opts);
      listeners.push({ t: el, ev, fn, opts });
    },
    toBody(el: HTMLElement) {
      document.body.appendChild(el);
      bodyNodes.push(el);
    },
    destroy() {
      listeners.forEach(l => l.t.removeEventListener(l.ev, l.fn, l.opts));
      listeners.length = 0;
      bodyNodes.forEach(el => el.remove());
      bodyNodes.length = 0;
    },
  };
}

// ── Code copy ─────────────────────────────────────────────
function showCopyInProgress(button: HTMLElement) {
  const copyIcon = button.querySelector('.copy-icon') as HTMLElement;
  if (copyIcon) copyIcon.style.opacity = '0.4';
  button.classList.add('copying');
}

function clearCopyInProgress(button: HTMLElement) {
  const copyIcon = button.querySelector('.copy-icon') as HTMLElement;
  if (copyIcon) copyIcon.style.opacity = '';
  button.classList.remove('copying');
}

function showCopySuccess(button: HTMLElement) {
  const copyIcon = button.querySelector('.copy-icon') as HTMLElement;
  const successIcon = button.querySelector('.success-icon') as HTMLElement;
  if (copyIcon) copyIcon.style.display = 'none';
  if (successIcon) successIcon.style.display = 'block';
  button.classList.add('success');
  setTimeout(() => {
    if (copyIcon) copyIcon.style.display = 'block';
    if (successIcon) successIcon.style.display = 'none';
    button.classList.remove('success');
  }, 1500);
}

function tryFallbackCopy(button: HTMLElement, code: string) {
  const textArea = document.createElement('textarea');
  textArea.value = code;
  textArea.style.position = 'fixed';
  textArea.style.left = '-9999px';
  document.body.appendChild(textArea);
  textArea.select();
  try {
    const successful = document.execCommand('copy');
    if (successful) {
      clearCopyInProgress(button);
      showCopySuccess(button);
    } else {
      clearCopyInProgress(button);
      console.error('Fallback copy failed');
    }
  } catch (backupErr) {
    clearCopyInProgress(button);
    console.error('复制失败:', backupErr);
  } finally {
    document.body.removeChild(textArea);
  }
}

function codeTextOf(container: Element | null): string {
  const el = container?.querySelector('.syntax-hl code') || container?.querySelector('.syntax-hl');
  return (el as HTMLElement | null)?.textContent || '';
}

function copyCode(button: HTMLElement) {
  const code = codeTextOf(button.closest('.code-chunk-container'));
  if (!code) return;
  showCopyInProgress(button);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(code).then(() => {
      clearCopyInProgress(button);
      showCopySuccess(button);
    }).catch(() => {
      tryFallbackCopy(button, code);
    });
    return;
  }
  tryFallbackCopy(button, code);
}

// ── Mermaid UI helpers ────────────────────────────────────
interface MermaidUiText {
  downloadSvg: string;
  split: string;
  code: string;
  preview: string;
  notPrerendered: string;
}

function getMermaidUiText(): MermaidUiText {
  const fallback: MermaidUiText = {
    downloadSvg: 'Download SVG',
    split: 'Split View',
    code: 'Code Only',
    preview: 'Preview Only',
    notPrerendered: 'No prerendered Mermaid SVG found.',
  };
  try {
    const el = document.querySelector('.post-content') as HTMLElement | null;
    const raw = el?.dataset.mermaidUi;
    if (raw) {
      const ui = JSON.parse(raw);
      return {
        downloadSvg: String(ui.downloadSvg || fallback.downloadSvg),
        split: String(ui.split || fallback.split),
        code: String(ui.code || fallback.code),
        preview: String(ui.preview || fallback.preview),
        notPrerendered: String(ui.notPrerendered || fallback.notPrerendered),
      };
    }
  } catch {}
  return fallback;
}

function initMermaidCodeBlocks() {
  const ui = getMermaidUiText();
  const blocks = document.querySelectorAll('.code-chunk-container.mermaid');
  if (!blocks || blocks.length === 0) return;

  /**
   * Mermaid measures label boxes with the font family from its config, while the
   * stylesheet renders SVG text with the app stack. Both must be the same family
   * or the box comes out a few pixels narrow and the label's tail gets clipped.
   */
  const appFontStack = (() => {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--app-font-stack').trim();
      if (v) return v;
    } catch {}
    return 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  })();

  // Resolve a CSS custom property to a concrete rgb()/rgba() string for the
  // current colour mode. Theme tokens often use color-mix(); mermaid's colour
  // parser (and standalone SVG viewers) cannot read that, so convert it here.
  function resolveCssColor(name: string, fallback: string): string {
    try {
      const probe = document.createElement('span');
      probe.style.display = 'none';
      probe.style.color = 'var(' + name + ')';
      document.body.appendChild(probe);
      const raw = (getComputedStyle(probe).color || '').trim();
      probe.remove();
      const m = raw.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
      if (m) {
        const r = Math.round(Number(m[1]) * 255);
        const g = Math.round(Number(m[2]) * 255);
        const b = Math.round(Number(m[3]) * 255);
        const a = m[4] !== undefined ? Number(m[4]) : 1;
        return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
      }
      return raw || fallback;
    } catch {
      return fallback;
    }
  }

  function mermaidThemeVariables() {
    const bg = resolveCssColor('--comp-bg-inset', '#0f0f11');
    const fg = resolveCssColor('--comp-text-pri', '#e6e6e6');
    const dim = resolveCssColor('--comp-text-sec', '#a0a0a0');
    const border = resolveCssColor('--border-color', dim);
    const node = resolveCssColor('--comp-bg-glass', bg);
    return {
      fontFamily: appFontStack,
      background: bg,
      primaryColor: node, primaryTextColor: fg, primaryBorderColor: dim,
      secondaryColor: node, secondaryTextColor: fg, secondaryBorderColor: dim,
      tertiaryColor: bg, tertiaryTextColor: fg, tertiaryBorderColor: border,
      mainBkg: node, nodeBorder: dim, nodeTextColor: fg,
      textColor: fg, lineColor: fg, titleColor: fg,
      clusterBkg: bg, clusterBorder: dim, edgeLabelBackground: bg,
      labelBoxBkgColor: node, labelBoxBorderColor: dim, labelTextColor: fg,
      actorBkg: node, actorBorder: dim, actorTextColor: fg, actorLineColor: dim,
      signalColor: fg, signalTextColor: fg, labelColor: fg,
      noteBkgColor: node, noteBorderColor: dim, noteTextColor: fg,
    } as Record<string, string>;
  }

  blocks.forEach((block: Element) => {
    if (!(block instanceof HTMLElement)) return;
    if (block.dataset.mermaidEnhanced === '1') return;

    const editorWrapper = block.querySelector('.editor-wrapper') as HTMLElement | null;
    const preview = block.querySelector('.mermaid-preview') as HTMLElement | null;
    const container = preview?.querySelector('.mermaid-container') as HTMLElement | null;
    const previewBtn = block.querySelector('.mermaid-preview-btn') as HTMLElement | null;
    const codeBtn = block.querySelector('.mermaid-code-btn') as HTMLElement | null;

    const codeText = codeTextOf(block);
    if (!codeText.trim()) return;

    block.dataset.mermaidEnhanced = '1';

    const preSvg = container?.querySelector('svg');
    let lastRenderedSvg: string | null = preSvg ? preSvg.outerHTML : null;
    let showCode = false;

    function applyShowCode(show: boolean) {
      showCode = show;
      block.classList.toggle('show-code', show);
      if (editorWrapper) editorWrapper.hidden = !show;
      if (preview) preview.style.display = show ? 'none' : '';
      codeBtn?.classList.toggle('active', show);
      codeBtn?.setAttribute('aria-pressed', String(show));
      if (!show) renderMermaidSvg();
    }

    let mermaidRenderPromise: Promise<void> | null = null;
    async function renderMermaidSvg() {
      if (showCode || !container) return;
      if (lastRenderedSvg) { container.innerHTML = lastRenderedSvg; return; }
      if (mermaidRenderPromise) return mermaidRenderPromise;
      mermaidRenderPromise = (async () => {
        try {
          container.innerHTML = '<div class="mermaid-loading">Rendering...</div>';
          const mm = await import('mermaid');
          const mermaidLib = (mm as any).default || mm;
          try { await (document as any).fonts?.ready; } catch {}
          mermaidLib.initialize({
            startOnLoad: false,
            theme: 'base',
            themeVariables: mermaidThemeVariables(),
          });
          const id = 'mermaid_client_' + Math.random().toString(36).slice(2, 8);
          const { svg } = await mermaidLib.render(id, codeText);
          lastRenderedSvg = svg;
          container.innerHTML = svg;
        } catch (e: any) {
          container.innerHTML = '<div class="mermaid-error">Mermaid render error</div>';
        } finally {
          mermaidRenderPromise = null;
        }
      })();
      return mermaidRenderPromise;
    }

    codeBtn?.addEventListener('click', () => applyShowCode(!showCode));

    // Diagram is the default view and renders when it scrolls into view.
    if ('IntersectionObserver' in window && container) {
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            renderMermaidSvg();
            break;
          }
        }
      }, { rootMargin: '300px 0px' });
      io.observe(block);
    } else {
      renderMermaidSvg();
    }

    previewBtn?.addEventListener('click', async () => {
      if (showCode) applyShowCode(false);
      if (!lastRenderedSvg) await renderMermaidSvg();
      if (!lastRenderedSvg) return;
      let outSvg = lastRenderedSvg;
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(lastRenderedSvg, 'image/svg+xml');
        const svgEl = doc.documentElement;

        let defs = svgEl.querySelector('defs');
        if (!defs) {
          defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
          svgEl.insertBefore(defs, svgEl.firstChild);
        }

        try {
          const globalMarker = document.querySelector('marker#chronicle-mermaid-arrow');
          if (globalMarker) {
            const cloned = globalMarker.cloneNode(true);
            const existing = defs.querySelector('#chronicle-mermaid-arrow');
            if (existing) existing.remove();
            defs.appendChild(doc.importNode(cloned, true));
          }
        } catch (e) {}

        try {
          const cs = getComputedStyle(document.documentElement);
          const vars: Record<string, string> = {
            '--comp-bg-inset': resolveCssColor('--comp-bg-inset', '#0f0f11'),
            '--comp-bg-glass': resolveCssColor('--comp-bg-glass', '#17171a'),
            '--app-text-pri': resolveCssColor('--app-text-pri', '#111111'),
            '--comp-text-pri': resolveCssColor('--comp-text-pri', '#111111'),
            '--comp-text-sec': resolveCssColor('--comp-text-sec', '#a0a0a0'),
          };
          const styleContent = [
            `svg { background: ${vars['--comp-bg-inset']}; }`,
            `rect { fill: ${vars['--comp-bg-glass']}; stroke: ${vars['--comp-text-sec']}; }`,
            `path { stroke: ${vars['--comp-text-pri']}; fill: none; }`,
            `text { fill: ${vars['--comp-text-pri']}; font-family: ${appFontStack}; }`,
          ].join('\n');
          const prevStyle = svgEl.querySelector('style[data-chronicle-inline]');
          if (prevStyle) prevStyle.remove();
          const styleEl = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
          styleEl.setAttribute('data-chronicle-inline', '1');
          styleEl.textContent = styleContent;
          svgEl.insertBefore(styleEl, svgEl.firstChild);
        } catch (e) {}

        outSvg = new XMLSerializer().serializeToString(svgEl);
      } catch (err) {}

      const blob = new Blob([outSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const win = window as any;
      if (typeof win.__openFilePreview === 'function') {
        win.__openFilePreview({ url, title: 'mermaid.svg', type: 'image' });
      } else {
        window.open(url, '_blank', 'noopener');
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  });
}

// ── Init ──────────────────────────────────────────────────

// ── Code block chrome: fold / file-preview + touch toolbar ────────────────
function initCodeBlockChrome() {
  document.querySelectorAll('.code-chunk-container.static').forEach((container) => {
    if (!(container instanceof HTMLElement)) return;
    if (container.dataset.codeChrome === '1') return;
    container.dataset.codeChrome = '1';

    container.addEventListener('pointerdown', (event) => {
      if ((event as PointerEvent).pointerType === 'touch') container.dataset.touch = '1';
    });

    const fold = container.querySelector('.code-fold') as HTMLElement | null;
    const foldBtn = container.querySelector('.code-fold-btn') as HTMLElement | null;
    if (!fold || !foldBtn) return;
    const mode = fold.getAttribute('data-fold-mode');
    foldBtn.addEventListener('click', () => {
      if (mode === 'preview') {
        const code = codeTextOf(container);
        const codeEl = container.querySelector('.syntax-hl code') as HTMLElement | null;
        const highlighted = codeEl?.innerHTML || '';
        const lang = (container.querySelector('.language-label')?.textContent || 'code').trim().toLowerCase();
        const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const win = window as any;
        if (typeof win.__openFilePreview === 'function') {
          const opts: Record<string, string> = { url, title: lang + '.txt', type: 'text' };
          if (highlighted && highlighted.length <= 500000) opts.html = highlighted;
          win.__openFilePreview(opts);
        } else {
          window.open(url, '_blank', 'noopener');
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else {
        container.classList.add('is-open');
        fold.remove();
      }
    });
  });
}

function initPostPageFeatures() {
  initCodeBlockChrome();
  if (scope) scope.destroy();
  scope = createScope();

  import('../content/mathTooltip').then(({ initMathTooltip }) => {
    initMathTooltip(document.querySelector('.post-content'));
  }).catch((err) => {
    console.error('初始化数学公式 tooltip 失败:', err);
  });

  initMermaidCodeBlocks();

  // Idle-preload mermaid: start downloading after first paint so it's ready
  // when the user scrolls to a mermaid block (IntersectionObserver).
  const _preloadMermaid = () => {
    if (document.querySelector('.code-chunk-container.mermaid')) {
      import('mermaid').catch(() => {});
    }
  };
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(_preloadMermaid);
  } else {
    setTimeout(_preloadMermaid, 2000);
  }

  // Reset copy buttons
  const copyButtons = document.querySelectorAll('.copy-btn');
  copyButtons.forEach(button => {
    const copyIcon = button.querySelector('.copy-icon') as HTMLElement;
    const successIcon = button.querySelector('.success-icon') as HTMLElement;
    if (copyIcon) copyIcon.style.display = 'block';
    if (successIcon) successIcon.style.display = 'none';
  });

  copyButtons.forEach(button => {
    (button as HTMLElement).removeEventListener('click', (button as any).__copyHandler__);
    const handler = (e: Event) => {
      e.stopPropagation();
      copyCode(button as HTMLElement);
    };
    (button as any).__copyHandler__ = handler;
    (button as HTMLElement).addEventListener('click', handler);
  });

}

// ── Bootstrap ─────────────────────────────────────────────
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPostPageFeatures, { once: true });
} else {
  initPostPageFeatures();
}

document.addEventListener('astro:page-load', () => {
  if (scope) scope.destroy();
  initPostPageFeatures();
});

document.addEventListener('astro:before-swap', () => {
  if (scope) { scope.destroy(); scope = null; }
});
