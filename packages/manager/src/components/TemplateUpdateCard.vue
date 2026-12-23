<template>
  <div class="settings-card template-update" :class="{ 'is-home': home }">
    <template v-if="home">
      <p class="template-update__home-label">{{ $t('settings.templateUpdate.currentLabel') || 'Current version' }}</p>
      <strong class="template-update__home-version">v{{ currentVersion }}</strong>
      <RouterLink v-if="hasNewVersion" to="/settings/system-git" class="template-update__home-link">
        {{ $t('settings.templateUpdate.available', { version: latestVersion }) }}
        <span aria-hidden="true">→</span>
      </RouterLink>
      <span v-else-if="state === 'current'" class="template-update__home-status">{{ $t('settings.templateUpdate.upToDate') || 'You are up to date' }}</span>
      <span v-else-if="state === 'error'" class="template-update__home-status is-error">{{ $t('settings.templateUpdate.error') || 'Could not fetch the latest version' }}</span>
      <span v-else-if="state === 'checking'" class="template-update__home-status">{{ $t('settings.templateUpdate.checking') || 'Checking…' }}</span>
    </template>
    <template v-else>
    <h3>{{ $t('settings.templateUpdate.title') || 'App update' }}</h3>
    <p class="template-update__current">
      {{ $t('settings.templateUpdate.currentLabel') || 'Current version' }}
      <strong>v{{ currentVersion }}</strong>
    </p>
    <p class="desc">{{ $t('settings.templateUpdate.hint') || 'Updating applies to both the admin and the template.' }}</p>

    <div class="template-update__actions">
      <button type="button" class="primary" :disabled="state === 'checking'" @click="check(true)">
        {{ $t('settings.templateUpdate.check') || 'Check for updates' }}
      </button>

      <button v-if="state === 'available'" type="button" class="primary" @click="runUpdate('stable')">
        {{ $t('settings.templateUpdate.updateTo', { version: latestVersion }) }}
      </button>

      <button v-if="state === 'available'" type="button" class="secondary" @click="snooze">
        {{ $t('settings.templateUpdate.snooze') || "Don't remind me" }}
      </button>
      <button v-else-if="state === 'snoozed'" type="button" class="secondary" @click="resume">
        {{ $t('settings.templateUpdate.resume') || 'Remind me again' }}
      </button>
      <button type="button" class="danger" @click="runUpdate('latest')">
        {{ $t('settings.templateUpdate.devBuildAction') || 'Update to latest dev build' }}
      </button>
    </div>

        <div v-if="state !== 'idle'" class="template-update__status" :class="`is-${state}`">
      <span v-if="state === 'available'">
        {{ $t('settings.templateUpdate.available', { version: latestVersion }) }}
        <a :href="releaseUrl" target="_blank" rel="noopener">{{ $t('settings.templateUpdate.viewRelease') || 'View release' }}</a>
      </span>
      <span v-else-if="state === 'snoozed'">
        {{ $t('settings.templateUpdate.snoozedWithVersion', { version: latestVersion }) }}
        <a :href="releaseUrl" target="_blank" rel="noopener">{{ $t('settings.templateUpdate.viewRelease') || 'View release' }}</a>
      </span>
      <span v-else-if="state === 'current'">{{ $t('settings.templateUpdate.upToDate') || 'You are up to date' }}</span>
      <span v-else-if="state === 'error'">{{ $t('settings.templateUpdate.error') || 'Could not fetch the latest version' }}</span>
      <span v-else>{{ $t('settings.templateUpdate.checking') || 'Checking…' }}</span>
    </div>
    </template>
  </div>
</template>

<script setup lang="ts">
/**
 * Template update card — running template version plus an upstream check.
 *
 * One public GitHub API call (no token, no write) at most once a day, or on
 * demand. "Don't remind me" stores the dismissed version in localStorage, so
 * nothing is written into the repository; "Remind me again" clears it.
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotificationCenter } from '../composables/useNotificationCenter'
import { APP_VERSION } from '../version'

const { home = false } = withDefaults(defineProps<{ home?: boolean }>(), { home: false })

const UPSTREAM_REPO = 'https://github.com/vanvanhasnophi/chronicle'
const UPSTREAM_API = 'https://api.github.com/repos/vanvanhasnophi/chronicle'
const RELEASES_API = `${UPSTREAM_API}/releases/latest`
const TAGS_API = `${UPSTREAM_API}/tags?per_page=100`
/** Same shape `scripts/update-app.sh` accepts: stable semver tags only. */
const STABLE_TAG = /^v?\d+\.\d+\.\d+$/
const SNOOZE_KEY = 'chronicle:update-snooze'
const CHECKED_KEY = 'chronicle:update-checked-at'
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

type State = 'idle' | 'checking' | 'current' | 'available' | 'snoozed' | 'error'

const { t } = useI18n()
const notifications = useNotificationCenter()

