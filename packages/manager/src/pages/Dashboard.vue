<script setup lang="ts">
import { readDir } from '../data/dataAccess'
import { readPostIndex } from '../data/postIndex'
import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { syncSettings } from '../composables/settingsApi'
import { usePreviewStatus } from '../composables/usePreviewStatus'
import { useGalleryStatus } from '../composables/useGalleryStatus'
import { triggerBuild } from '../composables/useAstroBuild'
import { ShellIcons } from '../utils/shellIcons'
import { Icons } from '../utils/icons'
import { readRecentSettings, type RecentSetting } from '../utils/recentSettings'
import { buildTagCloud, type TagCloudWord } from '../utils/tagCloudLayout'
import { pickGreetingLine, resolveHomeGreetingPeriod } from '../utils/homeGreeting'
import TemplateUpdateCard from '../components/TemplateUpdateCard.vue'

const writeArt = new URL('../assets/dashboard/write.svg', import.meta.url).href
const appearanceArt = new URL('../assets/dashboard/appearance.svg', import.meta.url).href
const previewArt = new URL('../assets/dashboard/preview.svg', import.meta.url).href

type PostRecord = {
  id: string
  title?: string
  date?: string
  updatedAt?: string
  status?: string
  tags?: string[]
  featured?: boolean
  summary?: string
  type?: string
}

type StorageData = {
  total: number
  categories: Record<string, number>
  labels: Record<string, string>
}

type HomeSlide = {
  id: string
  image: string
  title: string
  text: string
  eyebrow: string
  route?: string
}

type QuickAction = {
  id: 'write' | 'manage' | 'preview' | 'appearance' | 'files' | 'gallery'
  icon: string
  label: string
  hint: string
}

const { t, tm, locale } = useI18n()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const posts = ref<PostRecord[]>([])
const totalUploads = ref(0)
const storageData = ref<StorageData>({ total: 0, categories: {}, labels: {} })
const assetSlides = ref<HomeSlide[]>([])
const brokenSlides = ref<string[]>([])
const slideIndex = ref(0)
const carouselPaused = ref(false)
const previewBusy = ref(false)
const previewError = ref('')
const {
  port: previewPort,
  running: previewRunning,
  previewUrl,
  invalid: previewInvalid,
  building: previewServerBuilding,
  refreshPreviewStatus,
} = usePreviewStatus()
const previewBuilding = computed(() => previewBusy.value || previewServerBuilding.value)
const previewInvalidStatus = computed(() => !previewBuilding.value && previewInvalid.value)
const previewReady = computed(() => !previewBuilding.value && previewRunning.value && Boolean(previewUrl.value))
const previewPlayIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8v14.4a1 1 0 0 0 1.54.84l10.9-7.2a1 1 0 0 0 0-1.68L8.54 3.96A1 1 0 0 0 7 4.8Z"></path></svg>'
const galleryError = ref('')
const {
  running: galleryRunning,
  starting: galleryStarting,
  port: galleryPort,
  url: galleryUrl,
  invalid: galleryInvalid,
  startGalleryServer,
  stopGalleryServer,
} = useGalleryStatus()
const galleryReady = computed(() => !galleryStarting.value && galleryRunning.value && Boolean(galleryUrl.value))
const galleryInvalidStatus = computed(() => !galleryStarting.value && galleryInvalid.value)
const recentSettings = ref<RecentSetting[]>([])
const tagTooltip = ref<{ word: TagCloudWord; x: number; y: number } | null>(null)
const currentTime = ref(new Date())
const greetingSubtitle = ref('')
let carouselTimer: number | undefined
let greetingTimer: number | undefined
let reducedMotion = false

function getGreetingPool(): string[] {
  const messages = tm('dashboard.greetingPool') as unknown
  return Array.isArray(messages) ? messages.filter((line): line is string => typeof line === 'string') : []
}

function refreshGreetingSubtitle() {
  const fallback = String(t('dashboard.homeSubtitle') || '')
  greetingSubtitle.value = pickGreetingLine(getGreetingPool()) || fallback
}

const greetingPeriod = computed(() => resolveHomeGreetingPeriod(currentTime.value.getHours()))
const greetingTitle = computed(() => {
  const key = `dashboard.timeGreeting.${greetingPeriod.value}`
  const translated = t(key)
  return translated && translated !== key ? String(translated) : String(t('dashboard.greeting'))
})

watch(locale, refreshGreetingSubtitle)
refreshGreetingSubtitle()

function formatBytes(bytes: number) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

function formatDate(value?: string) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString()
}

function editPost(postId: string) {
  router.push(`/editor?id=${postId}`)
}

async function fetchStorage() {
  try {
    const isElec = typeof window !== 'undefined' && !!(window as any).chronicleElectron?.isElectron
    if (isElec) {
      const stats = await (window as any).chronicleElectron.invoke('fs:getStorageStats')
      if (stats && typeof stats === 'object') return stats
    } else {
      const resp = await fetch('/api/storage')
      if (resp.ok) return resp.json()
    }
  } catch (_) { /* the home page still works without storage stats */ }
  return { total: 0, categories: {}, labels: {} }
}

function refreshRecentSettings() {
  recentSettings.value = readRecentSettings()
}

