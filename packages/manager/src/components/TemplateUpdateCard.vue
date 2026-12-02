<template>
  <div class="settings-card template-update">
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

      <button v-if="state === 'available'" type="button" class="secondary" @click="snooze">
        {{ $t('settings.templateUpdate.snooze') || "Don't remind me" }}
      </button>
      <button v-else-if="state === 'snoozed'" type="button" class="secondary" @click="resume">
        {{ $t('settings.templateUpdate.resume') || 'Remind me again' }}
      </button>
      <button type="button" class="danger" @click="confirmDevBuild">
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
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotificationCenter } from '../composables/useNotificationCenter'
import { APP_VERSION } from '../version'

const UPSTREAM_REPO = 'https://github.com/vanvanhasnophi/chronicle'
const RELEASES_API = 'https://api.github.com/repos/vanvanhasnophi/chronicle/releases/latest'
const TAGS_API = 'https://api.github.com/repos/vanvanhasnophi/chronicle/tags'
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

async function fetchLatest(): Promise<string> {
  try {
    const response = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
    if (response.ok) {
      const data = await response.json()
      if (data?.tag_name) return String(data.tag_name)
    }
  } catch {
    /* fall through to tags */
  }
  const response = await fetch(TAGS_API, { headers: { Accept: 'application/vnd.github+json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const tags = await response.json()
  if (!Array.isArray(tags) || tags.length === 0) throw new Error('no tags')
  const versions = tags.map((tag: { name?: string }) => String(tag?.name || '')).filter(Boolean)
  versions.sort((a, b) => (isNewer(a, b) ? -1 : 1))
  return versions[0]
}

async function check(manual = false) {
  if (state.value === 'checking') return
  state.value = 'checking'
  try {
    const latest = await fetchLatest()
    latestVersion.value = latest.replace(/^v/i, '')
    releaseUrl.value = `${UPSTREAM_REPO}/releases/tag/${latest}`
    writeStorage(CHECKED_KEY, String(Date.now()))

    if (!isNewer(latest, currentVersion)) {
      state.value = 'current'
      return
    }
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

async function confirmDevBuild() {
  // Confirm once, then the run starts on its own: the dev server spawns the
  // update command and this card follows its progress through one persistent
  // notification instead of asking again.
  const message = `${t('settings.templateUpdate.devBuildTitle') || 'Update to the latest dev build?'}\n\n${t('settings.templateUpdate.devBuildBody') || 'This tracks the branch head instead of the latest release tag.'}`
  if (!window.confirm(message)) return

  const id = notifications.push({
    kind: 'progress',
    level: 'progress',
    title: t('settings.templateUpdate.devProgressTitle') || 'App update',
    message: t('settings.templateUpdate.devProgress') || 'Starting the update…',
    state: 'active',
    progress: 5,
    _key: 'app-update',
  })

  try {
    const started = await fetch('/api/app/update-dev', { method: 'POST' })
    if (!started.ok) throw new Error(String(started.status))
  } catch {
    notifications.update(id, {
      state: 'failed',
      level: 'error',
      progress: 100,
      message: t('settings.templateUpdate.devFailed') || 'Could not start the update. Run npm run update:force-latest manually.',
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
          progress: Number(status.progress || 0),
          message: String(status.stage || ''),
        })
        window.setTimeout(tick, 900)
        return
      }
      const ok = status.exitCode === 0
      notifications.update(id, {
        state: ok ? 'success' : 'failed',
        level: ok ? 'success' : 'error',
        progress: 100,
        message: ok
          ? (t('settings.templateUpdate.devRestart') || 'Update finished. Restart the CMS dev server to load it.')
          : (t('settings.templateUpdate.devFailed') || 'The update failed. Check the dev server console.'),
      })
    } catch {
      window.setTimeout(tick, 1500)
    }
  }
  window.setTimeout(tick, 700)
}
onMounted(() => {
  if (!navigator.onLine) return
  const lastChecked = Number(readStorage(CHECKED_KEY) || 0)
  if (Date.now() - lastChecked < CHECK_INTERVAL_MS) return
  check(false)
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
</style>
