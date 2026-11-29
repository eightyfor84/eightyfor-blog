<template>
  <div class="language-select" :class="[`language-select--${variant}`, { 'is-invalid': invalid }]">
    <input
      :value="modelValue"
      :list="listId"
      :placeholder="placeholder"
      :disabled="disabled"
      autocomplete="off"
      spellcheck="false"
      @input="onInput"
      @change="commit"
      @blur="commit"
    />
    <datalist :id="listId">
      <option v-for="option in options" :key="option.code" :value="option.code">{{ option.label }}</option>
    </datalist>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { getLanguageOptions, isValidLanguageCode, normalizeLanguageCode, type LanguageOption } from '../../data/languages'

const props = withDefaults(defineProps<{
  modelValue: string
  options?: LanguageOption[]
  placeholder?: string
  disabled?: boolean
  variant?: 'default' | 'ghost'
}>(), {
  options: () => getLanguageOptions(),
  placeholder: 'Search or type a language code',
  disabled: false,
  variant: 'default',
})

const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [value: string] }>()
let seq = 0
const listId = `language-list-${++seq}-${Math.random().toString(36).slice(2, 7)}`
const invalid = computed(() => !!props.modelValue && !isValidLanguageCode(props.modelValue))

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
function commit() {
  const value = normalizeLanguageCode(props.modelValue)
  if (value !== props.modelValue) emit('update:modelValue', value)
  if (value) emit('change', value)
}
</script>

<style scoped>
.language-select { position: relative; }
.language-select input { width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 8px; background: var(--comp-bg-inset); color: var(--comp-text-pri); padding: .4rem .55rem; font: inherit; font-size: .82rem; outline: none; }
.language-select input:focus { border-color: var(--accent); }
.language-select--ghost input { border: none; border-bottom: 1px solid var(--border-color); border-radius: 0; background: transparent; padding: .3rem .1rem; }
.language-select--ghost input:focus { border-bottom-color: var(--accent); }
.language-select.is-invalid input { border-color: var(--status-error); }
</style>