function staticSlides(): HomeSlide[] {
  return [
    {
      id: 'static-write',
      image: writeArt,
      eyebrow: 'Chronicle',
      title: t('dashboard.slideWriteTitle'),
      text: t('dashboard.slideWriteText'),
      route: '/editor',
    },
    {
      id: 'static-appearance',
      image: appearanceArt,
      eyebrow: 'Chronicle',
      title: t('dashboard.slideStyleTitle'),
      text: t('dashboard.slideStyleText'),
      route: '/settings/appearance',
    },
    {
      id: 'static-preview',
      image: previewArt,
      eyebrow: 'Chronicle',
      title: t('dashboard.slidePublishTitle'),
      text: t('dashboard.slidePublishText'),
      route: '/settings/system-git',
    },
  ]
}

const fallbackSlides = computed(staticSlides)
const heroSlides = computed(() => [...assetSlides.value, ...fallbackSlides.value].filter((slide) => !brokenSlides.value.includes(slide.id)))
const currentSlide = computed(() => heroSlides.value[slideIndex.value] || heroSlides.value[0])
const recentSettingCards = computed(() => {
  if (recentSettings.value.length) {
    return recentSettings.value.map((entry) => ({ path: entry.path, label: settingLabel(entry), recent: true }))
  }
  return [
    { path: '/settings/appearance', label: t('settings.appearance'), recent: false },
    { path: '/settings/homepage', label: t('settings.home'), recent: false },
    { path: '/settings/system-git', label: t('settings.git'), recent: false },
    { path: '/settings/plugins', label: t('settings.plugins'), recent: false },
  ]
})

function settingLabel(entry: RecentSetting): string {
  if (entry.titleKey) {
    const translated = t(entry.titleKey)
    if (translated && translated !== entry.titleKey) return String(translated)
  }
  if (entry.title) return entry.title
  return entry.path.split('/').filter(Boolean).pop()?.replace(/-/g, ' ') || entry.path
}

const quickActions = computed<QuickAction[]>(() => [
  {
    id: 'write',
    icon: Icons.document,
    label: t('dashboard.newArticle'),
    hint: t('dashboard.newArticleHint'),
  },
  {
    id: 'manage',
    icon: ShellIcons.edit,
    label: t('dashboard.managePosts'),
    hint: t('dashboard.managePostsHint'),
  },
  {
    id: 'preview',
    icon: previewPlayIcon,
    label: previewBuilding.value
      ? t('dashboard.previewStarting')
      : previewReady.value
        ? t('dashboard.previewOpen')
        : t('dashboard.previewServer'),
    hint: previewBuilding.value || previewReady.value ? '' : t('dashboard.previewIdleHint'),
  },
  {
    id: 'appearance',
    icon: ShellIcons.palette,
    label: t('dashboard.appearance'),
    hint: t('dashboard.appearanceHint'),
  },
  {
    id: 'files',
    icon: ShellIcons.folder,
    label: t('dashboard.files'),
    hint: t('dashboard.filesHint'),
  },
  {
    id: 'gallery',
    icon: ShellIcons.link,
    label: galleryStarting.value
      ? t('dashboard.galleryStarting')
      : galleryReady.value
        ? t('dashboard.galleryOpen')
        : t('dashboard.galleryStart'),
    hint: galleryStarting.value || galleryReady.value ? '' : t('dashboard.galleryHint'),
  },
])

function advance(direction: number) {
  if (heroSlides.value.length < 2) return
  slideIndex.value = (slideIndex.value + direction + heroSlides.value.length) % heroSlides.value.length
}

function openSlide(slide: HomeSlide) {
  if (!slide.route) return
  router.push(slide.route)
}

function markBrokenSlide(id: string) {
  if (brokenSlides.value.includes(id)) return
  brokenSlides.value = [...brokenSlides.value, id]
}

async function openGallery() {
  if (galleryStarting.value) return
  if (galleryReady.value && galleryUrl.value) {
    window.open(galleryUrl.value, '_blank', 'noopener')
    return
  }
  galleryError.value = ''
  try {
    await startGalleryServer()
  } catch (err: any) {
    galleryError.value = err?.message || t('dashboard.galleryFailed')
  }
}

async function stopGalleryAction() {
  try {
    await stopGalleryServer()
    galleryError.value = ''
  } catch (err: any) {
    galleryError.value = err?.message || t('dashboard.galleryFailed')
  }
}

function showTagTooltip(word: TagCloudWord, event: Event) {
  const rect = (event.currentTarget as Element | null)?.getBoundingClientRect()
  const pointer = event as MouseEvent
  const fromPointer = 'clientX' in event && (pointer.clientX !== 0 || pointer.clientY !== 0)
  tagTooltip.value = {
    word,
    x: fromPointer ? pointer.clientX : rect ? rect.left + rect.width / 2 : 0,
    y: fromPointer ? pointer.clientY : rect ? rect.top : 0,
  }
}

function hideTagTooltip() {
  tagTooltip.value = null
}

async function startPreviewServer() {
  if (previewBuilding.value) return
  if (previewRunning.value && previewUrl.value) {
    window.open(previewUrl.value, '_blank', 'noopener')
    return
  }
  previewBusy.value = true
  previewError.value = ''
  try {
    // Always run the real build pipeline through the notification-center helper.
    // It starts/listens on the configured preview port, but never opens a tab.
    const result = await triggerBuild({
      source: t('notification.source.localPreview') as string,
      reason: 'preview',
      preview: true,
      t: (key: string) => String(t(key)),
    })
    if (!result) {
      await refreshPreviewStatus()
      return
    }
    if (!result.previewUrl) throw new Error(t('dashboard.previewFailed'))
    await refreshPreviewStatus()
    if (!previewRunning.value || !previewUrl.value) throw new Error(t('dashboard.previewFailed'))
    previewError.value = ''
  } catch (err: any) {
    previewError.value = err?.message || t('dashboard.previewFailed')
    void refreshPreviewStatus()
  } finally {
    previewBusy.value = false
  }
}

