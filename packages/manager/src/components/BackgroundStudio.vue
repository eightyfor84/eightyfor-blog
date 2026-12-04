<template>
  <div class="bg-studio-wrap">
    <div class="bg-studio" :class="{ 'bg-studio--fill': fill }">
      <header class="bg-studio__header">
        <div>
          <h3>{{ t('backgroundEditor.title') }}</h3>
          <p>{{ t('backgroundEditor.layersHint') }}</p>
        </div>
      </header>

      <div class="bg-studio__body" :style="{ gridTemplateColumns: `${leftWidth}px 0px minmax(0, 1fr) 0px ${rightWidth}px` }">
        <aside class="bg-studio__layers">
          <div class="bg-studio__layers-head">
            <strong>{{ t('backgroundEditor.layers') }}</strong>
            <span>{{ layers.length }}</span>
          </div>
          <div
            v-for="(layer, index) in layers"
            :key="layer.id"
            class="bg-layer-row"
            :class="{ active: index === selectedIndex, 'is-hidden': isViewHidden(layer), 'drop-before': dragOverIndex === index && dropPosition === 'before', 'drop-after': dragOverIndex === index && dropPosition === 'after' }"
            role="button"
            tabindex="0"
            draggable="true"
            @click="selectedIndex = index"
            @keydown.enter="selectedIndex = index"
            @dragstart="onDragStart(index, $event)"
            @dragover="onDragOver(index, $event)"
            @dragleave="onDragLeave(index)"
            @drop="onDrop(index, $event)"
            @dragend="clearDrag"
          >
            <span class="bg-layer-row__drag" :title="t('backgroundEditor.dragToReorder')"><span class="icon-svg" v-html="Icons.grip" /></span>
            <span class="bg-layer-row__type" :title="layer.type"><span class="icon-svg" v-html="typeIcon(layer)" /></span>
            <span v-if="layer.displayMode === 'light' || layer.displayMode === 'dark'" class="bg-layer-row__mode" :class="`is-${layer.displayMode}`" :title="layer.displayMode === 'light' ? t('backgroundEditor.modeLight') : t('backgroundEditor.modeDark')"><span class="icon-svg" v-html="layer.displayMode === 'light' ? Icons.themeLight : Icons.themeDark" /></span>
            <span v-else class="bg-layer-row__mode is-both" />
            <span class="bg-layer-row__name">{{ layerLabel(layer) }}</span>
            <button type="button" class="bg-layer-row__icon" :title="isViewHidden(layer) ? t('backgroundEditor.show') : t('backgroundEditor.hide')" @click.stop="toggleVisible(layer)"><span class="icon-svg" v-html="isViewHidden(layer) ? Icons.eyeOff : Icons.eye" /></button>
            <button type="button" class="bg-layer-row__icon" :disabled="layer.type === 'video'" :title="t('backgroundEditor.duplicate')" @click.stop="duplicate(index)"><span class="icon-svg" v-html="Icons.copy" /></button>
            <button type="button" class="bg-layer-row__remove" :title="t('backgroundEditor.delete')" @click.stop="remove(index)"><span class="icon-svg" v-html="Icons.trash" /></button>
          </div>
          <div class="bg-studio__add">
            <button type="button" class="chr-fb-btn narrow studio-add-trigger" :title="t('backgroundEditor.addLayer')" @click="addMenuOpen = !addMenuOpen"><span class="icon-svg" v-html="Icons.plus" /></button>
            <div v-if="addMenuOpen" class="studio-add-menu">
              <button type="button" @click="chooseAdd('image')"><span class="icon-svg" v-html="Icons.image" /> {{ t('backgroundEditor.addImage') }}</button>
              <button type="button" :disabled="hasVideo" @click="chooseAdd('video')"><span class="icon-svg" v-html="Icons.video" /> {{ t('backgroundEditor.addVideo') }}</button>
              <button type="button" @click="chooseAdd('html')"><span class="icon-svg" v-html="Icons.fx" /> {{ t('backgroundEditor.addHtml') }}</button>
            </div>
          </div>
        </aside>
        <div class="studio-split" @pointerdown="startResize('left', $event)"></div>

        <section class="bg-studio__preview">
          <div class="studio-preview-toolbar segment-control-bar">
            <button type="button" class="segment-control-item" :class="{ active: previewTheme === 'light' }" :title="t('backgroundEditor.modeLight')" @click="previewTheme = 'light'"><span class="icon-svg" v-html="Icons.themeLight" /></button>
            <button type="button" class="segment-control-item" :class="{ active: previewTheme === 'dark' }" :title="t('backgroundEditor.modeDark')" @click="previewTheme = 'dark'"><span class="icon-svg" v-html="Icons.themeDark" /></button>
          </div>
          <div class="bg-studio__stage" :class="`preview-theme-${previewTheme}`" :style="previewStageStyle">
            <template v-for="layer in previewLayers" :key="layer.id">
              <div v-if="!isViewHidden(layer) && layer.type === 'image'" class="studio-layer studio-image" :class="themeClass(layer)" :style="{ opacity: (layer.opacity ?? 100) / 100, ...fitStyle(layer) }">
                <img v-if="(layer.src || layer.fallback) && !usesBackgroundFit(layer)" :src="layer.src || layer.fallback" :style="{ objectFit: imageFit(layer) }" alt="" />
              </div>
              <div v-else-if="!isViewHidden(layer) && layer.type === 'video'" class="studio-layer studio-video" :class="themeClass(layer)" :style="{ opacity: (layer.opacity ?? 100) / 100 }">
                <img v-if="layer.fallback" :src="layer.fallback" alt="" :style="videoFitStyle(layer)" />
                <video v-if="layer.src" :src="layer.src" muted :loop="layer.loop !== false" :autoplay="layer.autoplay !== false" playsinline :style="videoFitStyle(layer)" />
              </div>
              <div v-else-if="!isViewHidden(layer)" class="studio-layer studio-html" :class="[themeClass(layer), ...htmlClasses(layer)]" :style="htmlStyle(layer)">
                <div v-if="(layer.htmlType || 'fx') === 'texture' && textureSupportsScan(layer)" class="bg-texture-lines" :style="textureMaskStyle(layer)">
                  <div class="bg-texture-color"></div>
                  <div v-if="layer.scan" class="bg-texture-scan"></div>
                </div>
                <div v-if="(layer.htmlType || 'fx') === 'custom' && layer.html" class="bg-custom-html" v-html="layer.html"></div>
                <template v-if="(layer.htmlType || 'fx') === 'fx' && layer.preset === 'nexttale'">
                  <span v-for="n in 5" :key="n" :class="['nexttale-line', 'nexttale-line-' + n]" />
                </template>
              </div>
            </template>
            <div class="studio-preview-effects" :style="previewOverlayStyle"></div>
            <div v-if="!layers.length" class="bg-studio__empty">{{ t('backgroundEditor.noLayers') }}</div>
          </div>
        </section>

        <div class="studio-split" @pointerdown="startResize('right', $event)"></div>
        <section class="bg-studio__inspector">
          <template v-if="selectedLayer">
            <div class="studio-field">
              <label>{{ t('backgroundEditor.layerType') }}</label>
              <strong class="studio-type">{{ selectedLayer.type }}</strong>
            </div>
            <div class="studio-field">
              <label>{{ t('backgroundEditor.displayMode') }}</label>
              <select v-model="selectedLayer.displayMode">
                <option value="both">{{ t('backgroundEditor.modeBoth') }}</option>
                <option value="light">{{ t('backgroundEditor.modeLight') }}</option>
                <option value="dark">{{ t('backgroundEditor.modeDark') }}</option>
              </select>
            </div>
            <div class="studio-field">
              <label>{{ t('backgroundEditor.opacity') }} <span>{{ selectedLayer.opacity ?? 100 }}%</span></label>
              <!-- `:value` rather than v-model: the stored layer may omit
                   opacity, and an undefined range value renders at the middle
                   of the track while the label says 100%. -->
              <input :value="selectedLayer.opacity ?? 100" type="range" min="0" max="100" step="1" @input="selectedLayer.opacity = Number(($event.target as HTMLInputElement).value)" />
            </div>

            <template v-if="selectedLayer.type === 'image' || selectedLayer.type === 'video'">
              <div class="studio-field">
                <label>{{ t('backgroundEditor.fitMode') }}</label>
                <select v-model="selectedLayer.mode">
                  <option value="cover">{{ t('backgroundEditor.fitCover') }}</option>
                  <option value="contain">{{ t('backgroundEditor.fitContain') }}</option>
                  <option value="fill">{{ t('backgroundEditor.fitFill') }}</option>
                  <option value="tile">{{ t('backgroundEditor.fitTile') }}</option>
                  <option value="custom">{{ t('backgroundEditor.fitCustom') }}</option>
                </select>
              </div>
              <template v-if="selectedLayer.mode === 'custom'">
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.posX') }} <span>{{ selectedLayer.posX ?? 50 }}%</span></label>
                  <input :value="selectedLayer.posX ?? 50" type="range" min="0" max="100" step="1" @input="selectedLayer.posX = Number(($event.target as HTMLInputElement).value)" />
                </div>
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.posY') }} <span>{{ selectedLayer.posY ?? 50 }}%</span></label>
                  <input :value="selectedLayer.posY ?? 50" type="range" min="0" max="100" step="1" @input="selectedLayer.posY = Number(($event.target as HTMLInputElement).value)" />
                </div>
              </template>
              <div
                v-if="selectedLayer.mode === 'custom' || selectedLayer.mode === 'tile'"
                class="studio-field"
              >
                <label>{{ t('backgroundEditor.fitSize') }} <span>{{ selectedLayer.size ?? 100 }}%</span></label>
                <input :value="selectedLayer.size ?? 100" type="range" min="10" max="200" step="1" @input="selectedLayer.size = Number(($event.target as HTMLInputElement).value)" />
              </div>
            </template>

            <template v-if="selectedLayer.type === 'image'">
              <div class="studio-field">
                <label>{{ t('backgroundEditor.image') }}</label>
                <div class="studio-pick">
                  <input :value="selectedLayer.src || ''" readonly :placeholder="t('backgroundEditor.notSet')" />
                  <button type="button" class="chr-fb-btn narrow" @click="pick('src', 'image')">{{ t('backgroundEditor.choose') }}</button>
                </div>
              </div>
              <div class="studio-field">
                <label>{{ t('backgroundEditor.fallback') }}</label>
                <div class="studio-pick">
                  <input :value="selectedLayer.fallback || ''" readonly :placeholder="t('backgroundEditor.notSet')" />
                  <button type="button" class="chr-fb-btn narrow" @click="pick('fallback', 'image')">{{ t('backgroundEditor.choose') }}</button>
                </div>
              </div>
            </template>

            <template v-else-if="selectedLayer.type === 'video'">
              <div class="studio-field">
                <label>{{ t('backgroundEditor.video') }}</label>
                <div class="studio-pick">
                  <input :value="selectedLayer.src || ''" readonly :placeholder="t('backgroundEditor.notSet')" />
                  <button type="button" class="chr-fb-btn narrow" @click="pick('src', 'video')">{{ t('backgroundEditor.choose') }}</button>
                </div>
              </div>
              <div class="studio-field">
                <label>{{ t('backgroundEditor.fallback') }}</label>
                <div class="studio-pick">
                  <input :value="selectedLayer.fallback || ''" readonly :placeholder="t('backgroundEditor.notSet')" />
                  <button type="button" class="chr-fb-btn narrow" @click="pick('fallback', 'image')">{{ t('backgroundEditor.choose') }}</button>
                </div>
              </div>
              <label class="studio-check"><input v-model="selectedLayer.autoplay" type="checkbox" /> {{ t('backgroundEditor.autoplay') }}</label>
              <label class="studio-check"><input v-model="selectedLayer.loop" type="checkbox" /> {{ t('backgroundEditor.loop') }}</label>
              <div class="studio-field">
                <label>{{ t('backgroundEditor.videoPlaybackRate') }} <span>{{ Number(selectedLayer.playbackRate ?? 1) }}×</span></label>
                <input type="range" min="0.25" max="3" step="0.25" :value="Number(selectedLayer.playbackRate ?? 1)" @input="selectedLayer.playbackRate = Number(($event.target as HTMLInputElement).value)" />
              </div>
            </template>

            <template v-else>
              <div class="studio-field">
                <label>{{ t('backgroundEditor.htmlType') }}</label>
                <select :value="selectedLayer.htmlType || 'fx'" @change="setHtmlType(selectedLayer, ($event.target as HTMLSelectElement).value as BackgroundHtmlType)">
                  <option v-for="kind in HTML_TYPES" :key="kind.id" :value="kind.id">{{ localeLabel(kind.label) }}</option>
                </select>
              </div>
              <template v-if="(selectedLayer.htmlType || 'fx') === 'texture'">
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.texture') }}</label>
                  <select v-model="selectedLayer.texture">
                    <option v-for="texture in HTML_TEXTURES" :key="texture.id" :value="texture.id">{{ localeLabel(texture.label) }}</option>
                  </select>
                </div>
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.color') }}</label>
                  <div class="studio-color-row">
                    <input type="color" :value="colorHex(paramValue(selectedLayer, { key: 'color1', default: '#94a3b8' }), '#94a3b8')" @input="setLayerColor(selectedLayer, 'color1', $event)" />
                    <input class="studio-color-value" type="text" :value="String(paramValue(selectedLayer, { key: 'color1', default: '#94a3b8' }) || '')" :placeholder="t('backgroundEditor.transparent')" spellcheck="false" @change="setLayerColorText(selectedLayer, 'color1', $event)" />
                    <button type="button" class="studio-color-clear" :title="t('backgroundEditor.clearColor')" @click="setParam(selectedLayer, 'color1', '')"><span class="icon-svg" v-html="Icons.close" /></button>
                  </div>
                </div>
                <div v-for="param in textureParams(selectedLayer)" :key="param.key" class="studio-field">
                  <label>{{ localeLabel(param.label) }} <span v-if="param.type === 'range'">{{ paramValue(selectedLayer, param) }}{{ param.unit || '' }}</span></label>
                  <input v-if="param.type === 'range'" type="range" :min="param.min" :max="param.max" :step="param.step" :value="paramValue(selectedLayer, param)" @input="setParam(selectedLayer, param.key, Number(($event.target as HTMLInputElement).value))" />
                  <div v-if="param.key === 'rotation'" class="studio-angle-row">
                    <button type="button" v-for="delta in [-90, -45, 45, 90]" :key="delta" @click="nudgeTextureRotation(selectedLayer, delta)">{{ delta > 0 ? `+${delta}°` : `${delta}°` }}</button>
                  </div>
                </div>
                <template v-if="textureSupportsScan(selectedLayer)">
                  <label class="studio-check"><input v-model="selectedLayer.scan" type="checkbox" /> {{ t('backgroundEditor.scanHighlight') }}</label>
                  <template v-if="selectedLayer.scan">
                    <div class="studio-field">
                      <label>{{ t('backgroundEditor.scanDirection') }} <span>{{ Number(paramValue(selectedLayer, { key: 'angle', default: 0 })) }}deg</span></label>
                      <input type="range" min="0" max="360" step="1" :value="paramValue(selectedLayer, { key: 'angle', default: 0 })" @input="setParam(selectedLayer, 'angle', Number(($event.target as HTMLInputElement).value))" />
                      <div class="studio-angle-row">
                        <button type="button" v-for="delta in [-90, -45, 45, 90]" :key="delta" @click="nudgeAngle(selectedLayer, delta)">{{ delta > 0 ? `+${delta}°` : `${delta}°` }}</button>
                      </div>
                    </div>
                    <div class="studio-field">
                      <label>{{ t('backgroundEditor.scanSpeed') }} <span>{{ Number(paramValue(selectedLayer, { key: 'speed', default: 4 })) }}s</span></label>
                      <input type="range" min="1" max="12" step="0.5" :value="paramValue(selectedLayer, { key: 'speed', default: 4 })" @input="setParam(selectedLayer, 'speed', Number(($event.target as HTMLInputElement).value))" />
                    </div>
                    <div class="studio-field">
                      <label>{{ t('backgroundEditor.scanWidth') }} <span>{{ Number(paramValue(selectedLayer, { key: 'width', default: 25 })) }}%</span></label>
                      <input type="range" min="5" max="100" step="1" :value="paramValue(selectedLayer, { key: 'width', default: 25 })" @input="setParam(selectedLayer, 'width', Number(($event.target as HTMLInputElement).value))" />
                    </div>
                    <div class="studio-field">
                      <label>{{ t('backgroundEditor.scanColor') }}</label>
                      <div class="studio-color-row">
                        <input type="color" :value="scanColorHex(selectedLayer)" @input="setLayerColor(selectedLayer, 'scanColor', $event)" />
                        <input class="studio-color-value" type="text" :value="String(paramValue(selectedLayer, { key: 'scanColor', default: 'rgba(255,255,255,0.85)' }))" :placeholder="t('backgroundEditor.transparent')" spellcheck="false" @change="setScanColorText(selectedLayer, $event)" />
                        <button type="button" class="studio-color-clear" :title="t('backgroundEditor.clearColor')" @click="setParam(selectedLayer, 'scanColor', '')"><span class="icon-svg" v-html="Icons.close" /></button>
                      </div>
                    </div>
                  </template>
                </template>
              </template>
              <template v-else-if="(selectedLayer.htmlType || 'fx') === 'fx'">
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.preset') }}</label>
                  <select v-model="selectedLayer.preset">
                    <option v-for="preset in HTML_PRESETS" :key="preset.id" :value="preset.id">{{ localeLabel(preset.label) }}</option>
                  </select>
                </div>
                <div v-for="param in presetParams(selectedLayer)" :key="param.key" class="studio-field">
                  <label v-if="param.type !== 'toggle'">{{ localeLabel(param.label) }} <span v-if="param.type === 'range'">{{ paramValue(selectedLayer, param) }}{{ param.unit || '' }}</span></label>
                  <div v-if="param.type === 'color'" class="studio-color-row">
                    <input type="color" :value="colorHex(paramValue(selectedLayer, param))" @input="setLayerColor(selectedLayer, param.key, $event)" />
                    <input class="studio-color-value" type="text" :value="String(paramValue(selectedLayer, param) || '')" :placeholder="t('backgroundEditor.transparent')" spellcheck="false" @change="setLayerColorText(selectedLayer, param.key, $event)" />
                    <button type="button" class="studio-color-clear" :title="t('backgroundEditor.clearColor')" @click="setParam(selectedLayer, param.key, '')"><span class="icon-svg" v-html="Icons.close" /></button>
                  </div>
                  <label v-else-if="param.type === 'toggle'" class="studio-check">
                    <input type="checkbox" :checked="isToggleOn(paramValue(selectedLayer, param))" @change="setParam(selectedLayer, param.key, ($event.target as HTMLInputElement).checked)" />
                    {{ localeLabel(param.label) }}
                  </label>
                  <input v-else type="range" :min="param.min" :max="param.max" :step="param.step" :value="paramValue(selectedLayer, param)" @input="setParam(selectedLayer, param.key, Number(($event.target as HTMLInputElement).value))" />
                </div>
              </template>
              <template v-else-if="(selectedLayer.htmlType || 'fx') === 'overlay'">
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.color') }}</label>
                  <div class="studio-color-row">
                    <input type="color" :value="colorHex(paramValue(selectedLayer, { key: 'overlayColor', default: '' }))" @input="setLayerColor(selectedLayer, 'overlayColor', $event)" />
                    <input class="studio-color-value" type="text" :value="String(paramValue(selectedLayer, { key: 'overlayColor', default: '' }) || '')" :placeholder="t('backgroundEditor.transparent')" spellcheck="false" @change="setLayerColorText(selectedLayer, 'overlayColor', $event)" />
                    <button type="button" class="studio-color-clear" :title="t('backgroundEditor.clearColor')" @click="setParam(selectedLayer, 'overlayColor', '')"><span class="icon-svg" v-html="Icons.close" /></button>
                  </div>
                </div>
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.opacity') }} <span>{{ Number(paramValue(selectedLayer, { key: 'overlayOpacity', default: 0 })) }}%</span></label>
                  <input type="range" min="0" max="100" step="1" :value="paramValue(selectedLayer, { key: 'overlayOpacity', default: 0 })" @input="setParam(selectedLayer, 'overlayOpacity', Number(($event.target as HTMLInputElement).value))" />
                </div>
                <div class="studio-field">
                  <label>{{ t('backgroundEditor.blur') }} <span>{{ Number(paramValue(selectedLayer, { key: 'overlayBlur', default: 0 })) }}px</span></label>
                  <input type="range" min="0" max="60" step="1" :value="paramValue(selectedLayer, { key: 'overlayBlur', default: 0 })" @input="setParam(selectedLayer, 'overlayBlur', Number(($event.target as HTMLInputElement).value))" />
                </div>
              </template>
              <div v-else class="studio-field">
                <label>{{ t('backgroundEditor.customHtml') }}</label>
                <textarea v-model="selectedLayer.html" rows="7" spellcheck="false" :placeholder="t('backgroundEditor.customHtmlPlaceholder')"></textarea>
              </div>
            </template>

            <details class="studio-overlay">
              <summary>{{ t('backgroundEditor.effects') }}</summary>
              <div class="studio-field">
                <label>{{ t('backgroundEditor.blur') }} <span>{{ meta.blur || 0 }}px</span></label>
                <input :value="Number(meta.blur || 0)" type="range" min="0" max="60" step="1" @input="meta.blur = Number(($event.target as HTMLInputElement).value)" />
              </div>
            </details>
          </template>
        </section>
      </div>

      <footer class="bg-studio__actions">
        <button type="button" class="chr-fb-btn" @click="reset">{{ t('backgroundEditor.revert') }}</button>
        <button type="button" class="chr-fb-btn" @click="emit('cancel')">{{ t('settings.cancel') }}</button>
        <button type="button" class="chr-fb-btn primary" @click="save">{{ t('settings.save') }}</button>
      </footer>
    </div>

    <div v-if="picker.open" class="bg-studio-picker" @click.self="picker.open = false">
      <div class="bg-studio-picker__box">
        <header><strong>{{ picker.label }}</strong><button type="button" @click="picker.open = false">×</button></header>
        <FilePicker
          selection-mode="single"
          :restricted-types="[picker.kind]"
          :allow-upload="true"
          @select="onPick"
          @cancel="picker.open = false"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FilePicker from './FilePicker.vue'
