/**
 * Chronicle — `:::profile` card
 *
 * A profile card used to be raw HTML pasted into Markdown, which duplicated the
 * name/bio/avatar and was unreadable in the source. This module parses the
 * container form and renders the same `.profile-card` markup from
 * `data/profile.yml`:
 *
 *   :::profile site
 *   :::
 *
 *   :::profile
 *   id: site
 *   role: Maintainer
 *   links:
 *     - label: Blog
 *       href: https://example.com
 *   :::
 *
 * The inline YAML body is optional and only overrides the fields it mentions;
 * everything else comes from the referenced profile (name/bio/avatar/links),
 * localized through `profiles.<id>.i18n.<locale>` when present.
 *
 * Kept dependency-free: the YAML parser and URL resolver are injected, so the
 * SSG renderer and the CMS preview share one implementation without pulling
 * `yaml` into this package.
 */

export interface ProfileCardLink {
  label: string
  href: string
}

export interface ProfileCardSpec {
  id?: string
  name?: string
  role?: string
  bio?: string
  avatar?: string
  loc?: string
  links: ProfileCardLink[]
}

export interface ProfileCardRenderOptions {
  profiles: Record<string, any>
  locale?: string
  /** Resolve relative / asset:// / post:// URLs (markdown-it's normalizeLink). */
  resolveUrl?: (url: string) => string
}

export interface ProfileCardEnv {
  profiles: () => Record<string, any>
  parseYaml: (source: string) => unknown
  locale?: () => string
  resolveUrl?: (url: string) => string
}

const SAFE_SCHEME = /^(?:https?:|mailto:|tel:|sms:|asset:|post:|page:)/i
const HAS_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