async function stopPreview() {
  try { await fetch('/api/preview/stop', { method: 'POST' }) } catch (_) { /* server may already be gone */ }
  await refreshPreviewStatus()
  previewError.value = ''
}

function runQuickAction(action: QuickAction) {
  switch (action.id) {
    case 'write':
      router.push('/editor')
      break
    case 'manage':
      router.push('/manage')
      break
    case 'appearance':
      router.push('/settings/appearance')
      break
    case 'files':
      router.push('/files')
      break
    case 'gallery':
      void openGallery()
      break
    case 'preview':
      void startPreviewServer()
      break
  }
}

const postStats = computed(() => {
  const allPosts = posts.value || []
  return {
    total: allPosts.length,
    published: allPosts.filter((item) => item.status === 'published').length,
    drafts: allPosts.filter((item) => item.status === 'draft').length,
    featured: allPosts.filter((item) => item.featured || (Array.isArray(item.tags) && item.tags.some((tag) => tag === 'featured'))).length,
  }
})

const spaceCards = computed(() => {
  const c = storageData.value.categories
  const l = storageData.value.labels
  return Object.entries(c).filter(([, v]) => v > 0).map(([key, value]) => ({ key, label: l[key] || key, value }))
})

const spaceSegments = computed(() => {
  const total = storageData.value.total
  const c = storageData.value.categories
  const l = storageData.value.labels
  return Object.entries(c).filter(([, v]) => v > 0).map(([key, value]) => ({
    key,
    label: l[key] || key,
    bytes: value,
    percent: total > 0 ? (value / total) * 100 : 0,
  }))
})

function segmentWidthStyle(percent: number) {
  if (!Number.isFinite(percent) || percent <= 0) return '0px'
  return `max(1px, ${percent}%)`
}

const recentPosts = computed(() => {
  const sorted = (posts.value || []).slice().sort((a, b) => {
    const ta = new Date(a.updatedAt || a.date || '').getTime() || 0
    const tb = new Date(b.updatedAt || b.date || '').getTime() || 0
    return tb - ta
  })
  return sorted.slice(0, 4)
})

const tagCloudWords = computed(() => {
  const map = new Map<string, number>()
  for (const post of posts.value || []) {
    const tags = Array.isArray(post.tags) ? post.tags : []
    for (const rawTag of tags) {
      const tag = String(rawTag || '').trim()
      if (!tag) continue
      map.set(tag, (map.get(tag) || 0) + 1)
    }
  }
  return buildTagCloud(Array.from(map.entries()).map(([name, count]) => ({ name, count })))
})

watch(() => heroSlides.value.length, (length) => {
  if (length === 0) slideIndex.value = 0
  else if (slideIndex.value >= length) slideIndex.value = 0
})

onMounted(() => {
  refreshRecentSettings()
  if (typeof window !== 'undefined') {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    currentTime.value = new Date()
    greetingTimer = window.setInterval(() => { currentTime.value = new Date() }, 60000)
    if (!reducedMotion) {
      carouselTimer = window.setInterval(() => {
        if (!carouselPaused.value && !document.hidden) advance(1)
      }, 5200)
    }
  }

  void (async () => {
    try {
      const [idx, files] = await Promise.all([
        readPostIndex(),
        readDir('data/assets').catch(() => [] as string[]),
      ])
      posts.value = Object.entries(idx).map(([id, entry]: [string, any]) => ({ id, ...entry }))
      totalUploads.value = files.length
      assetSlides.value = files
        .filter((name) => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name))
        .slice(0, 5)
        .map((name) => {
          let decoded = name
          try { decoded = decodeURIComponent(name) } catch (_) { /* keep raw */ }
          return {
            id: `asset-${name}`,
            image: `/data/assets/${name.split('/').map(encodeURIComponent).join('/')}`,
            eyebrow: t('dashboard.carouselAsset'),
            title: decoded.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
            text: '',
            route: '/files',
          }
        })
      storageData.value = await fetchStorage() as StorageData
      try { await syncSettings() } catch (_) { /* home data is already available */ }
    } catch (err) {
      error.value = t('dashboard.loadFailed')
    } finally {
      loading.value = false
    }
  })()
})

onActivated(() => {
  refreshRecentSettings()
  void refreshPreviewStatus()
})
onBeforeUnmount(() => {
  if (carouselTimer) window.clearInterval(carouselTimer)
  if (greetingTimer) window.clearInterval(greetingTimer)
})
</script>