import { Icons } from '../utils/icons'
import { HTML_PRESETS, HTML_TEXTURES, HTML_TYPES, normalizeBackgroundLayers, resolvePresetParams, resolveTextureParams, textureMaskSize, textureMaskUrl, type BackgroundHtmlType, type BackgroundLayer, type BackgroundLayerType } from '@chronicle/shared/src/background'

interface StudioLayer extends BackgroundLayer { id: string }

const props = defineProps<{ initial?: any; allowVideo?: boolean; fill?: boolean }>()
const emit = defineEmits<{ save: [payload: any]; cancel: [] }>()
const { t, locale } = useI18n()

let seq = 0
const nextId = () => `layer-${Date.now().toString(36)}-${(seq += 1)}`
/**
 * Site-background meta. Top-level overlay/video keys are legacy: overlays are
 * layers now, and video options live on the video layer. Strip them so a save
 * doesn't write them back.
 */
function cleanMeta(source: Record<string, any> | null | undefined): Record<string, any> {
  if (!source) return {}
  const {
    overlayLightColor, overlayLightOpacity, overlayDarkColor, overlayDarkOpacity,
    overlayColor, overlayOpacity,
    videoAutoplay, videoLoop, videoPlaybackRate,
    ...rest
  } = source
  return rest
}
const meta = ref<Record<string, any>>(cleanMeta(props.initial))
const layers = ref<StudioLayer[]>(createLayers())
const selectedIndex = ref(0)
const leftWidth = ref(220)
const rightWidth = ref(280)
const previewTheme = ref<'light' | 'dark'>('light')
const previewStageStyle = computed(() => {
  const isLight = previewTheme.value === 'light'
  const configured = String(meta.value[isLight ? 'baseColorLight' : 'baseColorDark'] || '').trim()
  return {
    background: configured || `var(--app-bg-${isLight ? 'light' : 'dark'}, ${isLight ? '#f9f9f9' : '#121212'})`,
  }
})
function textureMaskStyle(layer: StudioLayer) {
  const density = Number(resolveTextureParams(layer.texture, layer.params || {}).density || 0)
  const url = textureMaskUrl(layer.texture, density)
  const size = textureMaskSize(layer.texture, density)
  const sphere = layer.texture === 'sphere'
  return {
    maskImage: `url("${url}")`,
    WebkitMaskImage: `url("${url}")`,
    maskSize: size,
    WebkitMaskSize: size,
    maskRepeat: sphere ? 'no-repeat' : 'repeat',
    WebkitMaskRepeat: sphere ? 'no-repeat' : 'repeat',
    maskPosition: sphere ? 'center' : '0 0',
    WebkitMaskPosition: sphere ? 'center' : '0 0',
  }
}
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)
const dropPosition = ref<'before' | 'after'>('after')
const addMenuOpen = ref(false)
const hiddenLayerIds = ref<string[]>([])
let resizeSide: 'left' | 'right' | null = null
let resizeStartX = 0
let resizeStartWidth = 0
const selectedLayer = computed(() => layers.value[selectedIndex.value] || null)
// Layers are stored top-first; the preview paints bottom-first.
const previewLayers = computed(() => [...layers.value].reverse())
const hasVideo = computed(() => layers.value.some(layer => layer.type === 'video'))
const picker = ref<{ open: boolean; layer: StudioLayer | null; slot: 'src' | 'fallback'; kind: 'image' | 'video'; label: string }>({
  open: false,
  layer: null,
  slot: 'src',
  kind: 'image',
  label: '',
})

