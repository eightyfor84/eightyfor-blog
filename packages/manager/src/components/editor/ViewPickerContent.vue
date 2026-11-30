<template>
  <div class="view-picker-content">
    <div class="view-picker-content__tabs">
      <button type="button" :class="{ active: tab === 'new' }" @click="tab = 'new'">{{ t('editor.viewPicker.new') }}</button>
      <button type="button" :class="{ active: tab === 'open' }" @click="tab = 'open'">{{ t('editor.viewPicker.open') }}</button>
    </div>

    <template v-if="tab === 'new'">
      <section class="view-picker-content__section">
        <h4>{{ t('editor.viewPicker.translationSection') }}</h4>
        <div class="view-picker-content__new">
          <LanguageSelect v-model="selectedLocale" :options="languages" variant="ghost" :disabled="disabled" :placeholder="t('editor.languagePlaceholder')" />
          <button type="button" :disabled="!isValid || disabled" @click="create(selectedLocale)">{{ t('editor.viewPicker.createEdit') }}</button>
        </div>
        <p v-if="disabled" class="view-picker-content__note">{{ t('editor.tab.workspaceOnly') }}</p>
      </section>
    </template>

    <template v-else>
      <div v-if="!options.length" class="view-picker-content__empty">{{ t('editor.viewPicker.empty') }}</div>
      <div v-for="option in options" :key="option.id" class="view-picker-content__row">
        <span>{{ option.label }}</span>
        <div>
          <button type="button" :disabled="option.editDisabled" @click="$emit('select', { ...option, view: 'edit' })">{{ t('editor.viewPicker.editor') }}</button>
          <button type="button" :disabled="option.previewDisabled" @click="$emit('select', { ...option, view: 'preview' })">{{ t('editor.viewPicker.preview') }}</button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import LanguageSelect from '../ui/LanguageSelect.vue'
import { getLanguageOptions, isValidLanguageCode, type LanguageOption } from '../../data/languages'

const { t } = useI18n()

export interface ViewPickerOption {
  id: string
  label: string
  docId: string
  locale: string
  editDisabled?: boolean
  previewDisabled?: boolean
  view?: 'edit' | 'preview'
}
withDefaults(defineProps<{ options: ViewPickerOption[]; languages?: LanguageOption[]; disabled?: boolean }>(), { languages: () => getLanguageOptions(), disabled: false })
const emit = defineEmits<{ select: [option: ViewPickerOption]; create: [locale: string] }>()

const tab = ref<'new' | 'open'>('new')
const selectedLocale = ref('')
const isValid = computed(() => isValidLanguageCode(selectedLocale.value))
function create(locale: string) {
  if (!isValid.value) return
  emit('create', locale)
  selectedLocale.value = ''
}
</script>

<style scoped>
.view-picker-content { flex: 1; min-height: 0; width: 100%; max-width: 360px; margin: 0 auto; padding: .5rem; display: grid; align-content: start; gap: .4rem; overflow: auto; }
.view-picker-content__tabs { display: flex; gap: .25rem; padding: .1rem; border-radius: 8px; background: color-mix(in srgb, var(--comp-bg-glass) 28%, transparent); }
.view-picker-content__tabs button { flex: 1; border: none; background: transparent; color: var(--comp-text-sec); padding: .3rem; border-radius: 6px; font: inherit; font-size: .76rem; cursor: pointer; }
.view-picker-content__tabs button.active { background: color-mix(in srgb, var(--comp-bg-glass) 65%, transparent); color: var(--comp-text-pri); }
.view-picker-content__section { display: grid; gap: .35rem; padding: .45rem .1rem; border-top: 1px solid color-mix(in srgb, var(--border-color) 50%, transparent); }
.view-picker-content__section:first-of-type { border-top: none; padding-top: .2rem; }
.view-picker-content__section h4 { margin: 0; font-size: .7rem; font-weight: var(--fw-600); font-variation-settings: 'wght' var(--fw-600); letter-spacing: .02em; color: var(--comp-text-sec); }
.view-picker-content__note { margin: 0; font-size: .72rem; color: var(--comp-text-sec); }
.view-picker-content__new { display: flex; gap: .35rem; align-items: center; }
.view-picker-content__new :deep(.language-select) { flex: 1; min-width: 0; }
.view-picker-content__new button,
.view-picker-content__custom button { border: none; background: transparent; color: var(--comp-text-pri); font: inherit; font-size: .78rem; cursor: pointer; white-space: nowrap; }
.view-picker-content__new button:disabled,
.view-picker-content__custom button:disabled { opacity: .3; cursor: not-allowed; }
.view-picker-content__custom { display: flex; gap: .35rem; padding: .2rem .1rem 0; }
.view-picker-content__custom input { flex: 1; min-width: 0; border: none; background: transparent; color: var(--comp-text-pri); font: inherit; font-size: .76rem; border-bottom: 1px solid var(--border-color); }
.view-picker-content__row { display: flex; justify-content: space-between; align-items: center; gap: .75rem; padding: .35rem .4rem; border-radius: 8px; }
.view-picker-content__row > span { color: var(--comp-text-sec); font-size: .8rem; }
.view-picker-content__row button { border: none; background: transparent; color: var(--comp-text-pri); padding: .2rem .45rem; border-radius: 7px; cursor: pointer; font: inherit; font-size: .78rem; }
.view-picker-content__row button:disabled { opacity: .3; cursor: not-allowed; }
.view-picker-content__empty { color: var(--comp-text-sec); font-size: .78rem; padding: .5rem .4rem; }
</style>