<template>
  <div class="page-dashboard">
    <header class="home-header">
      <div class="home-header__copy">
        <h1 class="home-title">{{ greetingTitle }}</h1>
        <p class="home-subtitle">{{ greetingSubtitle }}</p>
      </div>
    </header>

    <div v-if="loading" class="state-card">{{ t('dashboard.loading') }}</div>
    <div v-else-if="error" class="state-card error">{{ error }}</div>
    <template v-else>
      <section class="home-hero">
        <article class="home-carousel" aria-roledescription="carousel" :aria-label="t('dashboard.carouselLabel')"
          @mouseenter="carouselPaused = true" @mouseleave="carouselPaused = false"
          @focusin="carouselPaused = true" @focusout="carouselPaused = false">
          <Transition name="home-slide-fade" mode="out-in">
            <button v-if="currentSlide" :key="currentSlide.id" type="button" class="home-slide" @click="openSlide(currentSlide)">
              <img class="home-slide__img" :src="currentSlide.image" :alt="currentSlide.title" @error="markBrokenSlide(currentSlide.id)" />
              <span class="home-slide__shade"></span>
              <span class="home-slide__copy">
                <span class="home-slide__eyebrow">{{ currentSlide.eyebrow }}</span>
                <strong class="home-slide__title">{{ currentSlide.title }}</strong>
                <span v-if="currentSlide.text" class="home-slide__text">{{ currentSlide.text }}</span>
                <span class="home-slide__cta">{{ t('dashboard.carouselOpen') }} <span aria-hidden="true">↗</span></span>
              </span>
            </button>
          </Transition>
          <button type="button" class="home-carousel__arrow home-carousel__arrow--prev" :aria-label="t('dashboard.carouselPrev')" @click="advance(-1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <button type="button" class="home-carousel__arrow home-carousel__arrow--next" :aria-label="t('dashboard.carouselNext')" @click="advance(1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
          <div class="home-carousel__dots" role="tablist" :aria-label="t('dashboard.carouselLabel')">
            <button v-for="(slide, index) in heroSlides" :key="slide.id" type="button" class="home-carousel__dot"
              :class="{ 'is-active': index === slideIndex }" :aria-label="t('dashboard.carouselSlide', { number: index + 1 })"
              :aria-current="index === slideIndex ? 'true' : undefined" @click="slideIndex = index"></button>
          </div>
        </article>

        <article class="home-panel home-quick">
          <div class="home-panel__head">
              <h3>{{ t('dashboard.quickActions') }}</h3>
          </div>
          <div class="home-quick__grid">
            <div v-for="action in quickActions" :key="action.id" class="home-quick__cell"
              :class="[`is-${action.id}`, { 'is-preview-ready': action.id === 'preview' && previewReady, 'is-gallery-ready': action.id === 'gallery' && galleryReady }]">
              <button type="button" class="home-quick__item"
                :class="[`is-${action.id}`, { 'is-busy': (action.id === 'preview' && previewBuilding) || (action.id === 'gallery' && galleryStarting), 'is-ready': (action.id === 'preview' && previewReady) || (action.id === 'gallery' && galleryReady) }]"
                :disabled="(action.id === 'preview' && previewBuilding) || (action.id === 'gallery' && galleryStarting)" @click="runQuickAction(action)">
                <span class="home-quick__icon" v-html="action.icon"></span>
                <span class="home-quick__copy">
                  <strong>{{ action.label }}</strong>
                  <small v-if="action.id === 'preview' && previewReady && previewPort" class="home-quick__preview-meta">
                    <span>{{ t('dashboard.previewListeningPrefix') }}</span><b class="home-quick__port">{{ previewPort }}</b><span>{{ t('dashboard.previewListeningSuffix') }}</span>
                  </small>
                  <small v-else-if="action.id === 'gallery' && galleryReady && galleryPort" class="home-quick__preview-meta">
                    <span>{{ t('dashboard.galleryListeningPrefix') }}</span><b class="home-quick__port">{{ galleryPort }}</b><span>{{ t('dashboard.galleryListeningSuffix') }}</span>
                  </small>
                  <small v-else-if="action.hint">{{ action.hint }}</small>
                </span>
                <span v-if="!((action.id === 'preview' && previewReady) || (action.id === 'gallery' && galleryReady))" class="home-quick__arrow" aria-hidden="true">{{ action.id === 'gallery' ? '↗' : '→' }}</span>
              </button>
              <button v-if="action.id === 'preview' && previewReady" type="button" class="home-quick__stop"
                :title="t('dashboard.stopPreview')" :aria-label="t('dashboard.stopPreview')" @click.stop="stopPreview">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5"></rect></svg>
              </button>
              <button v-if="action.id === 'gallery' && galleryReady" type="button" class="home-quick__stop"
                :title="t('dashboard.stopGallery')" :aria-label="t('dashboard.stopGallery')" @click.stop="stopGalleryAction">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5"></rect></svg>
              </button>
            </div>
          </div>
          <p v-if="previewError || previewInvalidStatus" class="home-quick__error">{{ previewError || t('dashboard.previewInvalid') }}</p>
          <p v-if="galleryError || galleryInvalidStatus" class="home-quick__error">{{ galleryError || t('dashboard.galleryInvalid') }}</p>
        </article>
      </section>

      <section class="home-insights">
        <article class="home-panel home-recent-settings">
          <div class="home-panel__head">
            <div>
              <h3>{{ recentSettings.length ? t('dashboard.recentSettings') : t('dashboard.suggestedSettings') }}</h3>
            </div>
            <button type="button" class="home-text-link" @click="router.push('/settings')">{{ t('dashboard.allSettings') }} →</button>
          </div>
          <div class="home-setting-links">
            <button v-for="item in recentSettingCards" :key="item.path" type="button" class="home-setting-link" @click="router.push(item.path)">
              <span class="home-setting-link__mark" aria-hidden="true"></span>
              <span>{{ item.label }}</span>
              <span class="home-setting-link__arrow" aria-hidden="true">→</span>
            </button>
          </div>
          <button v-if="!recentSettings.length" type="button" class="home-setting-link home-setting-link--all" @click="router.push('/settings')">
            {{ t('dashboard.allSettings') }} <span aria-hidden="true">↗</span>
          </button>
        </article>

        <article class="home-panel home-storage">
          <div class="home-panel__head">
            <div>
              <h3>{{ t('dashboard.spaceUsage') }}</h3>
            </div>
            <span class="home-storage__total">{{ formatBytes(storageData.total) }}</span>
          </div>
          <div class="home-storage__body">
            <div class="home-storage__bar" role="img" :aria-label="t('dashboard.spaceUsage')">
              <span v-for="segment in spaceSegments" :key="segment.key" class="home-storage__segment"
                :class="`seg-${segment.key}`" :style="{ width: segmentWidthStyle(segment.percent) }"></span>
            </div>
            <div class="home-storage__legend">
              <span v-for="item in spaceCards" :key="item.key" class="home-storage__legend-item">
                <i class="home-storage__swatch" :class="`swatch-${item.key}`"></i>
                {{ item.label }} <strong>{{ formatBytes(item.value) }}</strong>
              </span>
              <span v-if="!spaceCards.length" class="home-storage__empty">{{ t('dashboard.storageUsage') }}: 0 B</span>
            </div>
            <div class="home-storage__foot">
              <span>{{ t('dashboard.uploadFiles') }}: <strong>{{ totalUploads }}</strong></span>
              <span>{{ t('dashboard.serverTotal') }}: <strong>{{ formatBytes(storageData.total) }}</strong></span>
            </div>
          </div>
        </article>

        <article class="home-panel home-update">
          <TemplateUpdateCard home />
        </article>
      </section>

      <section class="home-lower">
        <article class="home-panel home-posts">
          <div class="home-panel__head">
            <div>
              <h3>{{ t('dashboard.recentPosts') }}</h3>
            </div>
            <button type="button" class="home-text-link" @click="router.push('/manage')">{{ t('dashboard.viewAllPosts') }} →</button>
          </div>

          <div class="home-post-stats">
            <span><strong>{{ postStats.total }}</strong>{{ t('dashboard.totalPosts') }}</span>
            <span><strong>{{ postStats.published }}</strong>{{ t('dashboard.statPublished') }}</span>
            <span><strong>{{ postStats.drafts }}</strong>{{ t('dashboard.drafts') }}</span>
            <span><strong>{{ postStats.featured }}</strong>{{ t('dashboard.featuredPosts') }}</span>
          </div>

          <div v-if="recentPosts.length" class="home-post-flow">
            <button v-for="(post, index) in recentPosts" :key="post.id" type="button" class="home-post-card" @click="editPost(post.id)">
              <span class="home-post-card__index">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="home-post-card__body">
                <span class="home-post-card__meta">
                  <span>{{ formatDate(post.updatedAt || post.date) }}</span>
                  <span class="home-status" :class="post.status || 'draft'">{{ post.status || 'draft' }}</span>
                </span>
                <strong class="home-post-card__title">{{ post.title || post.id }}</strong>
                <span v-if="post.summary" class="home-post-card__summary">{{ post.summary }}</span>
                <span v-if="post.tags?.length" class="home-post-card__tags">
                  <span v-for="tag in post.tags.slice(0, 3)" :key="tag">#{{ tag }}</span>
                </span>
              </span>
              <span class="home-post-card__arrow" aria-hidden="true">↗</span>
            </button>
          </div>
          <div v-else class="home-empty">
            <p>{{ t('dashboard.noRecentPosts') }}</p>
            <button type="button" class="primary" @click="router.push('/editor')">{{ t('dashboard.newArticle') }} →</button>
          </div>
        </article>

        <article class="home-panel home-tags">
          <div class="home-panel__head">
            <div>
              <h3>{{ t('dashboard.topTags') }}</h3>
            </div>
            <span class="home-tags__count">{{ tagCloudWords.length }}</span>
          </div>
          <div v-if="tagCloudWords.length" class="home-tag-cloud">
            <svg viewBox="0 0 520 300" role="img" :aria-label="t('dashboard.topTags')">
              <template v-for="word in tagCloudWords" :key="word.name">
                <text :x="word.x" :y="word.y" :font-size="word.fontSize"
                  :class="`home-tag-word font-semibold tone-${word.tone}`" text-anchor="middle" dominant-baseline="central"
                  tabindex="0" :aria-label="`${word.name}: ${t('dashboard.tagUsed', { count: word.count })}`"
                  @mouseenter="showTagTooltip(word, $event)" @mouseleave="hideTagTooltip"
                  @focus="showTagTooltip(word, $event)" @blur="hideTagTooltip">
                  {{ word.name }}
                </text>
              </template>
            </svg>
          </div>
          <p v-else class="home-tags__empty">{{ t('dashboard.tagCloudEmpty') }}</p>
        </article>
      </section>

    </template>

    <div v-if="tagTooltip" class="home-tag-tooltip" role="tooltip"
      :style="{ left: `${tagTooltip.x}px`, top: `${tagTooltip.y}px` }">
      <strong class="font-semibold">{{ tagTooltip.word.name }}</strong>
      <span>{{ t('dashboard.tagUsed', { count: tagTooltip.word.count }) }}</span>
    </div>
  </div>
</template>

<style scoped>
.page-dashboard {
  --home-panel-border: color-mix(in srgb, var(--border-color) 80%, transparent);
  padding: clamp(1rem, 2.4vw, 2rem);
  display: grid;
  gap: 1.05rem;
  max-width: 1560px;
  margin: 0 auto;
  color: var(--app-text-pri);
}
.home-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; padding: .2rem .15rem .1rem; }
.home-header__copy { display: grid; gap: .28rem; }
.home-title { margin: 0; font-size: clamp(1.5rem, 2.2vw, 2rem); line-height: 1.08; font-weight: 650; letter-spacing: -.035em; }
.home-subtitle { margin: .35rem 0 0; color: var(--comp-text-sec); font-size: .95rem; }
.state-card { padding: 1rem 1.2rem; border: 1px solid var(--border-color); border-radius: 16px; background: var(--comp-bg); }
.state-card.error { color: var(--status-error); }

