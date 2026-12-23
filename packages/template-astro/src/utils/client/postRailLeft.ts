/**
 * 左栏（导航栏）控制器。
 *
 * 三态：
 *  - pinned  ：视口足够宽且未手动收起 → 固定栏，正文留白 --rail-left-w
 *  - overlay ：视口偏窄但用户主动展开 → 悬浮在正文上，不留白
 *  - hidden  ：收起 → translateX(-100%)，只留边缘把手
 *
 * 用户选择写入 localStorage：'1' 收起 / '0' 展开 / 缺省跟随视口。
 */
const STORAGE_KEY = 'chronicle:rail:left:collapsed'

export function setupLeftRail(): void {
  const rail = document.querySelector<HTMLElement>('[data-rail-side="left"]')
  if (!rail || rail.dataset.bound === '1') return
  rail.dataset.bound = '1'
  const toggle = rail.querySelector<HTMLElement>('[data-rail-toggle]')
    // 阈值由页面按插件声明写入（data-rail-breakpoint），避免 CSS 与 JS 各写一份
  const bp = rail.dataset.railBreakpoint || '1279'
  const mq = window.matchMedia(`(max-width: ${bp}px)`)
  const alwaysFloat = rail.dataset.railAlwaysFloat === '1'

  const stored = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw === '1' ? true : raw === '0' ? false : null
    } catch {
      return null
    }
  }

  const render = () => {
    const chosen = stored()
    const collapsed = chosen === null ? mq.matches : chosen
    const state = collapsed ? 'hidden' : (mq.matches || alwaysFloat) ? 'overlay' : 'pinned'
    rail.dataset.state = state
    document.body.dataset.railLeft = state
    if (toggle) toggle.setAttribute('aria-expanded', String(state !== 'hidden'))
  }

  toggle?.addEventListener('click', () => {
    const chosen = stored()
    const collapsed = chosen === null ? mq.matches : chosen
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? '0' : '1')
    } catch {
      /* private mode: still toggle for this page view */
    }
    render()
  })

  const onChange = () => render()
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange)
  else mq.addListener(onChange)

  render()
}

document.addEventListener('astro:page-load', setupLeftRail)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupLeftRail, { once: true })
else setupLeftRail()
