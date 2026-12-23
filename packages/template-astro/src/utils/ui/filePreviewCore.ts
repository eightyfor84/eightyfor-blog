/**
 * File preview modal — vanilla JS rendering core.
 * Lazy-loaded on first click via dynamic import().
 * DOM refs are re-queried on each open() to survive soft navigation.
 *
 * Every mode renders into the same shell (header + body); images zoom/pan
 * inside the body instead of taking over a second overlay.
 */

function $$<T extends HTMLElement>(root: Element | null, sel: string) { return root?.querySelector(sel) as T | null; }

// ── Image zoom/pan state ─────────────────────────────────
const is = { x: 0, y: 0, scale: 1, dragging: false, startX: 0, startY: 0 };

function applyImg(imgEl: HTMLImageElement | null) {
  if (imgEl) imgEl.style.transform = `translate(${is.x}px, ${is.y}px) scale(${is.scale})`;
}

function resetImg(imgEl: HTMLImageElement | null) {
  is.x = 0; is.y = 0; is.scale = 1;
  if (imgEl) imgEl.style.transform = '';
}

// ── Type detection ──────────────────────────────────────
function detectType(u: string, hinted?: string): string {
  const ext = (u.split('?')[0].split('#')[0].match(/\.([0-9a-z]+)$/i) || [])[1] || '';
  if (hinted) {
    const h = hinted.toLowerCase();
    if (h === 'audio') return 'audio';
    if (h === 'video') return 'video';
    if (h === 'pdf') return 'pdf';
    if (h === 'text' || h === 'txt' || h === 'markdown' || h === 'md') return 'text';
    if (h === 'document') return /^pdf$/i.test(ext) ? 'pdf' : 'file';
    if (h === 'image') return 'image';
  }
  if (/^(mp3|wav|ogg|m4a|flac|aac)$/i.test(ext)) return 'audio';
  if (/^(mp4|webm|mkv|mov|avi)$/i.test(ext)) return 'video';
  if (/^(pdf)$/i.test(ext)) return 'pdf';
  if (/^(txt|md|markdown|log|csv|json|xml|html|htm|css|js|ts|py|java|sh|ini|conf|yaml|yml)$/i.test(ext)) return 'text';
  if (/^(jpg|jpeg|png|gif|webp|svg|bmp|ico)$/i.test(ext)) return 'image';
  return 'file';
}

// ── DOM helpers ─────────────────────────────────────────
function getDom() {
  const root = document.getElementById('file-preview-root');
  if (!root) return null;
  return {
    root,
    overlay: $$<HTMLElement>(root, '.file-preview-overlay'),
    body: $$<HTMLElement>(root, '.file-preview-body'),
    title: $$<HTMLElement>(root, '.file-preview-title'),
    download: $$<HTMLAnchorElement>(root, '.preview-action-btn[download]'),
    encoding: $$<HTMLSelectElement>(root, '.encoding-select'),
  };
}

function fileName(url: string): string {
  return decodeURIComponent((url.split('?')[0].split('#')[0].split('/').pop() || ''));
}

// ── Show / hide ─────────────────────────────────────────
function showOverlay(dom: NonNullable<ReturnType<typeof getDom>>) {
  dom.root.dataset.state = 'visible';
  dom.root.setAttribute('aria-hidden', 'false');
  dom.root.style.display = '';
  document.body.style.overflow = 'hidden';
}

function hideOverlay(dom: NonNullable<ReturnType<typeof getDom>>) {
  dom.root.dataset.state = 'idle';
  dom.root.setAttribute('aria-hidden', 'true');
  dom.root.style.display = 'none';
  document.body.style.overflow = '';
  if (dom.body) dom.body.innerHTML = '';
}