.home-panel, .home-carousel { border: 1px solid var(--home-panel-border); border-radius: 20px; background: var(--comp-bg-glass); box-shadow: var(--shadow-elev-1); }
.home-panel { padding: 1.15rem; min-width: 0; }
.home-panel__head { display: flex; align-items: flex-start; justify-content: space-between; gap: .8rem; margin-bottom: .8rem; }
.home-panel__head h3 { margin: .18rem 0 0; font-size: 1.05rem; line-height: 1.25; }
.home-text-link { border: 0; padding: 0; background: transparent; color: var(--comp-text-sec); font: inherit; font-size: .78rem; cursor: pointer; white-space: nowrap; }
.home-text-link:hover { color: var(--accent); }

.home-hero { display: grid; grid-template-columns: minmax(0, 1.72fr) minmax(300px, 1fr); gap: 1rem; align-items: stretch; }
.home-carousel { position: relative; min-height: 350px; overflow: hidden; background: #091618; isolation: isolate; }
.home-slide { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; border-radius: inherit; overflow: hidden; background: #0a1a18; color: #f4fffb; text-align: left; cursor: pointer; display: block; }
.home-slide__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform .7s ease; }
.home-slide:hover .home-slide__img { transform: scale(1.025); }
.home-slide__shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(4, 10, 11, .02) 20%, rgba(4, 10, 11, .34) 58%, rgba(4, 10, 11, .86) 100%); }
.home-slide__copy { position: absolute; z-index: 1; left: 1.55rem; right: 4.2rem; bottom: 1.5rem; display: grid; gap: .42rem; }
.home-slide__eyebrow { color: #9ff3d8; font: 650 .68rem/1.4 var(--app-font-stack-mono, monospace); letter-spacing: .15em; text-transform: uppercase; }
.home-slide__title { font-size: clamp(1.25rem, 2.1vw, 1.9rem); line-height: 1.15; letter-spacing: -.025em; }
.home-slide__text { color: rgba(231, 252, 244, .78); font-size: .9rem; }
.home-slide__cta { margin-top: .2rem; color: #d7fff0; font-size: .76rem; font-weight: 650; }
.home-carousel__arrow { position: absolute; z-index: 3; top: 50%; transform: translateY(-50%); width: 34px; height: 34px; border: 1px solid rgba(255,255,255,.25); border-radius: 999px; padding: 0; background: rgba(4, 15, 16, .42); color: #fff; cursor: pointer; display: grid; place-items: center; backdrop-filter: blur(8px); }
.home-carousel__arrow:hover { background: rgba(4, 15, 16, .72); border-color: rgba(255,255,255,.5); }
.home-carousel__arrow svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.home-carousel__arrow--prev { left: .85rem; }
.home-carousel__arrow--next { right: .85rem; }
.home-carousel__dots { position: absolute; z-index: 3; right: 1.25rem; bottom: 1.1rem; display: flex; align-items: center; gap: 0; }
/* The dashboard carousel is a card, so its transparent padded boxes use the
   compact 6px set: a 6px dot in an 18px box, or a 24×6px pill in a 36px box. */
.home-carousel__dot { box-sizing: border-box; display: grid; place-items: center; width: 18px; height: 18px; padding: 6px; border: 0; border-radius: 999px; background: transparent; cursor: pointer; transition: width .2s ease; }
.home-carousel__dot::before { content: ''; display: block; width: 6px; height: 6px; border-radius: 999px; background-color: rgba(255,255,255,.38); transition: width .2s ease, background-color .2s ease; }
.home-carousel__dot.is-active { width: 36px; height: 18px; background: transparent; }
.home-carousel__dot.is-active::before { width: 24px; height: 6px; background-color: #b6ffe8; }
.home-carousel__dot:focus-visible { outline: 2px solid #b6ffe8; outline-offset: 3px; }
.home-slide-fade-enter-active, .home-slide-fade-leave-active { transition: opacity .28s ease, transform .28s ease; }
.home-slide-fade-enter-from { opacity: 0; transform: scale(1.012); }
.home-slide-fade-leave-to { opacity: 0; }

.home-quick { display: flex; flex-direction: column; min-height: 350px; }
.home-quick__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .55rem; }
.home-quick__cell { position: relative; display: flex; min-width: 0; }
.home-quick__item { display: flex; align-items: center; gap: .65rem; flex: 1 1 auto; width: 100%; min-width: 0; min-height: 66px; padding: .72rem; border: 1px solid var(--border-color); border-radius: 14px; background: color-mix(in srgb, var(--comp-bg) 72%, transparent); color: inherit; text-align: left; cursor: pointer; box-sizing: border-box; transition: border-color .18s ease, background .18s ease, transform .18s ease; }
.home-quick__item:hover { border-color: var(--accent); background: var(--comp-bg-blur-hvr, var(--comp-bg-hvr)); transform: translateY(-1px); }
.home-quick__item:disabled { opacity: .62; cursor: wait; transform: none; }
.home-quick__icon { flex: 0 0 auto; width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: var(--accent); background: var(--accent-bg); }
.home-quick__icon :deep(svg) { width: 16px; height: 16px; }
.home-quick__copy { display: grid; gap: .16rem; min-width: 0; }
.home-quick__copy strong { font-size: .86rem; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-quick__copy small { color: var(--comp-text-sec); font-size: .7rem; line-height: 1.35; }
.home-quick__preview-meta { display: block; }
.home-quick__preview-meta > span, .home-quick__preview-meta > b { white-space: nowrap; }
.home-quick__port { color: var(--accent); font-size: .74rem; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: .01em; }
.home-quick__item.is-gallery .home-quick__icon { color: #93c5fd; background: color-mix(in srgb, #93c5fd 14%, transparent); }
.home-quick__item.is-preview .home-quick__icon { color: #fbbf24; background: color-mix(in srgb, #fbbf24 12%, transparent); }
.home-quick__item.is-ready { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 15%, var(--comp-bg)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent); }
.home-quick__item.is-ready:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 22%, var(--comp-bg)); }
.home-quick__item.is-ready .home-quick__icon { color: var(--accent); background: color-mix(in srgb, var(--accent) 20%, transparent); }
.home-quick__item.is-ready .home-quick__arrow { color: var(--accent); }
.home-quick__cell.is-preview-ready .home-quick__item, .home-quick__cell.is-gallery-ready .home-quick__item { padding-right: 2.55rem; }
.home-quick__stop { position: absolute; z-index: 1; top: 50%; right: .5rem; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid transparent; border-radius: 9px; background: transparent; color: #ef4444; cursor: pointer; transform: translateY(-50%); transition: background .16s ease, border-color .16s ease; }
.home-quick__stop svg { width: 17px; height: 17px; }
.home-quick__stop:hover, .home-quick__stop:focus-visible { background: color-mix(in srgb, #ef4444 15%, transparent); border-color: color-mix(in srgb, #ef4444 42%, transparent); outline: none; }
.home-quick__stop:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, #ef4444 30%, transparent); }
.home-quick__item.is-write .home-quick__icon { color: #5eead4; background: color-mix(in srgb, #5eead4 12%, transparent); }
.home-quick__item.is-busy .home-quick__icon { animation: home-pulse 1s ease-in-out infinite; }
.home-quick__arrow { margin-left: auto; color: var(--comp-text-sec); font-size: .85rem; flex: 0 0 auto; }
@keyframes home-pulse { 50% { opacity: .4; } }
.home-quick__error { margin: .65rem 0 0; color: var(--status-error); font-size: .78rem; }

.home-insights { display: grid; grid-template-columns: minmax(0, .95fr) minmax(0, 1fr) minmax(0, .9fr); gap: 1rem; align-items: stretch; }
.home-update { min-width: 0; }
.home-setting-links { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .42rem; }
.home-setting-link { display: flex; align-items: center; gap: .42rem; min-width: 0; padding: .5rem .55rem; border: 1px solid var(--border-color); border-radius: 9px; background: color-mix(in srgb, var(--comp-bg) 52%, transparent); color: var(--app-text-pri); font: inherit; font-size: .78rem; text-align: left; cursor: pointer; }
.home-setting-link:hover { border-color: var(--accent); color: var(--accent); }
.home-setting-link__mark { width: 3px; height: 14px; border-radius: 99px; background: var(--accent); opacity: .66; flex: 0 0 auto; }
.home-setting-link__arrow { margin-left: auto; color: var(--comp-text-sec); font-size: .76rem; }
.home-setting-link--all { margin-top: .7rem; color: var(--comp-text-sec); border-style: dashed; justify-content: center; width: 100%; }
.home-lower { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(320px, .75fr); gap: 1rem; align-items: stretch; }
.home-post-stats { display: flex; flex-wrap: wrap; gap: .38rem; margin: -.15rem 0 .8rem; }
.home-post-stats span { display: inline-flex; align-items: baseline; gap: .32rem; padding: .28rem .55rem; border: 1px solid var(--border-color); border-radius: 999px; background: color-mix(in srgb, var(--comp-bg) 54%, transparent); color: var(--comp-text-sec); font-size: .7rem; }
.home-post-stats strong { color: var(--app-text-pri); font-size: .86rem; font-weight: 650; }
.home-post-flow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .65rem; }
.home-post-card { display: flex; gap: .65rem; min-width: 0; padding: .72rem .7rem; border: 1px solid var(--border-color); border-radius: 14px; background: color-mix(in srgb, var(--comp-bg) 65%, transparent); color: inherit; text-align: left; cursor: pointer; transition: border-color .18s ease, transform .18s ease, background .18s ease; }
.home-post-card:hover { border-color: var(--accent); background: var(--comp-bg-blur-hvr, var(--comp-bg-hvr)); transform: translateY(-1px); }
.home-post-card__index { color: var(--accent); font: 650 .7rem/1.5 var(--app-font-stack-mono, monospace); }
.home-post-card__body { display: grid; gap: .3rem; min-width: 0; flex: 1; }
.home-post-card__meta { display: flex; align-items: center; gap: .45rem; color: var(--comp-text-sec); font-size: .68rem; }
.home-status { padding: .1rem .38rem; border-radius: 99px; background: var(--hover); color: var(--comp-text-sec); }
.home-status.published { color: var(--status-success); }
.home-post-card__title { font-size: .9rem; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-post-card__summary { color: var(--comp-text-sec); font-size: .73rem; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.home-post-card__tags { display: flex; gap: .32rem; flex-wrap: wrap; color: color-mix(in srgb, var(--accent) 72%, var(--comp-text-sec)); font-size: .66rem; }
.home-post-card__arrow { color: var(--comp-text-sec); font-size: .8rem; flex: 0 0 auto; }
.home-empty { display: grid; justify-items: start; gap: .6rem; padding: .8rem 0; color: var(--comp-text-sec); font-size: .82rem; }
.home-empty p { margin: 0; }

.home-tags__count { color: var(--comp-text-sec); font: .72rem var(--app-font-stack-mono, monospace); border: 1px solid var(--border-color); border-radius: 99px; padding: .18rem .55rem; }
.home-tag-cloud { min-height: 210px; display: grid; place-items: center; overflow: hidden; }
.home-tag-cloud svg { display: block; width: 100%; height: auto; max-height: 310px; overflow: visible; }
.home-tag-word { cursor: default; font-family: var(--app-font-stack-inter, var(--app-font-stack)); }
.home-tag-word.tone-0 { fill: var(--accent); }
.home-tag-word.tone-1 { fill: var(--app-text-pri); }
.home-tag-word.tone-2 { fill: color-mix(in srgb, var(--app-text-pri) 66%, var(--comp-text-sec)); }
.home-tag-word:focus { outline: none; }
.home-tag-tooltip { position: fixed; z-index: 1200; transform: translate(-50%, calc(-100% - 12px)); display: inline-flex; align-items: center; gap: .38rem; padding: .38rem .58rem; border: 1px solid var(--border-color); border-radius: 8px; background: var(--comp-bg); color: var(--app-text-pri); box-shadow: var(--shadow-elev-2, var(--shadow-elev-1)); font-size: .76rem; line-height: 1.25; pointer-events: none; white-space: nowrap; }
.home-tag-tooltip span { color: var(--comp-text-sec); }
.home-tags__empty, .home-storage__empty { color: var(--comp-text-sec); font-size: .8rem; }

.home-storage { padding-bottom: 1rem; }
.home-storage__total { color: var(--app-text-pri); font-size: .85rem; font-weight: 650; }
.home-storage__body { display: grid; gap: .65rem; }
.home-storage__bar { width: 100%; height: 12px; overflow: hidden; display: flex; border: 1px solid var(--border-color); border-radius: 5px; background: var(--comp-bg); }
.home-storage__segment { display: block; height: 100%; }
.seg-images, .swatch-images { background: #4e79a7; } .seg-videos, .swatch-videos { background: #e15759; } .seg-audio, .swatch-audio { background: #f28e2b; }
.seg-documents, .swatch-documents { background: #76b7b2; } .seg-config, .swatch-config { background: #b07aa1; } .seg-other, .swatch-other { background: #888; }
.seg-upload, .swatch-upload { background: #76b7b2; } .seg-frontend, .swatch-frontend { background: #4e79a7; } .seg-backend, .swatch-backend { background: #f28e2b; }
.seg-api, .swatch-api { background: #e15759; } .seg-available, .swatch-available { background: transparent; border-color: var(--border-color); }
.home-storage__legend { display: flex; flex-wrap: wrap; gap: .45rem 1rem; color: var(--comp-text-sec); font-size: .75rem; }
.home-storage__legend-item { display: inline-flex; align-items: center; gap: .35rem; }
.home-storage__legend-item strong { color: var(--app-text-pri); font-weight: 550; }
.home-storage__swatch { display: inline-block; width: 8px; height: 8px; border-radius: 2px; border: 1px solid transparent; }
.home-storage__foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .35rem 1rem; color: var(--comp-text-sec); font-size: .72rem; }
.home-storage__foot strong { color: var(--app-text-pri); font-weight: 550; }

@media (max-width: 1220px) {
  .home-hero { grid-template-columns: minmax(0, 1.45fr) minmax(280px, 1fr); }
  .home-insights { grid-template-columns: 1fr; }
}
@media (max-width: 980px) {
  .home-hero, .home-lower { grid-template-columns: 1fr; }
  .home-carousel { min-height: 300px; }
  .home-quick { min-height: 0; }
  .home-quick__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 700px) {
  .home-header { align-items: flex-start; flex-direction: column; }
  .home-quick__grid, .home-post-flow, .home-setting-links { grid-template-columns: 1fr; }
  .home-carousel { min-height: 260px; }
  .home-slide__copy { left: 1rem; right: 2.9rem; bottom: 1.1rem; }
  .home-slide__title { font-size: 1.35rem; }
}
@media (prefers-reduced-motion: reduce) {
.home-slide-fade-enter-active, .home-slide-fade-leave-active, .home-slide__img, .home-quick__item, .home-post-card, .home-carousel__dot, .home-carousel__dot::before { transition: none; }
  .home-quick__item:hover, .home-post-card:hover { transform: none; }
  .home-quick__item.is-busy .home-quick__icon { animation: none; }
}
</style>