function createLayers(): StudioLayer[] {
  const existing = normalizeBackgroundLayers(props.initial?.layers) as StudioLayer[]
  if (existing.length) return existing.map((layer, index) => ({ ...layer, id: layer.id || `layer-${index}`, displayMode: layer.displayMode || 'both' }))
  const legacy: StudioLayer[] = []
  if (props.initial?.customHtml) legacy.push({ id: nextId(), type: 'html', preset: 'none', html: props.initial.customHtml })
  if (props.initial?.videoUrl) legacy.push({ id: nextId(), type: 'video', src: props.initial.videoUrl, fallback: props.initial.fallback })
  if (props.initial?.url) legacy.push({ id: nextId(), type: 'image', src: props.initial.url, fallback: props.initial.fallback })
  return legacy
}

function layerLabel(layer: StudioLayer): string {
  if (layer.type !== 'html') return layer.src || t('backgroundEditor.notSet')
  // The row label follows htmlType: a texture or an overlay has no fx preset,
  // so looking one up made every non-fx layer read as the "none" preset.
  const kind = layer.htmlType || 'fx'
  if (kind === 'texture') {
    const name = localeLabel(HTML_TEXTURES.find((texture: any) => texture.id === (layer.texture || 'none'))?.label)
    const base = t('backgroundEditor.htmlTypeTexture') || 'Texture'
    return name ? base + ': ' + name : base
  }
  if (kind === 'overlay') return t('backgroundEditor.htmlTypeOverlay') || 'Overlay'
  if (kind === 'custom') return t('backgroundEditor.customHtml') || 'Custom HTML'
  return localeLabel(HTML_PRESETS.find(preset => preset.id === (layer.preset || 'none'))?.label) || 'HTML'
}

