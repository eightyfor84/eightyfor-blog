<template>
  <div class="plugin-settings">
    <h2 class="settings-title">{{ $t('settings.plugins') }}</h2>
    <p class="hint">{{ $t('settings.pluginsHint') }}</p>

    <div class="plugin-install">
      <div class="plugin-install__head">
        <strong>{{ $t('settings.pluginInstallTitle') }}</strong>
        <a class="plugin-install__link" :href="npmSearchUrl" target="_blank" rel="noopener noreferrer">
          {{ $t('settings.pluginSearchNpm') }}
        </a>
      </div>
      <div class="plugin-install__row">
        <input
          v-model="pluginSpec"
          class="plugin-install__input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :disabled="installing"
          :placeholder="$t('settings.pluginInstallPlaceholder')"
          @keydown.enter="installFromPackage"
        />
        <button class="primary" :disabled="installing || !pluginSpec.trim()" @click="installFromPackage">
          {{ installing ? $t('settings.pluginInstalling') : $t('settings.pluginInstall') }}
        </button>
      </div>
      <label class="plugin-install__registry">
        <span>{{ $t('settings.pluginRegistryLabel') }}</span>
        <input
          v-model="installRegistry"
          class="plugin-install__input"
          type="url"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          list="chronicle-plugin-registries"
          :disabled="installing"
          :placeholder="$t('settings.pluginRegistryPlaceholder')"
        />
        <datalist id="chronicle-plugin-registries">
          <option value="https://registry.npmjs.org/"></option>
          <option value="https://registry.npmmirror.com/"></option>
        </datalist>
      </label>
      <p class="hint">{{ $t('settings.pluginInstallHint') }}</p>
      <p v-if="installError" class="plugin-install__error">{{ installError }}</p>
    </div>

    <!-- 插件列表：一行一个扩展——启用/禁用（featureFlag）+ 删除（内置不可删） -->
    <div class="plugin-list">
      <div v-for="p in rows" :key="p.key" class="plugin-row">
        <div class="plugin-row__main">
          <div class="plugin-row__head">
            <span v-if="p.builtin" class="plugin-tag font-semibold">{{ $t('settings.builtin') }}</span>
            <span v-if="p.external" class="plugin-tag plugin-tag--external">{{ $t('settings.pluginExternal') }}</span>
            <span v-if="p.contentEditor" class="plugin-tag plugin-tag--editor">{{ $t('settings.contentEditor') }}</span>
            <RouterLink v-if="!p.external" :to="`/settings/plugins/${p.key}`" class="plugin-row__name font-semibold">{{ p.name }}</RouterLink>
            <span v-else class="plugin-row__name font-semibold">{{ p.name }}</span>
          </div>
          <span class="plugin-row__desc">
            {{ p.description }}
            <template v-if="p.external && p.packageName"> · {{ p.packageName }}{{ p.version ? `@${p.version}` : '' }}</template>
          </span>
        </div>

        <div class="plugin-row__actions">
          <SwitchToggle
            v-if="p.featureFlag"
            :model-value="p.on"
            @update:model-value="(v: boolean) => toggleFlag(p, v)"
          />
          <button
            v-if="p.builtin"
            class="icon-btn"
            disabled
            :title="$t('settings.pluginBuiltinHint')"
          ><span v-html="ShellIcons.trash" /></button>
          <button
            v-else
            class="icon-btn icon-btn--danger"
            :title="$t('settings.pluginRemove')"
            @click="removePlugin(p)"
          ><span v-html="ShellIcons.trash" /></button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 插件统一管理页（/settings/plugins）：
 * 一行一个扩展——启用/禁用（site.yml featureFlags）+ 删除（专用接口 deletePlugin，
 * 物理删除源码目录）；内置插件（builtin）不可删除，但可禁用。
 */
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { TEMPLATE_MANIFEST } from '../data/schemaRegistry'
import { readYaml, writeYaml, deletePlugin, installPackage, listInstalledPlugins } from '../data/dataAccess'
import SwitchToggle from '../components/ui/SwitchToggle.vue'
import { ShellIcons } from '../utils/shellIcons'
import useToast from '../composables/useToast'

const { t } = useI18n()
const toast = useToast()

interface Row {
  key: string
  name: string
  description: string
  featureFlag?: string
  builtin?: boolean
  contentEditor?: boolean
  filePath: string
  on: boolean
  external?: boolean
  packageName?: string
  version?: string
}

const rows = ref<Row[]>([])
const pluginSpec = ref('')
const installRegistry = ref('')
const installing = ref(false)
const installError = ref('')
const npmSearchUrl = 'https://www.npmjs.com/search?q=keywords%3Achronicle-plugin'