const currentVersion = APP_VERSION
const latestVersion = ref('')
const releaseUrl = ref(`${UPSTREAM_REPO}/releases`)
const state = ref<State>('idle')
const hasNewVersion = computed(() =>
  (state.value === 'available' || state.value === 'snoozed') && !!latestVersion.value)

function parseVersion(value: string): number[] {
  return String(value || '')
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .map((part) => Number.parseInt(part, 10))
    .map((n) => (Number.isFinite(n) ? n : 0))
}

function isNewer(candidate: string, base: string): boolean {
  const a = parseVersion(candidate)
  const b = parseVersion(base)
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0
    const right = b[i] ?? 0
    if (left !== right) return left > right
  }
  return false
}

function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}

function clearStorage(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* private mode */
  }
}

/**
 * Latest release *tag*, which is what `npm run update` resolves (`git
 * ls-remote --tags`). GitHub Releases are a separate thing: a tag pushed
 * without a Release entry is invisible to `/releases/latest`, which made this
 * card report the previous version right after a tag-only release.
 */
async function fetchLatest(): Promise<string> {
  // Ask the dev server first: it resolves the tag with `git ls-remote`, the
  // same source `npm run update` uses. The GitHub API is the fallback because
  // a shared proxy egress IP exhausts its 60 req/h quota and answers 403.
  try {
    const local = await fetch('/api/app/latest-version')
    if (local.ok) {
      const payload = await local.json()
      const version = String(payload?.version || '').replace(/^v/i, '')
      if (STABLE_TAG.test(version)) return version
    }
  } catch {
    /* fall through to the GitHub API */
  }

  try {
    const response = await fetch(TAGS_API, { headers: { Accept: 'application/vnd.github+json' } })
    if (response.ok) {
      const tags = await response.json()
      const versions = (Array.isArray(tags) ? tags : [])
        .map((tag: { name?: string }) => String(tag?.name || ''))
        .filter((name: string) => STABLE_TAG.test(name))
      if (versions.length) {
        versions.sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0))
        return versions[0]
      }
    }
  } catch {
    /* fall through to the releases API */
  }

  const response = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  if (!data?.tag_name) throw new Error('no tag')
  return String(data.tag_name)
}

