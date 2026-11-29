<template>
  <div ref="previewRef" class="content-preview" :class="fontClass" tabindex="0" @scroll="$emit('scroll')">
    <div v-if="!hasContent" class="content-preview__empty">
      <p>{{ $t('editor.emptyArticle') }}</p>
      <p class="content-preview__hint">{{ $t('editor.emptyArticleHint') }}</p>
    </div>
    <MarkdownItPreview v-else :markdown="markdown" :cursorLine="cursorLine" class="preview-content" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import MarkdownItPreview from '../MarkdownItPreview.vue'

const props = withDefaults(defineProps<{ markdown: string; cursorLine?: number; fontClass?: string }>(), {
  cursorLine: 0,
  fontClass: 'font-sans',
})
defineEmits<{ scroll: [] }>()
const previewRef = ref<HTMLDivElement | null>(null)
const hasContent = computed(() => props.markdown.replace(/^---\n[\s\S]*?\n---\n\n?/, '').trim().length > 0)
defineExpose({ previewRef })
</script>

<style scoped>
.content-preview { flex: 1; min-height: 0; height: 100%; overflow: auto; background: var(--app-bg-pri); padding: 16px 16px 50vh; box-sizing: border-box; }
.content-preview__empty { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: var(--comp-text-sec); }
.content-preview__hint { margin-top: 4px; font-size: .85rem; opacity: .65; }
</style>