async function load() {
  const builtinRows = await Promise.all(Object.values(TEMPLATE_MANIFEST.plugins).map(async (p) => {
    const config = (await readYaml<Record<string, any>>(p.filePath)) || {}
    return {
      key: p.key,
      name: p.name,
      description: p.description,
      featureFlag: p.featureFlag,
      builtin: p.builtin,
      contentEditor: p.contentEditor,
      filePath: p.filePath,
      on: p.featureFlag ? config[p.featureFlag] !== false : true,
    }
  }))
  const externalRows = await Promise.all((await listInstalledPlugins()).map(async (p) => {
    const config = (await readYaml<Record<string, any>>(p.filePath)) || {}
    return {
      key: p.key,
      name: p.name,
      description: p.description || '',
      featureFlag: p.featureFlag || undefined,
      builtin: false,
      filePath: p.filePath,
      on: p.featureFlag ? config[p.featureFlag] !== false : true,
      external: true,
      packageName: p.packageName,
      version: p.version,
    }
  }))
  rows.value = [...builtinRows, ...externalRows]
}

async function installFromPackage() {
  const spec = pluginSpec.value.trim()
  if (!spec || installing.value) return
  installing.value = true
  installError.value = ''
  try {
    const result = await installPackage(spec, undefined, installRegistry.value.trim() || undefined)
    if (!result?.ok) {
      installError.value = result?.error || t('settings.pluginInstallFailed')
      toast.show(installError.value, { status: 'error' })
      return
    }
    await load()
    pluginSpec.value = ''
    if (result.type === 'language') {
      toast.show(
        t('settings.pluginInstallLanguageSuccess', { label: result.label || result.code || spec }),
        { status: 'success' },
      )
    } else {
      toast.show(t('settings.pluginInstallSuccess', { name: result.name || result.key || spec }), { status: 'success' })
    }
  } catch (error: any) {
    installError.value = error?.message || t('settings.pluginInstallFailed')
    toast.show(installError.value, { status: 'error' })
  } finally {
    installing.value = false
  }
}

/** Toggle the plugin master switch in its own config.yml. */
async function toggleFlag(p: Row, on: boolean) {
  if (!p.featureFlag) return
  const config = (await readYaml<Record<string, any>>(p.filePath)) || {}
  config[p.featureFlag] = on
  const ok = await writeYaml(p.filePath, config)
  if (ok) {
    toast.show(t('settings.saveSuccess'))
    await load()
  }
}

/** 删除插件：专用接口 deletePlugin（物理删除源码目录，key 白名单校验）；内置不可删；confirm 防误点 */
async function removePlugin(p: Row) {
  if (p.builtin) return
  if (!window.confirm(t('settings.pluginRemoveConfirm', { name: p.name }))) return
  const ok = await deletePlugin(p.key)
  if (ok) {
    toast.show(t('settings.pluginRemoveDone'))
    rows.value = rows.value.filter((r) => r.key !== p.key)
  } else {
    toast.show(t('settings.pluginRemoveFailed'))
  }
}

onMounted(load)
</script>

<style scoped>
.plugin-settings { padding: 1rem; max-width: 900px; }
.plugin-install {
  display: grid;
  gap: 0.45rem;
  margin-bottom: 1rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--app-bg-sec);
}
.plugin-install__head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.plugin-install__link { color: var(--accent); font-size: 0.76rem; text-decoration: none; }
.plugin-install__link:hover { text-decoration: underline; }
.plugin-install__row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; }
.plugin-install__registry { display: grid; gap: 0.25rem; color: var(--comp-text-sec); font-size: 0.76rem; }
.plugin-install__input {
  min-width: 0;
  box-sizing: border-box;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--app-bg-pri);
  color: var(--comp-text-pri);
  font: inherit;
  font-size: 0.84rem;
}
.plugin-install__error { margin: 0; color: var(--status-error); font-size: 0.76rem; }
.plugin-install .hint { margin: 0; }
.plugin-list { display: flex; flex-direction: column; gap: 0.5rem; }
.plugin-row { display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1rem; border-radius: 10px; background: var(--app-bg-sec); border: 1px solid var(--border-color); transition: border-color 0.15s, opacity 0.15s; }
.plugin-row:hover { border-color: var(--accent); }
.plugin-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.2rem; }
.plugin-row__head { display: flex; align-items: center; gap: 0.5rem; }
.plugin-tag { font-size: 0.65rem; padding: 2px 6px; border-radius: 999px; background: var(--accent-bg); color: var(--accent); white-space: nowrap; }
.plugin-tag--editor { background: var(--featured-bg); color: var(--featured); }
.plugin-tag--external { background: var(--app-bg-pri); color: var(--comp-text-sec); border: 1px solid var(--border-color); }
.plugin-row__name { color: var(--app-text-pri); text-decoration: none; }
.plugin-row__name:hover { color: var(--accent); }
.plugin-row__desc { font-size: 0.8rem; color: var(--comp-text-sec); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.plugin-row__actions { display: flex; align-items: center; gap: 0.6rem; flex-shrink: 0; }
.icon-btn {
  padding: 0.4rem;
  font-size: 1rem;
  background: transparent;
  cursor: pointer;
  border-radius: 4px;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn span, .icon-btn :deep(svg) {
  width: 1.2rem;
  height: 1.2rem;
}

.icon-btn:not(:disabled):hover {
  background: var(--hover);
}

.icon-btn--danger {
  color: var(--status-error);
}

.icon-btn--danger:not(:disabled):hover {
  background: var(--status-error-bg);
}
.icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
