<template>
  <div class="slides-pane-content">
    <input
      v-if="title !== undefined && view === 'edit'"
      class="slides-pane-content__title"
      :value="title"
      :placeholder="titlePlaceholder"
      @input="$emit('update:title', ($event.target as HTMLInputElement).value)"
    />
    <EditorSlidesBody
      ref="bodyRef"
      :model-value="modelValue"
      :layout-mode="layoutMode"
      :disabled="disabled"
      :font-class="fontClass"
      :placeholder="placeholder"
      @update:model-value="$emit('update:modelValue', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import EditorSlidesBody from '../EditorSlidesBody.vue'

const props = withDefaults(defineProps<{
  modelValue: string
  view: 'edit' | 'preview'
  title?: string
  titlePlaceholder?: string
  disabled?: boolean
  fontClass?: string
  placeholder?: string
}>(), {
  title: undefined,
  titlePlaceholder: 'Title',
  disabled: false,
  fontClass: 'font-sans',
  placeholder: '',
})

defineEmits<{ 'update:modelValue': [value: string]; 'update:title': [value: string] }>()

const bodyRef = ref<any>(null)
const layoutMode = computed(() => props.view === 'edit' ? 'edit' : 'preview')

defineExpose({
  get editorRef() { return bodyRef.value?.editorRef || null },
  getToolbarConfig: () => bodyRef.value?.getToolbarConfig?.(),
  handleToolAction: (action: string) => bodyRef.value?.handleToolAction?.(action),
  getScrollDom: () => bodyRef.value?.editorRef?.getScrollDom?.() || null,
  get canUndo() { return bodyRef.value?.canUndo ?? false },
  get canRedo() { return bodyRef.value?.canRedo ?? false },
  get previewMode() { return bodyRef.value?.previewMode },
  get showThumbnailsLocal() { return bodyRef.value?.showThumbnailsLocal },
  insertAtCursor: (...args: any[]) => bodyRef.value?.editorRef?.insertAtCursor?.(...args),
  getSelection: () => bodyRef.value?.editorRef?.getSelection?.() || '',
  undo: () => bodyRef.value?.editorRef?.undo?.(),
  redo: () => bodyRef.value?.editorRef?.redo?.(),
  clearHistory: () => bodyRef.value?.editorRef?.clearHistory?.(),
  scrollToCursor: () => bodyRef.value?.scrollToCursor?.(),
})
</script>

<style scoped>
.slides-pane-content { display: flex; flex-direction: column; flex: 1; min-height: 0; height: 100%; overflow: hidden; }
.slides-pane-content__title { flex: 0 0 auto; width: 100%; box-sizing: border-box; border: none; outline: none; background: transparent; color: var(--comp-text-pri); font: inherit; font-size: 1.45rem; font-weight: 700; letter-spacing: -.02em; padding: .35rem 16px .45rem; }
.slides-pane-content__title::placeholder { color: var(--comp-text-sec); opacity: .4; }
.slides-pane-content > :deep(.slides-body) { flex: 1; min-height: 0; }
</style>
