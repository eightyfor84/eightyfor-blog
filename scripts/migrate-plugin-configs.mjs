import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

const root = process.cwd()
const dataDir = path.join(root, 'data')
const siteFile = path.join(dataDir, 'site.yml')
const site = YAML.parse(fs.readFileSync(siteFile, 'utf8')) || {}
const friends = fs.existsSync(path.join(dataDir, 'friends.yml'))
  ? YAML.parse(fs.readFileSync(path.join(dataDir, 'friends.yml'), 'utf8')) || {}
  : {}
const collections = fs.existsSync(path.join(dataDir, 'collections.yml'))
  ? YAML.parse(fs.readFileSync(path.join(dataDir, 'collections.yml'), 'utf8')) || {}
  : {}

function writePlugin(key, config, content) {
  const dir = path.join(dataDir, 'plugins', key)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'config.yml'), YAML.stringify(config, { lineWidth: -1 }))
  if (content) fs.writeFileSync(path.join(dir, 'content.yml'), YAML.stringify(content, { lineWidth: -1 }))
  delete site[key]
}

writePlugin('search', {
  enabled: site.search?.enabled !== false,
  search: {
    searchSuggestions: site.search?.searchSuggestions ?? true,
    globalSearch: site.search?.globalSearch ?? true,
    fullTextSearch: site.search?.fullTextSearch ?? true,
  },
})
writePlugin('ai-enhance', {
  enabled: site['ai-enhance']?.enabled === true,
  summary: site['ai-enhance']?.summary ?? true,
})
writePlugin('comments', {
  enabled: site.comments?.enabled !== false,
  comments: {
    comments: site.comments?.comments ?? true,
    backend: site.comments?.backend ?? '',
    walineServerUrl: site.comments?.walineServerUrl ?? '',
    attitude: site.comments?.attitude ?? true,
    showGeoAddress: site.comments?.showGeoAddress ?? true,
    imageUploadEnabled: site.comments?.imageUploadEnabled ?? false,
    imageUploadEndpoint: site.comments?.imageUploadEndpoint ?? '',
    imageUploadToken: site.comments?.imageUploadToken ?? '',
  },
})
const reading = { ...(site['reading-experience'] || {}) }
delete reading.enabled
const readingToc = reading.toc
if (readingToc && typeof readingToc === 'object') {
  site.post = { ...(site.post || {}), toc: { ...(site.post?.toc || {}), ...readingToc } }
  delete reading.toc
}
writePlugin('reading-experience', {
  enabled: site['reading-experience']?.enabled !== false,
  'reading-experience': reading,
})
writePlugin('friends', {
  enabled: site.friends?.enabled !== false,
  friendsGlobalStyle: friends.globalStyle ?? 'left-sm',
}, {
  cards: Array.isArray(friends.cards) ? friends.cards : [],
})
writePlugin('collections', {
  enabled: site.collections?.enabled !== false,
  post: collections.post && typeof collections.post === 'object' ? collections.post : {},
}, {
  collections: Array.isArray(collections.collections) ? collections.collections : [],
})
writePlugin('magazine', {
  enabled: site.magazine?.enabled !== false,
  covers: site.magazine?.covers ?? true,
})
writePlugin('slides', {
  enabled: site.slides?.enabled !== false,
  slideshow: {},
})

fs.writeFileSync(siteFile, YAML.stringify(site, { lineWidth: -1 }))
console.log('migrated plugin configs')