function text(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  const value2 = String(value).trim()
  return value2 || undefined
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Resolve and reject unsafe schemes (`javascript:`, …); empty when unusable. */
function safeUrl(raw: string | undefined, resolve?: (url: string) => string): string {
  const url = String(raw || '').trim()
  if (!url) return ''
  if (HAS_SCHEME.test(url) && !SAFE_SCHEME.test(url)) return ''
  const resolved = resolve ? resolve(url) : url
  return resolved ? String(resolved) : ''
}

function localizedText(profile: Record<string, any>, locale?: string): Record<string, any> {
  const i18n = profile.i18n
  if (!i18n || typeof i18n !== 'object' || !locale) return {}
  if (i18n[locale] && typeof i18n[locale] === 'object') return i18n[locale]
  const base = String(locale).split('-')[0].toLowerCase()
  for (const key of Object.keys(i18n)) {
    if (String(key).split('-')[0].toLowerCase() === base && i18n[key] && typeof i18n[key] === 'object') {
      return i18n[key]
    }
  }
  return {}
}

/** Links derived from the profile: `link` plus `accounts` that carry a URL. */
function profileLinks(profile: Record<string, any>): ProfileCardLink[] {
  const links: ProfileCardLink[] = []
  const link = text(profile.link)
  if (link) links.push({ label: 'Website', href: link })
  const accounts = Array.isArray(profile.accounts) ? profile.accounts : []
  for (const account of accounts) {
    if (!account || typeof account !== 'object') continue
    const href = text(account.url)
    if (!href) continue
    const label = [text(account.platform), text(account.handle)].filter(Boolean).join(' · ') || href
    links.push({ label, href })
  }
  return links
}

/**
 * Normalize a parsed YAML body + the container's positional id.
 * Empty values are dropped so they fall back to the referenced profile.
 */
export function normalizeProfileCardSpec(raw: Record<string, any> = {}, fallbackId?: string): ProfileCardSpec {
  const links = Array.isArray(raw.links)
    ? raw.links
        .map((item: any) => ({
          label: text(item?.label) || '',
          href: text(item?.href ?? item?.url) || '',
        }))
        .filter((item: ProfileCardLink) => item.href)
    : []
  return {
    id: text(raw.id) || text(fallbackId),
    name: text(raw.name),
    role: text(raw.role),
    bio: text(raw.bio),
    avatar: text(raw.avatar),
    loc: text(raw.loc),
    links,
  }
}

/** Render the `.profile-card` markup shared by the SSG and the CMS preview. */
export function renderProfileCard(spec: ProfileCardSpec, options: ProfileCardRenderOptions): string {
  const id = spec.id || 'site'
  const profiles = options.profiles || {}
  const profile = (profiles[id] && typeof profiles[id] === 'object' ? profiles[id] : {}) as Record<string, any>
  const localized = localizedText(profile, options.locale)

  const name = spec.name || text(localized.name) || text(profile.name) || id
  const role = spec.role || ''
  const bio = spec.bio || text(localized.bio) || text(profile.bio) || ''
  const location = spec.loc || text(profile.loc) || ''
  const avatar = safeUrl(spec.avatar || text(profile.avatar), options.resolveUrl)
  const links = spec.links.length ? spec.links : profileLinks(profile)
  const resolvedLinks = links
    .map((link) => ({
      label: link.label || link.href,
      href: safeUrl(link.href, options.resolveUrl),
    }))
    .filter((link) => link.href)

  const avatarHtml = avatar
    ? `<div class="profile-card__avatar"><img src="${escapeHtml(avatar)}" alt="${escapeHtml(name)}" width="72" height="72" sizes="72px" loading="lazy" decoding="async" /></div>`
    : ''
  const roleHtml = role ? `<div class="profile-card__role">${escapeHtml(role)}</div>` : ''
  const locHtml = location ? `<div class="profile-card__role profile-card__loc">${escapeHtml(location)}</div>` : ''
  const bioHtml = bio ? `<p class="profile-card__bio">${escapeHtml(bio)}</p>` : ''
  const linksHtml = resolvedLinks.length
    ? `<div class="profile-card__links">${resolvedLinks
        .map(
          (link) =>
            `<a class="profile-card__link" href="${escapeHtml(link.href)}" rel="noopener">${escapeHtml(link.label)}</a>`,
        )
        .join('')}</div>`
    : ''

  return [
    '<div class="profile-card">',
    '  <div class="profile-card__header">',
    avatarHtml ? `    ${avatarHtml}` : '',
    '    <div class="profile-card__identity">',
    `      <div class="profile-card__name">${escapeHtml(name)}</div>`,
    roleHtml ? `      ${roleHtml}` : '',
    locHtml ? `      ${locHtml}` : '',
    '    </div>',
    '  </div>',
    bioHtml ? `  ${bioHtml}` : '',
    linksHtml ? `  ${linksHtml}` : '',
    '</div>',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Install the `:::profile` block rule into a markdown-it instance.
 *
 * The rule runs before `fence` (and after `code`), consumes the whole container
 * and emits one `html_block`, so the card never reaches the fenced-code
 * renderer. A missing closing `:::` leaves the text alone.
 */
export function installProfileCard(md: any, env: ProfileCardEnv): void {
  md.block.ruler.before(
    'fence',
    'chronicle_profile_card',
    (state: any, startLine: number, endLine: number, silent: boolean): boolean => {
      const start = state.bMarks[startLine] + state.tShift[startLine]
      const max = state.eMarks[startLine]
      const opening = state.src.slice(start, max)
      if (!opening.startsWith(':::') || opening.startsWith('::::')) return false

      const match = /^profile(?:\s+(.*))?$/.exec(opening.slice(3).trim())
      if (!match) return false

      let nextLine = startLine + 1
      for (; nextLine < endLine; nextLine++) {
        const lineStart = state.bMarks[nextLine] + state.tShift[nextLine]
        const lineEnd = state.eMarks[nextLine]
        if (state.src.slice(lineStart, lineEnd).trim() === ':::') break
      }
      if (nextLine >= endLine) return false
      if (silent) return true

      const body = state.getLines(startLine + 1, nextLine, state.blkIndent, false)
      let data: Record<string, any> = {}
      if (body.trim()) {
        try {
          const parsed = env.parseYaml(body)
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, any>
        } catch {
          // Malformed overrides must not break the page: keep the referenced profile.
        }
      }

      const id = (match[1] || '').trim().split(/\s+/)[0]
      const spec = normalizeProfileCardSpec({ ...data, ...(id ? { id } : {}) })
      const html = renderProfileCard(spec, {
        profiles: env.profiles(),
        locale: env.locale?.(),
        resolveUrl: env.resolveUrl,
      })

      const token = state.push('html_block', '', 0)
      token.block = true
      token.content = `${html}\n`
      token.map = [startLine, nextLine + 1]
      state.line = nextLine + 1
      return true
    },
    { alt: [] },
  )
}