function localeLabel(label?: { en: string; 'zh-CN': string }): string {
  if (!label) return ''
  return locale.value === 'zh-CN' ? label['zh-CN'] : label.en
}

function add(type: BackgroundLayerType) {
  if (type === 'video' && hasVideo.value) return
  layers.value.unshift({
    id: nextId(),
    type,
    ...(type === 'video' ? { autoplay: true, loop: true, playbackRate: 1 } : {}),
    ...(type === 'html' ? { htmlType: 'fx', preset: 'aurora', texture: 'none', params: {}, html: '' } : {}),
  })
  selectedIndex.value = 0
}

function setHtmlType(layer: StudioLayer, type: BackgroundHtmlType) {
  layer.htmlType = type
  if (type === 'texture') {
    layer.texture = layer.texture && layer.texture !== 'none' ? layer.texture : 'dots'
    // A texture is not a preset; keeping `aurora` here made the shell paint the
    // texture layer as a second aurora.
    layer.preset = 'none'
  } else if (type === 'fx') {
    layer.preset = layer.preset && layer.preset !== 'none' ? layer.preset : 'aurora'
    layer.texture = 'none'
  } else if (type === 'overlay') {
    layer.params = { ...(layer.params || {}), overlayColor: '', overlayOpacity: 0, overlayBlur: 0 }
  }
}

function chooseAdd(type: BackgroundLayerType) {
  add(type)
  addMenuOpen.value = false
}

function typeIcon(layer: StudioLayer): string {
  if (layer.type === 'video') return Icons.video
  if (layer.type === 'html') return Icons.fx
  return Icons.image
}

function remove(index: number) {
  // Deleting a layer is destructive (its src/params leave the payload), so ask first.
  const label = layers.value[index]?.type || 'layer'
  if (typeof window !== 'undefined' && !window.confirm(t('backgroundEditor.confirmRemove', { type: label }))) return
  layers.value.splice(index, 1)
  if (selectedIndex.value >= layers.value.length) selectedIndex.value = Math.max(0, layers.value.length - 1)
}

function move(index: number, delta: number) {
  const next = index + delta
  if (next < 0 || next >= layers.value.length) return
  const [layer] = layers.value.splice(index, 1)
  layers.value.splice(next, 0, layer)
  selectedIndex.value = next
}