// ── Renderers ───────────────────────────────────────────
function renderImage(bodyEl: HTMLElement, url: string, title: string) {
  bodyEl.innerHTML =
    '<div class="fp-image"><img src="' + url + '" alt="' + title.replace(/"/g, '&quot;') + '" draggable="false"></div>';
  applyImg($$(bodyEl, '.fp-image img') as HTMLImageElement | null);
}

function renderFileBody(bodyEl: HTMLElement, url: string, type: string, title: string) {
  switch (type) {
    case 'audio':
      bodyEl.innerHTML = '<div class="fp-media"><audio src="' + url + '" controls preload="metadata" style="width:70%"></audio></div>';
      break;
    case 'video':
      bodyEl.innerHTML = '<div class="fp-media"><video src="' + url + '" controls preload="metadata" style="width:90%"></video></div>';
      break;
    case 'pdf':
      bodyEl.innerHTML = '<div class="fp-doc"><object data="' + url + '" type="application/pdf" width="100%" height="100%"><div class="fp-file"><p>PDF preview not supported in this browser.</p><p><a href="' + url + '" target="_blank" rel="noopener">Open PDF in new tab</a></p></div></object></div>';
      break;
    case 'file':
    default:
      bodyEl.innerHTML = '<div class="fp-file" style="flex-direction:column"><p class="filename" style="font-size:1.2rem">' + (title || fileName(url) || 'File') + '</p><p class="fp-unsupported">Preview not available for this file type.</p></div>';
  }
}

function renderHtmlText(bodyEl: HTMLElement, html: string) {
  bodyEl.innerHTML =
    '<div class="text-wrapper"><div class="text-scroll-container">' +
    '<pre class="fp-text">' + html + '</pre>' +
    '</div></div>';
}

async function renderText(bodyEl: HTMLElement, url: string, encoding: string) {
  bodyEl.innerHTML =
    '<div class="text-wrapper"><div class="text-scroll-container">' +
    '<div class="loading-state">Loading…</div>' +
    '</div></div>';
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fetch failed: ' + res.status);
    const buf = await res.arrayBuffer();
    let decoded = '';
    try { decoded = new TextDecoder(encoding).decode(buf); }
    catch { decoded = new TextDecoder('utf-8').decode(buf); }
    const maxLen = 50000;
    const display = decoded.length > maxLen ? decoded.slice(0, maxLen) + '\n\n… (truncated)' : decoded;
    const escaped = display.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    bodyEl.innerHTML =
      '<div class="text-wrapper"><div class="text-scroll-container">' +
      '<pre class="fp-text">' + escaped + '</pre>' +
      '</div></div>';
  } catch (e: any) {
    bodyEl.innerHTML =
      '<div class="text-wrapper"><div class="text-scroll-container">' +
      '<div class="fp-file" style="flex-direction:column"><p>' + (e?.message || 'Failed to load') + '</p></div>' +
      '</div></div>';
  }
}

