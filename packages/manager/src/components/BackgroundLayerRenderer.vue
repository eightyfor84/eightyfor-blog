<template>
  <div class="cms-bg-renderer" aria-hidden="true">
    <div
      v-for="(layer, index) in visibleLayers"
      :key="layer.id || index"
      class="cms-bg-layer"
      :style="containerStyle(layer)"
    >
      <template v-if="layer.type === 'image' && !usesBackground(layer)">
        <template v-if="(layer.src || layer.fallback) && !previewMediaPending(layer.src || layer.fallback)">
          <picture v-if="previewMediaWidths(layer.src || layer.fallback, 'hero').length">
            <source :srcset="previewMediaSrcset(layer.src || layer.fallback, 'avif', 'hero')" type="image/avif" sizes="100vw" />
            <source :srcset="previewMediaSrcset(layer.src || layer.fallback, 'webp', 'hero')" type="image/webp" sizes="100vw" />
            <img class="cms-bg-media" :src="normalizePreviewMediaUrl(layer.src || layer.fallback)" :style="mediaStyle(layer)" alt="" />
          </picture>
          <img v-else class="cms-bg-media" :src="normalizePreviewMediaUrl(layer.src || layer.fallback)" :style="mediaStyle(layer)" alt="" />
        </template>
      </template>
      <template v-else-if="layer.type === 'video'">
        <template v-if="layer.fallback && !previewMediaPending(layer.fallback)">
          <picture v-if="previewMediaWidths(layer.fallback, 'hero').length">
            <source :srcset="previewMediaSrcset(layer.fallback, 'avif', 'hero')" type="image/avif" sizes="100vw" />
            <source :srcset="previewMediaSrcset(layer.fallback, 'webp', 'hero')" type="image/webp" sizes="100vw" />
            <img class="cms-bg-media" :src="normalizePreviewMediaUrl(layer.fallback)" :style="mediaStyle(layer)" alt="" />
          </picture>
          <img v-else class="cms-bg-media" :src="normalizePreviewMediaUrl(layer.fallback)" :style="mediaStyle(layer)" alt="" />
        </template>
        <video
          class="cms-bg-media"
          :src="normalizePreviewMediaUrl(layer.src || '')"
          muted
          playsinline
          :loop="layer.loop !== false"
          :autoplay="layer.autoplay !== false"
          :style="mediaStyle(layer)"
        />
      </template>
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
import { computed, watch } from 'vue'
import { resolveMediaLayerStyle, type BackgroundLayer } from '@chronicle/shared/src/background'
import { normalizePreviewMediaUrl, previewCssImage, previewMediaPending, previewMediaSrcset, previewMediaWidths, primePreviewImageMeta } from '../utils/responsivePreview'

const props = defineProps<{ layers?: BackgroundLayer[] }>()

const visibleLayers = computed(() => (Array.isArray(props.layers) ? props.layers : []).filter(Boolean))
watch(visibleLayers, (layers) => {
  for (const layer of layers) {
    if (layer.type === 'image') {
      primePreviewImageMeta(layer.src)
      primePreviewImageMeta(layer.fallback)
    } else if (layer.type === 'video') {
      primePreviewImageMeta(layer.fallback)
    }
  }
}, { deep: true, immediate: true })

function usesBackground(layer: BackgroundLayer) {
  return layer.mode === 'tile' || layer.mode === 'custom'
}

function containerStyle(layer: BackgroundLayer): Record<string, string> {
  const opacity = String((layer.opacity ?? 100) / 100)
  if (!usesBackground(layer)) return { opacity }
  const url = layer.src || layer.fallback || ''
  const { backgroundImage: _original, ...rest } = resolveMediaLayerStyle(layer)
  return {
    opacity,
    ...rest,
    ...(previewMediaPending(url) ? {} : { backgroundImage: previewCssImage(url, 'hero') }),
  }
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
