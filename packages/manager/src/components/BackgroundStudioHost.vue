<template>
  <Teleport to="body">
    <div v-if="state.open" class="bg-studio-overlay" @click.self="cancel">
      <div class="bg-studio-frame">
        <BackgroundStudio
          :initial="state.initial"
          :allow-video="state.allowVideo"
          fill
          @save="onSave"
          @cancel="cancel"
        />
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import BackgroundStudio from '../components/BackgroundStudio.vue'
import { closeBackgroundStudio, getBackgroundStudioState } from '../composables/useBackgroundStudio'

const state = getBackgroundStudioState()

function onSave(payload: any) {
  closeBackgroundStudio(payload)
}

function cancel() {
  closeBackgroundStudio(null)
}
</script>

<style scoped>
.bg-studio-overlay {
  position: fixed;
  inset: 0;
  z-index: 10050;
  padding: clamp(.75rem, 2.5vw, 2rem);
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
}
.bg-studio-frame {
  width: 100%;
  height: 100%;
}
.bg-studio-frame :deep(.bg-studio) {
  height: 100% !important;
  max-height: none;
  background: var(--app-bg-sec);
}
</style>