// ── Event bindings (idempotent — safe to call multiple times) ──
let _bound = false;
function bindEvents(dom: NonNullable<ReturnType<typeof getDom>>) {
  if (_bound) return;
  _bound = true;

  const { root, overlay } = dom;
  if (!overlay) return;

  // Image zoom / pan — the <img> is looked up per event, it is re-created
  // every time a preview opens.
  const imgOf = () => $$<HTMLImageElement>(overlay, '.fp-image img');

  overlay.addEventListener('wheel', (e) => {
    const img = imgOf();
    if (!img) return;
    e.preventDefault();
    is.scale = Math.min(Math.max(0.5, is.scale * (e.deltaY > 0 ? 0.9 : 1.1)), 5);
    applyImg(img);
  }, { passive: false });

  overlay.addEventListener('mousedown', (e) => {
    const img = imgOf();
    if (!img) return;
    const target = e.target as HTMLElement;
    if (target !== img && !target.classList.contains('fp-image')) return;
    is.dragging = true;
    is.startX = e.clientX - is.x;
    is.startY = e.clientY - is.y;
    img.classList.add('is-dragging');
    img.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', (e) => {
    if (!is.dragging) return;
    is.x = e.clientX - is.startX;
    is.y = e.clientY - is.startY;
    applyImg(imgOf());
  });

  window.addEventListener('mouseup', () => {
    if (!is.dragging) return;
    is.dragging = false;
    const img = imgOf();
    if (img) { img.classList.remove('is-dragging'); img.style.cursor = ''; }
  });

  // Touch: one finger pans, two fingers pinch-zoom.
  let touchPanning = false;
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let pinchAnchorX = 0;
  let pinchAnchorY = 0;

  const overlayTouchStart = (e: TouchEvent) => {
    const img = imgOf();
    if (!img) return;
    if (e.touches.length === 1) {
      touchPanning = true;
      pinchStartDist = 0;
      is.startX = e.touches[0].clientX - is.x;
      is.startY = e.touches[0].clientY - is.y;
      img.classList.add('is-dragging');
    } else if (e.touches.length >= 2) {
      touchPanning = false;
      const a = e.touches[0], b = e.touches[1];
      pinchStartDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      pinchStartScale = is.scale;
      pinchAnchorX = (a.clientX + b.clientX) / 2 - is.x;
      pinchAnchorY = (a.clientY + b.clientY) / 2 - is.y;
      img.classList.add('is-dragging');
    }
  };

  const overlayTouchMove = (e: TouchEvent) => {
    const img = imgOf();
    if (!img) return;
    if (e.touches.length === 1 && touchPanning) {
      e.preventDefault();
      is.x = e.touches[0].clientX - is.startX;
      is.y = e.touches[0].clientY - is.startY;
      applyImg(img);
    } else if (e.touches.length >= 2 && pinchStartDist > 0) {
      e.preventDefault();
      const a = e.touches[0], b = e.touches[1];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      is.scale = Math.min(Math.max(0.5, pinchStartScale * (dist / pinchStartDist)), 5);
      is.x = (a.clientX + b.clientX) / 2 - pinchAnchorX;
      is.y = (a.clientY + b.clientY) / 2 - pinchAnchorY;
      applyImg(img);
    }
  };

  const overlayTouchEnd = (e: TouchEvent) => {
    const img = imgOf();
    if (e.touches.length === 1) {
      // Back to one finger: keep panning from here.
      touchPanning = true;
      pinchStartDist = 0;
      is.startX = e.touches[0].clientX - is.x;
      is.startY = e.touches[0].clientY - is.y;
    } else if (e.touches.length === 0) {
      touchPanning = false;
      pinchStartDist = 0;
      if (img) img.classList.remove('is-dragging');
    }
  };

  overlay.addEventListener('touchstart', overlayTouchStart, { passive: false });
  overlay.addEventListener('touchmove', overlayTouchMove, { passive: false });
  overlay.addEventListener('touchend', overlayTouchEnd);
  overlay.addEventListener('touchcancel', overlayTouchEnd);

  overlay.addEventListener('click', (e) => { if (e.target === overlay) hideOverlay(dom); });
  const closeBtn = $$<HTMLElement>(overlay, '.preview-header-actions button');
  closeBtn?.addEventListener('click', () => hideOverlay(dom));

  document.addEventListener('keydown', function _fpEsc(e) {
    if (e.key === 'Escape' && root?.dataset.state === 'visible') hideOverlay(dom);
  });
}

// Allow re-binding after soft navigation (DOM may have been replaced)
export function resetBindings() { _bound = false; }

// ── Public API ──────────────────────────────────────────
export function open(opts: { url: string; title?: string; type?: string; html?: string }) {
  const dom = getDom();
  if (!dom) return;

  bindEvents(dom);
  showOverlay(dom);

  const type = detectType(opts.url, opts.type);
  const title = opts.title || fileName(opts.url) || 'Preview';

  if (dom.title) dom.title.textContent = title;
  if (dom.download) {
    dom.download.href = opts.url;
    dom.download.download = title;
    dom.download.style.display = '';
  }
  if (dom.encoding) dom.encoding.style.display = (type === 'text' && !opts.html) ? '' : 'none';

  const bodyEl = dom.body;
  if (!bodyEl) return;

  // A fresh body means a fresh image: reset the zoom/pan transform.
  resetImg(null);

  if (type === 'image') {
    renderImage(bodyEl, opts.url, title);
    return;
  }
  if (type === 'text') {
    if (opts.html) {
      // Code snapshot: reuse the highlighted markup from the code block.
      renderHtmlText(bodyEl, opts.html);
      return;
    }
    renderText(bodyEl, opts.url, dom.encoding?.value || 'utf-8');
    if (dom.encoding) {
      const handler = () => renderText(bodyEl, opts.url, dom.encoding!.value);
      (dom.encoding as any).__fpHandler = handler;
      dom.encoding.addEventListener('change', handler);
    }
    return;
  }
  renderFileBody(bodyEl, opts.url, type, title);
}

export function close() {
  const dom = getDom();
  if (dom) hideOverlay(dom);
}