function onDragStart(index: number, event: DragEvent) {
  dragIndex.value = index
  dragOverIndex.value = null
  event.dataTransfer?.setData('text/plain', String(index))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragOver(index: number, event: DragEvent) {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  dragOverIndex.value = index
  dropPosition.value = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

function onDragLeave(index: number) {
  if (dragOverIndex.value === index) dragOverIndex.value = null
}

function clearDrag() {
  dragIndex.value = null
  dragOverIndex.value = null
}

function onDrop(index: number, event: DragEvent) {
  event.preventDefault()
  const from = dragIndex.value
  clearDrag()
  if (from === null || from === index) return
  const insertAfter = dropPosition.value === 'after'
  let target = index + (insertAfter ? 1 : 0)
  if (from < target) target -= 1
  const [layer] = layers.value.splice(from, 1)
  layers.value.splice(target, 0, layer)
  selectedIndex.value = target
}

function isViewHidden(layer: StudioLayer): boolean {
  return hiddenLayerIds.value.includes(layer.id)
}

function toggleVisible(layer: StudioLayer) {
  hiddenLayerIds.value = isViewHidden(layer)
    ? hiddenLayerIds.value.filter(id => id !== layer.id)
    : [...hiddenLayerIds.value, layer.id]
}

function duplicate(index: number) {
  const source = layers.value[index]
  if (!source || source.type === 'video') return
  const copy: StudioLayer = { ...JSON.parse(JSON.stringify(source)), id: nextId() }
  layers.value.splice(index + 1, 0, copy)
  selectedIndex.value = index + 1
}

function themeClass(layer: StudioLayer) {
  return layer.displayMode === 'light' ? 'studio-layer--light-only' : layer.displayMode === 'dark' ? 'studio-layer--dark-only' : ''
}

function startResize(side: 'left' | 'right', event: PointerEvent) {
  resizeSide = side
  resizeStartX = event.clientX
  resizeStartWidth = side === 'left' ? leftWidth.value : rightWidth.value
  event.preventDefault()
  window.addEventListener('pointermove', onResize)
  window.addEventListener('pointerup', stopResize, { once: true })
}

function onResize(event: PointerEvent) {
  const delta = event.clientX - resizeStartX
  if (resizeSide === 'left') {
    leftWidth.value = Math.min(360, Math.max(160, resizeStartWidth + delta))
  } else if (resizeSide === 'right') {
    rightWidth.value = Math.min(440, Math.max(220, resizeStartWidth - delta))
  }
}

function stopResize() {
  resizeSide = null
  window.removeEventListener('pointermove', onResize)
}

onBeforeUnmount(() => window.removeEventListener('pointermove', onResize))

function imageFit(layer: StudioLayer): 'cover' | 'contain' | 'fill' {
  if (layer.mode === 'contain') return 'contain'
  if (layer.mode === 'fill') return 'fill'
  return 'cover'
}

/** Tile/custom cannot be expressed with object-fit; the layer paints a background instead. */
function usesBackgroundFit(layer: StudioLayer): boolean {
  return layer.mode === 'tile' || layer.mode === 'custom'
}

/** Background styles for tile/custom image layers, mirroring the template renderer. */
function fitStyle(layer: StudioLayer): Record<string, string> {
  const url = layer.src || layer.fallback || ''
  if (!url || !usesBackgroundFit(layer)) return {}
  const size = Number(layer.size ?? 100)
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${size}%`,
    backgroundPosition:
      layer.mode === 'custom' ? `${layer.posX ?? 50}% ${layer.posY ?? 50}%` : '0 0',
    backgroundRepeat: layer.mode === 'tile' ? 'repeat' : 'no-repeat',
  }
}

/** Video custom fit: keep the frame covering, then pan and scale it. */
function videoFitStyle(layer: StudioLayer): Record<string, string> {
  if (layer.mode === 'custom') {
    return {
      objectFit: 'cover',
      objectPosition: `${layer.posX ?? 50}% ${layer.posY ?? 50}%`,
      transform: `scale(${Number(layer.size ?? 100) / 100})`,
    }
  }
  return { objectFit: imageFit(layer) }
}

function htmlClasses(layer: StudioLayer): string[] {
  const type = layer.htmlType || 'fx'
  if (type === 'fx') {
    const animated = resolvePresetParams(layer.preset, layer.params || {}).animated === true
    return [`bg-preset-${layer.preset || 'none'}`, ...(animated ? ['is-animated'] : [])]
  }
  if (type === 'texture') return [`bg-texture-${layer.texture || 'none'}`]
  if (type === 'overlay') return ['bg-html-overlay']
  return ['bg-html-custom']
}

function htmlStyle(layer: StudioLayer) {  const resolved = resolvePresetParams(layer.preset, layer.params || {})
  const type = layer.htmlType || 'fx'
  const fallbackColor = type === 'texture' ? '#94a3b8' : 'transparent'
  const color1 = type === 'texture'
    ? String(layer.params?.color1 ?? fallbackColor)
    : String(resolved.color1 ?? resolved.color ?? layer.color ?? fallbackColor)
  const color2 = String(resolved.color2 ?? layer.color2 ?? color1)
  const color3 = String(resolved.color3 ?? color2)
  const angle = Number(resolved.angle ?? 135)
  const density = Number(resolved.density ?? 3)
  const scan = resolveTextureParams(layer.texture, layer.params || {})
  const scanAngle = Number(scan.angle ?? 0)
  const scanSpeed = Math.max(1, Number(scan.speed ?? 4))
  const scanWidth = Number(scan.width ?? 25)
  const textureRotation = Number(scan.rotation ?? 0)
  const scale = Number(resolved.scale ?? 100)
  const speed = Math.max(0.25, Number(resolved.speed ?? 1))
  return {
    opacity: (layer.opacity ?? 100) / 100,
    '--bg-preset-color1': color1 || 'transparent',
    '--bg-preset-color2': color2 || color1 || 'transparent',
    '--bg-preset-color3': color3 || color1 || 'transparent',
    '--bg-preset-angle': `${angle}deg`,
    '--bg-preset-density': `${density}px`,
    '--bg-preset-scale': String(scale / 100),
    '--bg-preset-duration': `${18 / speed}s`,
    '--bg-scan-angle': `${scanAngle}deg`,
    '--bg-scan-duration': `${scanSpeed}s`,
    '--bg-spot-x': `${Number(resolved.x ?? 50)}%`,
    '--bg-spot-y': `${Number(resolved.y ?? 35)}%`,
    '--bg-spot-color': String(resolved.color ?? resolved.color1 ?? 'transparent'),
    '--bg-spot-radius': String(Math.max(1, Number(resolved.radius ?? 45))),
    '--bg-spot-radius-pct': `${Number(resolved.radius ?? 45)}%`,
    '--bg-spot-intensity': `${Number(resolved.intensity ?? 80)}%`,
    '--bg-spot-amp': String(Math.max(0, Math.min(1, Number(resolved.amplitude ?? 20) / 100))),
    '--bg-spot-duration': `${4 / Math.max(0.25, Number(resolved.speed ?? 1))}s`,
    '--bg-scan-width': `${scanWidth}%`,
    '--bg-scan-half': `${scanWidth / 2}%`,
    '--bg-scan-color': String(layer.params?.scanColor || 'rgba(255,255,255,0.85)'),
    '--bg-texture-rotation': `${textureRotation}deg`,
    '--bg-html-color': String(layer.params?.overlayColor || 'transparent'),
    '--bg-html-opacity': String(layer.params?.overlayOpacity ?? 0),
    '--bg-html-blur': `${Number(layer.params?.overlayBlur ?? 0)}px`,
  } as Record<string, string | number>
}

function presetParams(layer: StudioLayer) {
  return HTML_PRESETS.find(item => item.id === (layer.preset || 'none'))?.params || []
}

function textureParams(layer: StudioLayer) {
  return HTML_TEXTURES.find(item => item.id === (layer.texture || 'none'))?.params || []
}

function textureSupportsScan(layer: StudioLayer): boolean {
  return HTML_TEXTURES.find(item => item.id === (layer.texture || 'none'))?.supportsScan === true
}

function paramValue(layer: StudioLayer, param: { key: string; default: string | number | boolean }): string | number | boolean {
  if (layer.params && layer.params[param.key] !== undefined) return layer.params[param.key]
  if (param.key === 'color1' && layer.color) return layer.color
  if (param.key === 'color2' && layer.color2) return layer.color2
  if (param.key === 'color' && layer.color) return layer.color
  return param.default
}

function isToggleOn(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true'
}

function setParam(layer: StudioLayer, key: string, value: string | number | boolean) {
  layer.params = { ...(layer.params || {}), [key]: value }
}

function nudgeAngle(layer: StudioLayer, delta: number) {
  const current = Number(paramValue(layer, { key: 'angle', default: 0 }))
  setParam(layer, 'angle', ((current + delta) % 360 + 360) % 360)
}

function nudgeTextureRotation(layer: StudioLayer, delta: number) {
  const current = Number(paramValue(layer, { key: 'rotation', default: 0 }))
  setParam(layer, 'rotation', ((current + delta) % 360 + 360) % 360)
}

function setLayerColor(layer: StudioLayer, key: string, event: Event) {
  setParam(layer, key, (event.target as HTMLInputElement).value)
}

function setLayerColorText(layer: StudioLayer, key: string, event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (!value) {
    setParam(layer, key, '')
    return
  }
  if (typeof CSS !== 'undefined' && CSS.supports('color', value)) setParam(layer, key, value)
  else input.value = String(paramValue(layer, { key, default: '' }) || '')
}

function colorHex(value: unknown, fallback = '#000000'): string {
  const text = String(value || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text
  if (/^#[0-9a-fA-F]{8}$/.test(text)) return text.slice(0, 7)
  const rgb = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map(part => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('')}`
  return fallback
}

function scanColorHex(layer: StudioLayer): string {
  return colorHex(layer.params?.scanColor, '#ffffff')
}

function setScanColorText(layer: StudioLayer, event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (!value) {
    setParam(layer, 'scanColor', '')
    return
  }
  if (typeof CSS !== 'undefined' && CSS.supports('color', value)) setParam(layer, 'scanColor', value)
  else input.value = String(layer.params?.scanColor || '')
}

const previewOverlayStyle = computed(() => {
  const style: Record<string, string> = { background: 'transparent' }
  if (Number(meta.value.blur || 0) > 0) {
    style.backdropFilter = `blur(${Number(meta.value.blur)}px)`
    style.webkitBackdropFilter = `blur(${Number(meta.value.blur)}px)`
  }
  return style
})

function pick(slot: 'src' | 'fallback', kind: 'image' | 'video') {
  const layer = selectedLayer.value
  if (!layer) return
  picker.value = { open: true, layer, slot, kind, label: kind === 'video' ? t('backgroundEditor.chooseVideo') : t('backgroundEditor.chooseImage') }
}

function onPick(entry: any) {
  const layer = picker.value.layer
  if (!layer || !entry) return
  const picked = Array.isArray(entry) ? entry[0] : entry
  const url = picked?.uploadedUrl || picked?.url
  if (!url) return
  layer[picker.value.slot] = String(url).replace(/^https?:\/\/[^/]+/, '')
  picker.value.open = false
}

function reset() {
  meta.value = cleanMeta(props.initial)
  layers.value = createLayers()
  selectedIndex.value = 0
}

function save() {
  const cleanLayers = layers.value.map((layer: any) => {
    const { id, visible, ...rest } = layer
    return rest
  })
  emit('save', {
    ...cleanMeta(meta.value),
    layers: cleanLayers,
    customHtml: '',
    url: '',
    videoUrl: '',
  })
}
</script>

<style>
.bg-studio-wrap { width: 100%; height: 100%; }
.bg-studio { width: 100%; height: min(640px, 70vh); display: flex; flex-direction: column; overflow: hidden; border: none; border-radius: 0; background: transparent; box-shadow: none; }
.bg-studio--fill { height: 100%; }
.bg-studio__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; padding: 1rem; border-bottom: 1px solid var(--border-color); }
.bg-studio__header h3 { margin: 0; font-size: 1rem; }
.bg-studio__header p { margin: .2rem 0 0; color: var(--comp-text-sec); font-size: .76rem; }
.bg-studio__body { flex: 1; min-height: 0; display: grid; }
.bg-studio__layers { border-right: 1px solid var(--border-color); padding: .7rem; overflow: auto; display: flex; flex-direction: column; gap: .35rem; }
.bg-studio__layers-head { display: flex; justify-content: space-between; font-size: .8rem; color: var(--comp-text-sec); padding: 0 .2rem .3rem; }
.bg-layer-row { position: relative; display: grid; grid-template-columns: 12px 14px 14px minmax(0,1fr) 18px 18px 16px; align-items: center; gap: .15rem; padding: .35rem .3rem; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--comp-text-pri); text-align: left; cursor: pointer; }
.bg-layer-row.drop-before::before,
.bg-layer-row.drop-after::after { content: ''; position: absolute; left: .2rem; right: .2rem; height: 2px; border-radius: 2px; background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); pointer-events: none; }
.bg-layer-row.drop-before::before { top: -1px; }
.bg-layer-row.drop-after::after { bottom: -1px; }
.bg-layer-row.active { border-color: var(--border-color); background: var(--comp-bg-glass); }
.bg-layer-row.is-hidden { opacity: .45; }
.bg-layer-row__drag { color: var(--comp-text-sec); cursor: grab; display: grid; place-items: center; margin-right: 4px;}
.bg-layer-row__type { width: 14px; color: var(--accent); display: grid; place-items: center; }
.bg-layer-row__mode { display: grid; place-items: center; }
.bg-layer-row__mode.is-light { color: #f59e0b; }
.bg-layer-row__mode.is-dark { color: #818cf8; }
.bg-layer-row__mode :deep(svg) { width: 12px; height: 12px; }
.bg-layer-row__name { font-size: .72rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bg-layer-row__icon, .bg-layer-row__remove { border: none; background: transparent; color: var(--comp-text-sec); cursor: pointer; padding: 0; line-height: 1; display: grid; place-items: center; }
.bg-layer-row__drag .icon-svg, .bg-layer-row__type .icon-svg, .bg-layer-row__icon .icon-svg, .bg-layer-row__remove .icon-svg { width: 14px; height: 14px; display: grid; place-items: center; }
.bg-layer-row__drag :deep(svg), .bg-layer-row__type :deep(svg), .bg-layer-row__icon :deep(svg), .bg-layer-row__remove :deep(svg) { width: 14px; height: 14px; }
.bg-layer-row__icon:disabled { opacity: .25; cursor: not-allowed; }
.bg-studio__add { position: relative; display: flex; gap: .25rem; margin-top: auto; padding-top: .6rem; }
.bg-studio__add .chr-fb-btn { width: 30px; height: 30px; padding: 0; display: grid; place-items: center; }
.studio-add-menu { position: absolute; left: 0; bottom: 38px; z-index: 5; min-width: 132px; display: grid; gap: 1px; padding: .3rem; border: 1px solid var(--border-color); border-radius: 9px; background: var(--app-bg-sec); box-shadow: var(--shadow-elev-2); }
.studio-add-menu button { display: flex; align-items: center; gap: .4rem; padding: .4rem .5rem; border: none; border-radius: 6px; background: transparent; color: var(--comp-text-pri); font: inherit; font-size: .76rem; text-align: left; cursor: pointer; }
.studio-add-menu button:hover { background: var(--comp-bg-glass); }
.studio-add-menu button:disabled { opacity: .35; cursor: not-allowed; }
.studio-add-menu .icon-svg svg { width: 14px; height: 14px; }
.bg-studio__preview { position: relative; display: block; min-width: 0; padding: .5rem 1rem 1rem; background: var(--app-bg-pri); }
.studio-preview-toolbar { position: absolute; top: .8rem; right: 1.3rem; z-index: 20; gap: 1px; box-shadow: var(--shadow-elev-2); }
.studio-preview-toolbar .segment-control-item { width: 28px; height: 26px; border-radius: 7px; color: var(--comp-text-sec); cursor: pointer; }
.studio-preview-toolbar .segment-control-item.active { background: var(--accent); color: #fff; }
.studio-preview-toolbar .icon-svg svg { width: 15px; height: 15px; }
.bg-studio__stage { position: absolute; inset: .5rem 1rem 1rem; width: auto; height: auto; overflow: hidden; border-radius: 0; border: 1px solid var(--border-color); background: transparent; }
.studio-preview-effects { position: absolute; inset: 0; z-index: 10; pointer-events: none; }
.preview-theme-light .studio-layer--dark-only { display: none; }
.preview-theme-dark .studio-layer--light-only { display: none; }
.studio-layer { position: absolute; inset: 0; background-size: cover; background-position: center; }
.studio-layer img, .studio-layer video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.studio-split { position: relative; width: 0; z-index: 12; cursor: col-resize; background: transparent; }
.studio-split::before { content: ''; position: absolute; top: 0; bottom: 0; left: -4px; width: 8px; }
.studio-split::after { content: ''; position: absolute; top: 0; bottom: 0; left: -0.5px; width: 1px; background: var(--border-color); transition: width .15s, background .15s, box-shadow .15s; }
.studio-split:hover::after { width: 2px; left: -1px; background: var(--comp-text-pri-hl); box-shadow: 0 0 8px 2px color-mix(in srgb, var(--comp-text-pri-hl) 45%, transparent); }
.bg-html-overlay { background: color-mix(in srgb, var(--bg-html-color, transparent) calc(var(--bg-html-opacity, 0) * 1%), transparent); backdrop-filter: blur(var(--bg-html-blur, 0px)); -webkit-backdrop-filter: blur(var(--bg-html-blur, 0px)); }
.studio-html { transform: scale(1.04); }
.bg-custom-html { width: 100%; height: 100%; }
.bg-preset-aurora { background: none; }
.bg-preset-aurora::before, .bg-preset-aurora::after { content: ''; position: absolute; inset: -30%; pointer-events: none; background-repeat: no-repeat; background-size: 100% 100%; }
.bg-preset-aurora::before { background-image: linear-gradient(115deg, transparent 12%, color-mix(in srgb, var(--bg-preset-color1) 10%, transparent) 24%, color-mix(in srgb, var(--bg-preset-color1) 28%, transparent) 36%, color-mix(in srgb, var(--bg-preset-color1) 10%, transparent) 48%, transparent 60%), linear-gradient(115deg, transparent 31.6%, color-mix(in srgb, var(--bg-preset-color1) 43.2%, transparent) 36%, transparent 40.4%); animation: studio-aurora-a var(--bg-preset-duration, 18s) ease-in-out infinite alternate; }
.bg-preset-aurora::after { background-image: linear-gradient(70deg, transparent 46%, color-mix(in srgb, var(--bg-preset-color2) 10%, transparent) 57%, color-mix(in srgb, var(--bg-preset-color2) 28%, transparent) 68%, color-mix(in srgb, var(--bg-preset-color2) 10%, transparent) 79%, transparent 90%), linear-gradient(70deg, transparent 63.6%, color-mix(in srgb, var(--bg-preset-color2) 32.4%, transparent) 68%, transparent 72.4%); animation: studio-aurora-b calc(var(--bg-preset-duration, 18s) * 47 / 22) ease-in-out infinite alternate; animation-delay: calc(var(--bg-preset-duration, 18s) * -0.2); }
.bg-preset-nexttale { overflow: hidden; filter: blur(51px); opacity: .8; }
.bg-preset-nexttale .nexttale-line { position: absolute; top: -30%; height: 160%; width: 116px; border-radius: 999px; pointer-events: none; background: linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--line) 82%, transparent) 18%, color-mix(in srgb, var(--line) 82%, transparent) 82%, transparent 100%); transform: rotate(var(--a)); transform-origin: center; animation: studio-nexttale-line var(--bg-preset-duration, 18s) ease-in-out infinite alternate; }
.bg-preset-nexttale .nexttale-line-1 { --a: 4deg; left: 6%; --line: var(--bg-preset-color1); animation-duration: calc(var(--bg-preset-duration, 18s) * 1.15); animation-delay: calc(var(--bg-preset-duration, 18s) * -.15); }
.bg-preset-nexttale .nexttale-line-2 { --a: -18deg; left: 15%; --line: var(--bg-preset-color1); animation-duration: calc(var(--bg-preset-duration, 18s) * .85); animation-delay: calc(var(--bg-preset-duration, 18s) * -.4); animation-direction: alternate-reverse; }
.bg-preset-nexttale .nexttale-line-3 { --a: 18deg; left: 56%; --line: var(--bg-preset-color1); animation-duration: calc(var(--bg-preset-duration, 18s) * 1.35); animation-delay: calc(var(--bg-preset-duration, 18s) * -.25); }
.bg-preset-nexttale .nexttale-line-4 { --a: -6deg; left: -30%; top: 27%; width: 160%; height: 104px; --line: var(--bg-preset-color2); background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--line) 82%, transparent) 18%, color-mix(in srgb, var(--line) 82%, transparent) 82%, transparent 100%); animation-duration: calc(var(--bg-preset-duration, 18s) * 1); animation-delay: calc(var(--bg-preset-duration, 18s) * -.55); animation-direction: alternate-reverse; }
.bg-preset-nexttale .nexttale-line-5 { --a: 1deg; left: 82%; --line: var(--bg-preset-color2); animation-duration: calc(var(--bg-preset-duration, 18s) * .95); animation-delay: calc(var(--bg-preset-duration, 18s) * -.1); }
@keyframes studio-nexttale-line { 0%{ transform: translate3d(-2.2%, 0, 0) rotate(var(--a)); } 100%{ transform: translate3d(2.2%, -1%, 0) rotate(calc(var(--a) + 1deg)); } }
.bg-preset-gradient { background: linear-gradient(var(--bg-preset-angle, 135deg), var(--bg-preset-color1), var(--bg-preset-color2)); }
.bg-preset-mesh { background: radial-gradient(55% 65% at 16% 22%, color-mix(in srgb, var(--bg-preset-color1) 62%, transparent), transparent 72%), radial-gradient(60% 70% at 86% 14%, color-mix(in srgb, var(--bg-preset-color2) 52%, transparent), transparent 74%), radial-gradient(70% 80% at 76% 88%, color-mix(in srgb, var(--bg-preset-color3) 56%, transparent), transparent 76%), radial-gradient(48% 55% at 42% 58%, color-mix(in srgb, var(--bg-preset-color2) 26%, transparent), transparent 70%), linear-gradient(135deg, color-mix(in srgb, var(--bg-preset-color1) 14%, transparent), color-mix(in srgb, var(--bg-preset-color3) 12%, transparent)); transform: scale(var(--bg-preset-scale, 1)); }
.bg-preset-noise { background: repeating-radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--bg-preset-color1) 8%, transparent) 0 1px, transparent 1px var(--bg-preset-density, 3px)); }
.bg-texture-grain::after { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .35; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='.55'/%3E%3C/svg%3E"); background-repeat: repeat; background-size: 180px 180px; mix-blend-mode: soft-light; }
.bg-texture-lines { position: absolute; inset: -50%; overflow: hidden; transform: rotate(var(--bg-texture-rotation, 0deg)); transform-origin: 50% 50%; }
.bg-texture-color { position: absolute; inset: 0; background: color-mix(in srgb, var(--bg-preset-color1) 45%, transparent); }
.bg-texture-scan { position: absolute; inset: -50%; background: var(--bg-scan-color, rgba(255,255,255,0.85)); transform-origin: 50% 50%; mask-image: linear-gradient(to bottom, transparent 0%, transparent calc(50% - var(--bg-scan-half, 12.5%)), #fff 50%, transparent calc(50% + var(--bg-scan-half, 12.5%)), transparent 100%); -webkit-mask-image: linear-gradient(to bottom, transparent 0%, transparent calc(50% - var(--bg-scan-half, 12.5%)), #fff 50%, transparent calc(50% + var(--bg-scan-half, 12.5%)), transparent 100%); mask-size: 100% 100%; -webkit-mask-size: 100% 100%; mask-repeat: no-repeat; -webkit-mask-repeat: no-repeat; animation: studio-scan-sweep var(--bg-scan-duration, 4s) linear infinite; }
@keyframes studio-scan-sweep { from { transform: rotate(calc(-1 * var(--bg-texture-rotation, 0deg))) rotate(calc(-1 * var(--bg-scan-angle, 0deg))) translateY(-100%); } to { transform: rotate(calc(-1 * var(--bg-texture-rotation, 0deg))) rotate(calc(-1 * var(--bg-scan-angle, 0deg))) translateY(100%); } }
@keyframes studio-aurora-a {
  0% { transform: translate3d(-12%, -6%, 0) rotate(-5deg) skewX(-12deg) scale(1.02); }
  50% { transform: translate3d(3%, 4%, 0) rotate(2.5deg) skewX(6deg) scale(1.14); }
  100% { transform: translate3d(12%, -2%, 0) rotate(5deg) skewX(12deg) scale(1.06); }
}
@keyframes studio-aurora-b {
  0% { transform: translate3d(12%, 6%, 0) rotate(5deg) skewX(12deg) scale(1.1); }
  50% { transform: translate3d(-3%, -4%, 0) rotate(-2deg) skewX(-6deg) scale(0.98); }
  100% { transform: translate3d(-12%, 2%, 0) rotate(-5deg) skewX(-12deg) scale(1.1); }
}
@media (prefers-reduced-motion: reduce) {
  .bg-preset-aurora::before, .bg-preset-aurora::after { animation: none; }
  .bg-texture-scan { animation: none; }
  .bg-preset-spotlight.is-animated::before { animation: none; }
}
.bg-studio__empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--comp-text-sec); font-size: .8rem; }
.bg-studio__inspector { border-left: 1px solid var(--border-color); padding: .8rem; overflow: auto; display: flex; flex-direction: column; gap: .7rem; }
.studio-field { display: grid; gap: .3rem; }
.studio-field label { font-size: .74rem; color: var(--comp-text-sec); display: flex; justify-content: space-between; }
.studio-type { font-size: .8rem; text-transform: uppercase; color: var(--accent); }
.studio-color-row { display: flex; gap: .35rem; align-items: center; }
.studio-angle-row { display: flex; gap: .3rem; }
.studio-angle-row button { flex: 1; border: 1px solid var(--border-color); border-radius: 6px; background: transparent; color: var(--comp-text-sec); font-size: .7rem; padding: .25rem .2rem; cursor: pointer; }
.studio-angle-row button:hover { color: var(--comp-text-pri); border-color: var(--comp-text-sec); }
.studio-color-row input[type="color"] { width: 32px; height: 28px; padding: 0; border: 1px solid var(--border-color); border-radius: 6px; background: transparent; }
.studio-color-value { min-width: 0; flex: 1; border: 1px solid var(--border-color); border-radius: 7px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .3rem .45rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .74rem; }
.studio-color-clear { width: 24px; height: 28px; border: none; border-radius: 0; background: transparent; color: var(--comp-text-sec); cursor: pointer; display: grid; place-items: center; padding: 0; }
.studio-color-clear:hover { color: var(--comp-text-pri); }
.studio-color-clear .icon-svg svg { width: 13px; height: 13px; }
.studio-pick { display: flex; gap: .35rem; }
.studio-pick input { min-width: 0; width: 100%; border: 1px solid var(--border-color); border-radius: 8px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .35rem .5rem; font-size: .75rem; }
.studio-field select, .studio-field textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 8px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .4rem .5rem; font-size: .78rem; }
.studio-field textarea { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; resize: vertical; }
.studio-check { display: flex; align-items: center; gap: .4rem; font-size: .78rem; color: var(--comp-text-sec); }
.studio-overlay { border-top: 1px solid var(--border-color); padding-top: .6rem; }
.studio-overlay summary { cursor: pointer; font-size: .8rem; color: var(--comp-text-sec); margin-bottom: .6rem; }
.bg-studio__actions { display: flex; justify-content: flex-end; gap: .5rem; padding: .7rem 1rem; border-top: 1px solid var(--border-color); }
.bg-studio-picker { position: fixed; inset: 0; z-index: 10060; display: grid; place-items: center; padding: 1rem; background: rgba(0,0,0,.45); }
.bg-studio-picker__box { width: min(900px, 94vw); height: min(680px, 88vh); display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; border: 1px solid var(--border-color); background: var(--app-bg-sec); }
.bg-studio-picker__box header { display: flex; justify-content: space-between; align-items: center; padding: .7rem 1rem; border-bottom: 1px solid var(--border-color); }
.bg-studio-picker__box header button { border: none; background: transparent; color: var(--comp-text-sec); cursor: pointer; font-size: 1.2rem; }
.bg-studio-picker__box :deep(.file-picker) { flex: 1; min-height: 0; }

.bg-preset-spotlight { background: none; container-type: size; }
.bg-preset-spotlight::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  /* Fallback without container units: ellipse sized by each axis. */
  background: radial-gradient(
    ellipse var(--bg-spot-radius-pct, 45%) var(--bg-spot-radius-pct, 45%) at var(--bg-spot-x, 50%) var(--bg-spot-y, 35%),
    color-mix(in srgb, var(--bg-spot-color, #22d3ee) var(--bg-spot-intensity, 80%), transparent) 0%,
    transparent 70%
  );
  /* Circular: radius is a share of the stage's shorter side. */
  background: radial-gradient(
    circle calc(var(--bg-spot-radius, 45) * 1cqmin) at var(--bg-spot-x, 50%) var(--bg-spot-y, 35%),
    color-mix(in srgb, var(--bg-spot-color, #22d3ee) var(--bg-spot-intensity, 80%), transparent) 0%,
    transparent 70%
  );
}
.bg-preset-spotlight.is-animated::before {
  animation: chrSpotBlink var(--bg-spot-duration, 4s) ease-in-out infinite alternate;
}
@keyframes chrSpotBlink {
  from { opacity: 1; }
  to { opacity: calc(1 - var(--bg-spot-amp, .2)); }
}
</style>

