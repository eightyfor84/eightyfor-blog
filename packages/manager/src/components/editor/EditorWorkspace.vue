<template>
  <div class="editor-workspace-shell">
    <template v-for="(pane, index) in panes" :key="pane.id">
      <div
        v-if="index > 0"
        class="editor-workspace-resizer"
        title="Resize"
        @pointerdown.stop.prevent="$emit('resize-start', index, $event)"
      />
      <EditorPaneShell
        :title="pane.title"
        :width="pane.width"
        :active="pane.id === activeId"
        :drop-side="dropSide && dropSide.index === index ? dropSide.side : null"
        :dirty="pane.dirty"
        :saving="pane.saving"
        :error="pane.error"
        :stale="pane.stale"
        @activate="$emit('activate', pane.id)"
        @close="$emit('close', pane.id)"
        @dragstart="$emit('dragstart', pane.id, $event)"
        @dragend="$emit('dragend')"
        @dragover="$emit('dragover', pane.id, index, $event)"
        @drop="$emit('drop', pane.id, index)"
        @save="$emit('save-pane', pane.id)"
        @revert="$emit('revert-pane', pane.id)"
      >
        <component
          :is="pane.component"
          :ref="(el: any) => setPaneRef(pane.id, el)"
          v-bind="pane.props"
        />
      </EditorPaneShell>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import EditorPaneShell from './EditorPaneShell.vue'

export interface WorkspacePane {
  id: string
  title: string
  width: number
  component: any
  props: Record<string, any>
  dirty?: boolean
  saving?: boolean
  error?: string
  stale?: boolean
}

withDefaults(defineProps<{
  panes: WorkspacePane[]
  activeId: string
  dropSide?: { index: number; side: 'left' | 'right' } | null
}>(), {
  dropSide: null,
})

defineEmits<{  activate: [id: string]
  close: [id: string]
  dragstart: [id: string, event: DragEvent]
  dragend: []
  dragover: [id: string, index: number, event: DragEvent]
  drop: [id: string, index: number]
  'save-pane': [id: string]
  'revert-pane': [id: string]
  'resize-start': [index: number, event: PointerEvent]
}>()

const paneRefs = ref<Record<string, any>>({})
function setPaneRef(id: string, el: any) {
  if (el) paneRefs.value[id] = el
  else delete paneRefs.value[id]
}
function getPaneApi(id: string) { return paneRefs.value[id] || null }

defineExpose({ getPaneApi })
</script>

<style scoped>
.editor-workspace-shell { display: flex; flex-direction: row; flex: 1; min-height: 0; min-width: 0; height: 100%; overflow: hidden; }
.editor-workspace-resizer { position: relative; flex: 0 0 0; width: 0; z-index: 12; cursor: col-resize; }
.editor-workspace-resizer::before { content: ''; position: absolute; top: 0; bottom: 0; left: -4px; width: 8px; }
.editor-workspace-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: -0.5px; width: 1px; background: var(--border-color); transition: width .15s, background .15s, box-shadow .15s; }
.editor-workspace-resizer:hover::after { width: 2px; left: -1px; background: var(--comp-text-pri-hl); box-shadow: 0 0 8px 2px color-mix(in srgb, var(--comp-text-pri-hl) 45%, transparent); }
</style>
