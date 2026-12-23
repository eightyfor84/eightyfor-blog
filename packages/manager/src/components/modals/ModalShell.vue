<template>
  <!-- Teleport nested editors to body: fixed overlays otherwise use an ancestor
       modal's backdrop-filter as containing block and get clipped/narrowed. -->
  <Teleport to="body">
    <div class="modal-overlay" @click.self="$emit('close')">
      <div class="modal-content" :class="sizeClass">
        <div class="modal-header">
          <h3>{{ title }}</h3>
          <button class="close-btn" type="button" :title="closeLabel" @click="$emit('close')">
            <span class="icon-svg" v-html="closeIcon"></span>
          </button>
        </div>
        <div class="modal-body">
          <slot />
        </div>
        <div v-if="$slots.footer" class="modal-footer">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Icons } from '../../utils/icons'

const props = withDefaults(defineProps<{
  title: string
  size?: 'small' | 'large' | 'default'
  closeLabel?: string
}>(), {
  size: 'default',
  closeLabel: 'Close',
})

defineEmits<{ close: [] }>()

const closeIcon = Icons.close as string
const sizeClass = computed(() => props.size === 'default' ? '' : `modal-content--${props.size}`)
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 10020;
  display: grid;
  place-items: center;
  padding: 0;
  background: color-mix(in srgb, #000 58%, transparent);
  backdrop-filter: blur(10px) saturate(.9);
}
.modal-content {
  width: 760px;
  max-width: 92vw;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--border-color) 78%, transparent);
  background: color-mix(in srgb, var(--app-bg-sec) 92%, transparent);
  backdrop-filter: blur(24px) saturate(1.08);
  box-shadow: 0 28px 90px rgba(0, 0, 0, .32), 0 2px 8px rgba(0, 0, 0, .18);
  font-size: .9rem;
}
.modal-content--small { width: 460px; max-width: 92vw; }
.modal-content--large { width: 1040px; max-width: 92vw; }
.modal-header {
  height: auto;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid color-mix(in srgb, var(--border-color) 60%, transparent);
}
.modal-header h3 { margin: 0; font-size: .98rem; font-weight: 650; color: var(--comp-text-pri); }
.close-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--comp-text-sec);
  cursor: pointer;
}
.close-btn:hover { background: transparent; color: var(--comp-text-pri); }
.close-btn .icon-svg { width: 18px; height: 18px; }
.modal-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 18px; }
.modal-footer {
  flex: 0 0 auto;
  display: flex;
  justify-content: flex-end;
  gap: .5rem;
  padding: .7rem 1rem;
  border-top: 1px solid color-mix(in srgb, var(--border-color) 60%, transparent);
}
.modal-footer :deep(button) {
  min-height: 34px;
  padding: 0 15px;
  border-radius: 12px;
  font: inherit;
  font-size: .9rem;
  font-weight: 600;
  font-variation-settings: 'wght' 600;
}
</style>
