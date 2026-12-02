<template>
  <div class="cms-bg-renderer" aria-hidden="true">
    <div
      v-for="(layer, index) in visibleLayers"
      :key="layer.id || index"
      class="cms-bg-layer"
      :style="containerStyle(layer)"
    >
      <img
        v-if="layer.type === 'image' && !usesBackground(layer)"
        class="cms-bg-media"
        :src="layer.src || layer.fallback || ''"
        :style="mediaStyle(layer)"
        alt=""
      />
      <video
        v-else-if="layer.type === 'video'"
        class="cms-bg-media"
        :src="layer.src || ''"
        muted
        playsinline
        :loop="layer.loop !== false"
        :autoplay="layer.autoplay !== false"
        :style="mediaStyle(layer)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Renders CMS background layers exactly like the Astro shell does.
 *
 * The CMS used to paint a single `--backend-bg-image`; the site renders a list
 * of layers with per-layer fit. Both now share `resolveMediaLayerStyle`, so a
 * studio background looks the same in the editor and on the site.
 */
import { computed } from 'vue'
import { resolveMediaLayerStyle, type BackgroundLayer } from '@chronicle/shared/src/background'

const props = defineProps<{ layers?: BackgroundLayer[] }>()

const visibleLayers = computed(() => (Array.isArray(props.layers) ? props.layers : []).filter(Boolean))

function usesBackground(layer: BackgroundLayer) {
  return layer.mode === 'tile' || layer.mode === 'custom'
}

function containerStyle(layer: BackgroundLayer): Record<string, string> {
  const opacity = String((layer.opacity ?? 100) / 100)
  return usesBackground(layer) ? { opacity, ...mediaStyle(layer) } : { opacity }
}

function mediaStyle(layer: BackgroundLayer): Record<string, string> {
  const style = resolveMediaLayerStyle(layer)
  return style
}
</script>

<style scoped>
.cms-bg-renderer {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
.cms-bg-layer {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
}
.cms-bg-media {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
