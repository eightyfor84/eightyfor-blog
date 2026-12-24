// ── 主题运行时（延迟非阻塞）──────────────────────────────
// 主题拥有的全部运行时视觉行为：
//   · 软路由后恢复主题/accent/字体（防 SPA 切换丢失）
//   · 系统主题变化监听（follow/system 模式）
//   · WebKit backdrop-filter + View Transition workaround（bug 302256）
//   · home-transition-disabled 清理
// 以及 layout-init（移动端类、性能模式、背景层淡入）。
// 由 SkinRuntime.astro 组件引入，与框架数据桥（__CHRONICLE_SETTINGS__）解耦。
import './layout-init'
import { applyColorScheme } from './color-scheme'

function readLocalColorScheme(): string | undefined {
  try {
    const settings = JSON.parse(localStorage.getItem('chronicle.settings') || '{}');
    return settings.colorScheme || settings.theme || undefined;
  } catch {
    return undefined;
  }
}

function readColorMode(): string {
  return document.documentElement.dataset.colorMode || 'multi';
}

function readServerColorScheme(): string {
  return document.documentElement.dataset.colorScheme || 'follow';
}

function preferredColorScheme(): string {
  const serverScheme = readServerColorScheme();
  if (readColorMode() !== 'multi') return serverScheme;
  return readLocalColorScheme() || serverScheme;
}

// ── 主题监听（follow/system 模式跟随系统变化）───────────
function initThemeListener() {
  try {
    const theme = preferredColorScheme();

    if (theme === 'follow' || theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

      const handleThemeChange = (e: { matches: boolean }) => {
        const current = preferredColorScheme();
        if (current !== 'follow' && current !== 'system') return;
        document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
      };

      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleThemeChange);
      } else if (mediaQuery.addListener) {
        mediaQuery.addListener(handleThemeChange);
      }
    }
  } catch (e) {
    console.error('Theme listener error:', e);
  }
}

// ── 应用主题/accent/字体（读框架数据桥 __CHRONICLE_SETTINGS__）──
let activeAccent = '';
let activeFeaturedAlt = '';

function applySettings() {
  const settings = { ...(window as any).__CHRONICLE_SETTINGS__ };
  if (!settings) return;

  // 本地保存的颜色方案仅在 multi 模式下覆盖 SSR 设置。
  try {
    applyColorScheme(preferredColorScheme());

    // 应用 accent 颜色：软路由时沿用当前页面的 accent，避免预取旧页面把它重置。
    const accent = initialized && activeAccent ? activeAccent : (settings.accent || activeAccent);
    if (accent) {
      activeAccent = accent;
      document.documentElement.style.setProperty('--accent-base', accent);
    }
    if (activeFeaturedAlt) {
      document.documentElement.dataset.featuredAlt = 'true';
    } else {
      delete document.documentElement.dataset.featuredAlt;
    }

    // 应用字体
    if (settings.font === 'serif') {
      document.documentElement.style.setProperty('--app-font-stack', 'var(--app-font-stack-serif)');
    } else if (settings.font === 'mono') {
      document.documentElement.style.setProperty('--app-font-stack', 'var(--app-font-stack-mono)');
    } else {
      document.documentElement.style.setProperty('--app-font-stack', 'var(--app-font-stack-inter)');
    }
  } catch (e) {
    console.error('[Layout] Error applying settings:', e);
  }
}

let initialized = false;

function init() {
  if (!initialized) {
    // 首次硬加载：完整初始化（主题、监听器）
    activeFeaturedAlt = document.documentElement.dataset.featuredAlt || '';
    applySettings();
    initThemeListener();
    initialized = true;
  } else {
    // 软路由：重新应用主题/accent/字体到新的 <html>
    applySettings();
  }
}

// Astro 每次路由切换完毕会抛出 page-load 事件 (包含首次加载)
document.addEventListener('astro:page-load', init);

document.addEventListener('astro:before-swap', () => {
  const root = document.documentElement;
  const currentAccent = getComputedStyle(root).getPropertyValue('--accent-base').trim();
  if (currentAccent) activeAccent = currentAccent;
  activeFeaturedAlt = root.dataset.featuredAlt || '';
});

document.addEventListener('astro:after-swap', () => {
  document.documentElement.classList.remove('home-transition-disabled');
});

// ── iOS WebKit backdrop-filter + View Transition workaround ──
// WebKit bug 302256: backdrop-filter is not composited into View Transition
// snapshots, so the bg-overlay blur "pops" out and back in during soft
// routing. Chrome/Android composite it correctly. Workaround: turn the blur
// off before the old snapshot is captured, fade it back in after the swap.
// https://wiki.webkit.org/show_bug.cgi?id=302256
if (typeof document !== 'undefined' && 'startViewTransition' in document
  && /^((?!chrome|android).)*safari/i.test(navigator.userAgent)) {
  let _bgOverlayBlur: { filter: string; webkitFilter: string } | null = null;
  const _bgOverlayEl = () => {
    const layer = document.getElementById('chr-bg-layer');
    return layer ? (layer.querySelector('.bg-overlay') as HTMLElement | null) : null;
  };

  document.addEventListener('astro:after-preparation', () => {
    const overlay = _bgOverlayEl();
    if (!overlay) return;
    _bgOverlayBlur = {
      filter: overlay.style.backdropFilter || '',
      webkitFilter: overlay.style.webkitBackdropFilter || '',
    };
    // Instant off — the old snapshot is captured right after this event,
    // so the change must not animate into the snapshot.
    overlay.style.transition = 'none';
    overlay.style.backdropFilter = 'none';
    overlay.style.webkitBackdropFilter = 'none';
    void overlay.offsetHeight; // commit the style change before snapshot
  });

  document.addEventListener('astro:after-swap', () => {
    const overlay = _bgOverlayEl();
    if (!overlay || !_bgOverlayBlur) return;
    // Restore the CSS transition first, then re-apply the blur so it
    // fades in (backdrop-filter 0.3s ease) after the transition ends.
    overlay.style.transition = '';
    void overlay.offsetHeight; // commit the transition property first
    overlay.style.backdropFilter = _bgOverlayBlur.filter;
    overlay.style.webkitBackdropFilter = _bgOverlayBlur.webkitFilter;
    _bgOverlayBlur = null;
  });
}

// 监听页面 DOM 替换后，立即恢复服务端颜色方案（single 模式忽略本地偏好）。
document.addEventListener('astro:after-swap', () => {
  try {
    applyColorScheme(preferredColorScheme());
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
});
