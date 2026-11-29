<template>
  <div ref="rootRef" class="icon-picker" :class="{ 'is-disabled': disabled }">
    <button
      type="button"
      class="icon-picker__trigger"
      :disabled="disabled"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="icon-picker__selected" v-html="selected ? selected.svg : getNavIcon('file').svg" />
      <span class="icon-picker__label">{{ selected ? label(selected) : placeholder }}</span>
      <svg class="icon-picker__chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
    </button>

    <div v-if="open" class="icon-picker__panel">
      <input
        v-model="query"
        class="icon-picker__search"
        type="search"
        :placeholder="$t('pages.iconSearch')"
        @click.stop
      />
      <div v-if="filtered.length" class="icon-picker__grid">
        <button
          v-for="option in filtered"
          :key="option.id"
          type="button"
          class="icon-picker__option"
          :class="{ 'is-active': option.id === modelValue }"
          :title="label(option)"
          :aria-label="label(option)"
          :aria-pressed="option.id === modelValue"
          @click="choose(option.id)"
        >
          <span v-html="option.svg" />
          <span>{{ label(option) }}</span>
        </button>
      </div>
      <p v-else class="icon-picker__empty">{{ $t('pages.iconNone') }}</p>
      <button type="button" class="icon-picker__clear" @click="clear">{{ $t('pages.iconClear') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { NAV_ICONS, getNavIcon, type NavIconOption } from '@chronicle/shared/src/navIcons'

const props = withDefaults(defineProps<{ modelValue?: string; placeholder?: string; disabled?: boolean }>(), {
  modelValue: '',
  placeholder: 'Choose icon',
  disabled: false,
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { locale } = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const open = ref(false)
const query = ref('')

const selected = computed<NavIconOption | null>(() =>
  props.modelValue ? getNavIcon(props.modelValue) : null,
)
const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return NAV_ICONS
  return NAV_ICONS.filter((option) =>
    option.id.includes(needle)
    || option.label.en.toLowerCase().includes(needle)
    || option.label['zh-CN'].includes(needle),
  )
})

function label(option: NavIconOption) {
  return locale.value === 'zh-CN' ? option.label['zh-CN'] : option.label.en
}
function choose(id: string) {
  emit('update:modelValue', id)
  open.value = false
  query.value = ''
}
function clear() {
  emit('update:modelValue', '')
  open.value = false
  query.value = ''
}
function onPointerDown(event: PointerEvent) {
  if (open.value && rootRef.value && !rootRef.value.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown, true))
</script>

<style scoped>
.icon-picker { position: relative; }
.icon-picker__trigger { display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 2.35rem; padding: .35rem .6rem; border: 1px solid var(--border-color); border-radius: 10px; background: var(--app-bg-pri); color: var(--comp-text-pri); font: inherit; font-size: .9rem; cursor: pointer; text-align: left; }
.icon-picker__trigger:hover { border-color: var(--accent); }
.icon-picker__trigger:disabled { opacity: .55; cursor: not-allowed; }
.icon-picker__selected { display: inline-flex; flex: 0 0 auto; width: 20px; height: 20px; color: var(--accent); }
.icon-picker__selected :deep(svg) { width: 20px; height: 20px; }
.icon-picker__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon-picker__chevron { flex: 0 0 auto; color: var(--comp-text-sec); }
.icon-picker__panel { position: absolute; z-index: 80; top: calc(100% + 6px); left: 0; width: min(360px, 82vw); padding: .6rem; border: 1px solid var(--border-color); border-radius: 12px; background: var(--comp-bg-blur, var(--app-bg-pri)); box-shadow: 0 18px 45px #00000038; backdrop-filter: blur(12px); }
.icon-picker__search { width: 100%; box-sizing: border-box; margin-bottom: .55rem; padding: .4rem .55rem; border: 1px solid var(--border-color); border-radius: 8px; background: var(--app-bg-pri); color: var(--comp-text-pri); font: inherit; font-size: .85rem; }
.icon-picker__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .3rem; max-height: 260px; overflow: auto; }
.icon-picker__option { display: flex; flex-direction: column; align-items: center; gap: .2rem; padding: .4rem .2rem; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--comp-text-sec); font: inherit; font-size: .68rem; cursor: pointer; }
.icon-picker__option :deep(svg) { width: 20px; height: 20px; }
.icon-picker__option:hover { border-color: var(--border-color); background: var(--hover); color: var(--comp-text-pri); }
.icon-picker__option.is-active { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--accent); }
.icon-picker__empty { margin: .5rem 0; color: var(--comp-text-sec); font-size: .8rem; text-align: center; }
.icon-picker__clear { width: 100%; margin-top: .5rem; padding: .35rem; border: 1px solid var(--border-color); border-radius: 8px; background: transparent; color: var(--comp-text-sec); font: inherit; font-size: .78rem; cursor: pointer; }
.icon-picker__clear:hover { border-color: var(--accent); color: var(--accent); }
</style>
