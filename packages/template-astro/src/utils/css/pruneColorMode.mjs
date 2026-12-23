/**
 * Build-time color-scheme CSS pruning.
 *
 * When `appearance.lockColorScheme` fixes the site to a static light/dark
 * scheme, the opposite mode is unreachable. This transform removes the
 * unreachable selectors and `prefers-color-scheme` branches, promotes the
 * active system-preference branch so media-only rules still apply, and drops
 * dark base token declarations that the light theme overrides.
 *
 * Kept dependency-light: PostCSS AST + selector parser only.
 */
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

const COLOR_MEDIA_RE = /^\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)$/i

function colorMediaMode(params) {
  const match = String(params || '').trim().match(COLOR_MEDIA_RE)
  return match ? match[1].toLowerCase() : null
}

function attributeValue(attribute) {
  return String(attribute.value || '').trim().replace(/^["']|["']$/g, '').toLowerCase()
}

function hasThemeAttribute(selectorNode, theme, negated) {
  let found = false
  selectorNode.walkAttributes((attribute) => {
    if (attribute.attribute.toLowerCase() !== 'data-theme') return
    if (attributeValue(attribute) !== theme) return
    let insideNot = false
    let parent = attribute.parent
    while (parent) {
      if (parent.type === 'pseudo' && parent.value.toLowerCase() === ':not') {
        insideNot = true
        break
      }
      parent = parent.parent
    }
    if (insideNot === negated) found = true
  })
  return found
}

function parseSelector(selector) {
  return selectorParser().astSync(selector)
}

function isRootSelector(selectorNode) {
  return selectorNode.nodes.some((node) => node.type === 'combinator')
    ? false
    : selectorNode.nodes[0]?.type === 'pseudo'
      && selectorNode.nodes[0].value.toLowerCase() === ':root'
}

function isLightRootSelector(selectorNode) {
  return isRootSelector(selectorNode)
    && (hasThemeAttribute(selectorNode, 'light', false) || hasThemeAttribute(selectorNode, 'dark', true))
}

function isBareRootSelector(selectorNode) {
  return isRootSelector(selectorNode)
    && !hasThemeAttribute(selectorNode, 'light', false)
    && !hasThemeAttribute(selectorNode, 'dark', false)
    && !hasThemeAttribute(selectorNode, 'light', true)
    && !hasThemeAttribute(selectorNode, 'dark', true)
}

function isInsideKeyframes(rule) {
  let parent = rule.parent
  while (parent) {
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return true
    parent = parent.parent
  }
  return false
}

function walkRules(root, callback) {
  root.walkRules((rule) => {
    if (isInsideKeyframes(rule)) return
    callback(rule)
  })
}

function pruneSelectors(root, active) {
  const inactive = active === 'light' ? 'dark' : 'light'
  walkRules(root, (rule) => {
    let parsed
    try {
      parsed = parseSelector(rule.selector)
    } catch {
      return
    }
    const kept = parsed.nodes.filter((selectorNode) => {
      if (hasThemeAttribute(selectorNode, inactive, false)) return false
      // A static lock always carries data-theme, so selectors that explicitly
      // exclude the active theme can never match.
      if (hasThemeAttribute(selectorNode, active, true)) return false
      return true
    })
    if (kept.length === 0) {
      rule.remove()
      return
    }
    if (kept.length !== parsed.nodes.length) {
      rule.selector = kept.map((node) => node.toString()).join(', ')
    }
  })
}

function removeDarkBaseDeclarations(root) {
  const lightProps = new Set()
  walkRules(root, (rule) => {
    let parsed
    try {
      parsed = parseSelector(rule.selector)
    } catch {
      return
    }
    if (!parsed.nodes.some(isLightRootSelector)) return
    for (const child of rule.nodes || []) {
      if (child.type === 'decl') lightProps.add(child.prop)
    }
  })
  walkRules(root, (rule) => {
    let parsed
    try {
      parsed = parseSelector(rule.selector)
    } catch {
      return
    }
    if (!parsed.nodes.length || !parsed.nodes.every(isBareRootSelector)) return
    for (const child of [...(rule.nodes || [])]) {
      if (child.type !== 'decl') continue
      // `color-scheme: dark` is the dark fallback for `<select>`/scrollbars
      // even in a sheet that has no light override (the shared critical base).
      if (lightProps.has(child.prop) || (child.prop === 'color-scheme' && /^dark$/i.test(child.value.trim()))) {
        child.remove()
      }
    }
    if (!(rule.nodes || []).some((node) => node.type === 'decl')) rule.remove()
  })
}

function unwrapColorMedia(container, active) {
  for (const node of [...(container.nodes || [])]) {
    if (node.type === 'atrule' && node.name.toLowerCase() === 'media') {
      const mode = colorMediaMode(node.params)
      if (mode) {
        if (mode !== active) {
          node.remove()
          continue
        }
        const children = node.nodes ? [...node.nodes] : []
        node.replaceWith(...children)
        for (const child of children) unwrapColorMediaNode(child, active)
        continue
      }
    }
    if (node.nodes) unwrapColorMedia(node, active)
  }
}

function unwrapColorMediaNode(node, active) {
  if (node.type === 'atrule' && node.name.toLowerCase() === 'media') {
    const mode = colorMediaMode(node.params)
    if (mode) {
      if (mode !== active) {
        node.remove()
        return
      }
      const children = node.nodes ? [...node.nodes] : []
      node.replaceWith(...children)
      for (const child of children) unwrapColorMediaNode(child, active)
      return
    }
  }
  if (node.nodes) unwrapColorMedia(node, active)
}

function cleanupEmptyAtRules(root) {
  root.walkAtRules((atRule) => {
    if ((atRule.name.toLowerCase() === 'media' || atRule.name.toLowerCase() === 'supports')
      && Array.isArray(atRule.nodes) && atRule.nodes.length === 0) {
      atRule.remove()
    }
  })
}

function stripOppositeColorScheme(root, active) {
  const opposite = active === 'light' ? 'dark' : 'light'
  root.walkDecls('color-scheme', (decl) => {
    if (decl.value.trim().toLowerCase() === opposite) decl.remove()
  })
}

/**
 * @param {string} css
 * @param {'light' | 'dark' | null | undefined} active
 * @returns {string}
 */
export function pruneColorModeCss(css, active) {
  if (!active || (active !== 'light' && active !== 'dark')) return css
  let root
  try {
    root = postcss.parse(css)
  } catch {
    return css
  }
  unwrapColorMedia(root, active)
  if (active === 'light') removeDarkBaseDeclarations(root)
  pruneSelectors(root, active)
  stripOppositeColorScheme(root, active)
  cleanupEmptyAtRules(root)
  return root.toString()
}
