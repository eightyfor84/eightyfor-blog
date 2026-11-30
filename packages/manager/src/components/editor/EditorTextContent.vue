<template>
  <div class="text-content" @focusin="$emit('focus')" @focusout="$emit('blur')">
    <input
      v-if="title !== undefined"
      class="text-content__title font-bold"
      :value="title"
      :placeholder="titlePlaceholder"
      @input="$emit('update:title', ($event.target as HTMLInputElement).value)"
    />
    <CmEditor
      ref="editorRef"
      v-model="localContent"
      :disabled="disabled"
      :placeholder="placeholder"
      :fontClass="fontClass"
      @editorScroll="$emit('scroll')"
      @cursorChange="(line: number) => $emit('cursorChange', line)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import CmEditor from '../CmEditor.vue'

const props = withDefaults(defineProps<{ modelValue: string; fontClass?: string; placeholder?: string; disabled?: boolean; title?: string; titlePlaceholder?: string }>(), {
  fontClass: 'font-sans',
  placeholder: '',
  disabled: false,
  title: undefined,
  titlePlaceholder: 'Title',
})
const emit = defineEmits<{ 'update:modelValue': [value: string]; 'update:title': [value: string]; scroll: []; cursorChange: [line: number]; focus: []; blur: [] }>()
const localContent = computed({ get: () => props.modelValue, set: (value: string) => emit('update:modelValue', value) })
const editorRef = ref<any>(null)
function getScrollDom(): HTMLElement | null { return editorRef.value?.getScrollDom?.() || null }
defineExpose({ editorRef, getScrollDom })
</script>

<style scoped>
.text-content { display: flex; flex-direction: column; flex: 1; min-height: 0; height: 100%; overflow: hidden; }
.text-content :deep(.cm-editor) { flex: 1; min-height: 0; height: 100%; }
.text-content__title { flex: 0 0 auto; width: 100%; box-sizing: border-box; border: none; outline: none; background: transparent; color: var(--comp-text-pri); font: inherit; font-size: 1.65rem; letter-spacing: -.02em; padding: .35rem 16px .5rem; }
.text-content__title::placeholder { color: var(--comp-text-sec); opacity: .4; font-weight: var(--fw-600);  font-variation-settings: 'wght' var(--fw-600);}
</style>