/** Release page when one exists, otherwise the tag's source page. */
async function versionUrl(tag: string): Promise<string> {
  try {
    const response = await fetch(`${UPSTREAM_API}/releases/tags/${encodeURIComponent(tag)}`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (response.ok) return `${UPSTREAM_REPO}/releases/tag/${tag}`
  } catch {
    /* fall through to the tag page */
  }
  return `${UPSTREAM_REPO}/tree/${tag}`
}

async function check(manual = false) {
  if (state.value === 'checking') return
  state.value = 'checking'
  try {
    const latest = await fetchLatest()
    latestVersion.value = latest.replace(/^v/i, '')
    writeStorage(CHECKED_KEY, String(Date.now()))

    if (!isNewer(latest, currentVersion)) {
      state.value = 'current'
      return
    }
    releaseUrl.value = await versionUrl(latest)
    state.value = !manual && readStorage(SNOOZE_KEY) === latestVersion.value ? 'snoozed' : 'available'
  } catch {
    state.value = 'error'
  }
}

function snooze() {
  writeStorage(SNOOZE_KEY, latestVersion.value)
  state.value = 'snoozed'
}

function resume() {
  clearStorage(SNOOZE_KEY)
  state.value = 'available'
}

/**
 * Restart the CMS dev server, then reload the tab once it is back. The server
 * flushes the response first, so the fetch may reject when the socket closes —
 * that is expected, not a failure.
 */
async function restartCms() {
  try {
    await fetch('/api/app/restart', { method: 'POST' })
  } catch {
    /* the dev server is going down; the reload below reconnects */
  }
  window.setTimeout(() => window.location.reload(), 2500)
}
notifications.registerAction('app-restart', () => {
  void restartCms()
})

/**
 * Run the updater through the dev server. `stable` = `npm run update`
 * (release tag), `latest` = `npm run update:force-latest` (branch head).
 */
async function runUpdate(mode: 'stable' | 'latest') {
  const isLatest = mode === 'latest'
  // Confirm once, then the run starts on its own: the dev server spawns the
  // update command and this card follows its progress through one persistent
  // notification instead of asking again.
  const message = isLatest
    ? `${t('settings.templateUpdate.devBuildTitle') || 'Update to the latest dev build?'}\n\n${t('settings.templateUpdate.devBuildBody') || 'This tracks the branch head instead of the latest release tag.'}`
    : `${t('settings.templateUpdate.stableConfirmTitle') || 'Update the app?'}\n\n${t('settings.templateUpdate.stableConfirmBody') || 'This merges the latest release tag and keeps data/ and .chronicle/.'}`
  if (!window.confirm(message)) return

  const id = notifications.push({
    kind: 'progress',
    level: 'progress',
    title: t('settings.templateUpdate.devProgressTitle') || 'App update',
    message: isLatest
      ? (t('settings.templateUpdate.devProgress') || 'Starting the update…')
      : (t('settings.templateUpdate.stableProgress') || 'Starting the update…'),
    state: 'active',
    progress: { current: 3, total: 100, unit: '%' },
    _key: 'app-update',
  })

  try {
    const started = await fetch('/api/app/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    })
    if (!started.ok) throw new Error(String(started.status))
  } catch {
    notifications.update(id, {
      state: 'failed',
      level: 'error',
      progress: { current: 100, total: 100, unit: '%' },
      message: isLatest
        ? (t('settings.templateUpdate.devFailed') || 'Could not start the update. Run npm run update:force-latest manually.')
        : (t('settings.templateUpdate.stableFailed') || 'Could not start the update. Run npm run update manually.'),
    })
    return
  }

  const tick = async () => {
    try {
      const response = await fetch('/api/app/update-status')
      if (!response.ok) return
      const status = await response.json()
      if (status.running) {
        notifications.update(id, {
          state: 'active',
          progress: { current: Number(status.progress || 0), total: 100, unit: '%' },
          message: String(status.stage || ''),
        })
        window.setTimeout(tick, 900)
        return
      }
      const ok = status.exitCode === 0
      notifications.update(id, {
        state: ok ? 'completed' : 'failed',
        level: ok ? 'success' : 'error',
        progress: { current: 100, total: 100, unit: '%' },
        autoDismiss: ok ? 4000 : 0,
        message: ok
          ? (t('settings.templateUpdate.progressDone') || '更新完成。')
          : (isLatest
              ? (t('settings.templateUpdate.devFailed') || 'The update failed. Check the dev server console.')
              : (t('settings.templateUpdate.stableFailed') || 'The update failed. Check the dev server console.')),
      })
      // A finished update needs one more step (restart) — raise a separate,
      // persistent notification that carries that action, so it is still
      // reachable after the progress toast fades.
      if (ok) {
        notifications.push({
          kind: 'status',
          level: 'success',
          state: 'active',
          title: t('settings.templateUpdate.restartTitle') || '更新完成',
          message: `${t('settings.templateUpdate.restartBody') || '重启 CMS 以加载新版本'}${latestVersion.value ? ` (${latestVersion.value})` : ''}`,
          actions: [{ label: t('settings.templateUpdate.restartAction') || '重启 CMS', handler: 'app-restart', kind: 'primary' }],
          autoDismiss: 0,
          _key: 'app-restart',
        })
      }
    } catch {
      window.setTimeout(tick, 1500)
    }
  }
  window.setTimeout(tick, 700)
}
onMounted(() => {
  if (!navigator.onLine) return
  if (!home) {
    const lastChecked = Number(readStorage(CHECKED_KEY) || 0)
    if (Date.now() - lastChecked < CHECK_INTERVAL_MS) return
  }
  // Remote release checks are optional background work. Let the CMS shell,
  // page and local data paint/load first; never start it during initial render.
  const run = () => { if (navigator.onLine) void check(false) }
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 2500 })
  else window.setTimeout(run, 350)
})
</script>

<style scoped>
.template-update__current {
  margin: 0.15rem 0 0.35rem;
  font-size: 0.85rem;
  color: var(--app-text-sec);
}
.template-update__current strong {
  color: var(--app-text);
  font-variant-numeric: tabular-nums;
  margin-left: 0.35rem;
}
.template-update__dev {
  margin: 0.5rem 0 0;
  font-size: 0.78rem;
  color: var(--app-text-sec);
}
.template-update__dev code {
  font-size: 0.75rem;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--app-bg-sec, rgba(0, 0, 0, 0.25));
}
.template-update__dev-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.65rem;
}
.template-update__actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
}
.template-update__status {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.75rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--border-color);
  font-size: 0.82rem;
  color: var(--app-text-sec);
}

.desc { font-size: 0.82rem; color: var(--app-text-sec); }
.template-update__status.is-available { color: var(--accent); }
.template-update__status.is-error { color: var(--danger, #c0392b); }
.template-update__status a { color: inherit; text-decoration: underline; }

.template-update.is-home {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: .3rem;
}
.template-update__home-label { margin: 0; color: var(--comp-text-sec); font-size: .76rem; letter-spacing: .02em; }
.template-update__home-version { color: var(--app-text-pri); font-size: clamp(2rem, 3vw, 2.6rem); font-weight: 700; line-height: 1; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
.template-update__home-status { margin-top: .35rem; color: var(--comp-text-sec); font-size: .8rem; }
.template-update__home-status.is-error { color: var(--danger, #c0392b); }
.template-update__home-link { display: inline-flex; align-items: center; gap: .3rem; margin-top: .35rem; color: var(--accent); font-size: .82rem; font-weight: 600; text-decoration: none; }
.template-update__home-link:hover { text-decoration: underline; }
</style>
