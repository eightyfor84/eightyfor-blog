<template>
  <section
    class="editor-pane-shell"
    :class="{
      'is-active': active,
      'is-drop-left': dropSide === 'left',
      'is-drop-right': dropSide === 'right',
    }"
    :style="{ width: `${width}%` }"
    @pointerdown="$emit('activate')"
    @focusin="$emit('activate')"
    @dragover.prevent="$emit('dragover', $event)"
    @drop.prevent="$emit('drop')"
  >
    <header
      class="editor-pane-shell__head"
      draggable="true"
      @dragstart="$emit('dragstart', $event)"
      @dragend="$emit('dragend')"
    >
      <span class="editor-pane-shell__grip">⋮⋮</span>
      <strong class="editor-pane-shell__title">{{ title }}</strong>
      <span v-if="error" class="editor-pane-shell__error" :title="error">!</span>
      <span v-else-if="stale" class="editor-pane-shell__stale" :title="t('editor.pane.stale')">~</span>
      <button
        v-if="dirty || saving"
        type="button"
        class="editor-pane-shell__save"
        :class="{ 'is-saving': saving }"
        :title="saving ? 'Saving…' : 'Save changes'"
        @click.stop="confirmSave = true"
      >{{ saving ? '…' : '●' }}</button>
      <button type="button" class="editor-pane-shell__close" title="Close pane" @click.stop="$emit('close')">×</button>
    </header>
    <div v-if="confirmSave" class="pane-save-pop" @click.stop>
      <span>{{ t('editor.pane.saveConfirm') }}</span>
      <button type="button" class="pane-save-pop__ok" @click="confirmSave = false; $emit('save')">{{ t('editor.pane.save') }}</button>
      <button type="button" @click="confirmSave = false; $emit('revert')">{{ t('editor.pane.dontSave') }}</button>
      <button type="button" @click="confirmSave = false">{{ t('editor.pane.cancel') }}</button>
    </div>

    <div class="editor-pane-shell__body">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
withDefaults(defineProps<{
  title: string
  width: number
  active?: boolean
  dropSide?: 'left' | 'right' | null
  dirty?: boolean
  saving?: boolean
  error?: string
  stale?: boolean
}>(), {
  active: false,
  dropSide: null,
  dirty: false,
  saving: false,
  error: '',
  stale: false,
})

defineEmits<{
  activate: []
  close: []
  dragstart: [event: DragEvent]
  dragend: []
  dragover: [event: DragEvent]
  drop: []
  save: []
  revert: []
}>()

const confirmSave = ref(false)
</script>

<style scoped>
.editor-pane-shell { position: relative; display: flex; flex-direction: column; min-width: 220px; min-height: 0; flex: 0 0 auto; border-left: none; overflow: hidden; }
.editor-pane-shell:first-child { border-left: none; }
.editor-pane-shell__head { position: absolute; top: 4px; right: 4px; z-index: 8; display: flex; align-items: center; gap: .22rem; max-width: calc(100% - 8px); padding: .08rem .24rem; border: 1px solid color-mix(in srgb, var(--border-color) 70%, transparent); border-radius: 6px; background: color-mix(in srgb, var(--comp-bg) 60%, transparent); opacity: .5; backdrop-filter: blur(10px); cursor: grab; transition: opacity .15s; font-size: .68rem; }
.editor-pane-shell:hover .editor-pane-shell__head,
.editor-pane-shell__head:focus-within { opacity: 1; }
.editor-pane-shell__grip { font-size: .55rem; color: var(--comp-text-sec); }
.editor-pane-shell__title { font-size: .68rem; color: var(--comp-text-pri); white-space: nowrap; }
.editor-pane-shell__save { flex: 0 0 12px; width: 12px; height: 12px; border: none; background: transparent; color: var(--accent); cursor: pointer; font-size: .55rem; padding: 0; line-height: 12px; text-align: center; }
.editor-pane-shell__save.is-saving { opacity: .6; }
.editor-pane-shell__error { color: var(--status-error); font-size: .7rem; font-weight: 700; line-height: 1; }
.editor-pane-shell__stale { color: var(--status-warning, var(--accent)); font-size: .65rem; font-weight: 700; line-height: 1; }
.pane-save-pop { position: absolute; top: 28px; right: 4px; z-index: 30; display: flex; align-items: center; gap: .35rem; padding: .35rem .45rem; border: 1px solid var(--border-color); border-radius: 8px; background: color-mix(in srgb, var(--comp-bg) 92%, transparent); box-shadow: var(--shadow-elev-2); backdrop-filter: blur(12px); font-size: .7rem; color: var(--comp-text-sec); }
.pane-save-pop button { border: none; background: transparent; color: var(--comp-text-pri); cursor: pointer; font: inherit; font-size: .7rem; padding: .1rem .2rem; }
.pane-save-pop__ok { color: var(--accent) !important; }
.editor-pane-shell__close { flex: 0 0 14px; width: 14px; height: 14px; border: none; background: transparent; color: var(--comp-text-sec); cursor: pointer; opacity: 0; padding: 0; line-height: 14px; font-size: .72rem; text-align: center; }
.editor-pane-shell:hover .editor-pane-shell__close { opacity: 1; }
.editor-pane-shell__body { display: flex; flex-direction: column; flex: 1; min-height: 0; padding-top: 1.8rem; overflow: hidden; }
.editor-pane-shell.is-active .editor-pane-shell__head { border-color: color-mix(in srgb, var(--accent) 60%, var(--border-color)); box-shadow: 0 0 8px 1px color-mix(in srgb, var(--accent) 28%, transparent); opacity: 1; }
.editor-pane-shell.is-drop-left::before,
.editor-pane-shell.is-drop-right::before { content: ''; position: absolute; top: 0; bottom: 0; width: 3px; background: var(--accent); box-shadow: 0 0 12px 3px color-mix(in srgb, var(--accent) 70%, transparent); z-index: 20; pointer-events: none; }
.editor-pane-shell.is-drop-left::before { left: 0; }
.editor-pane-shell.is-drop-right::before { right: 0; }
</style>
