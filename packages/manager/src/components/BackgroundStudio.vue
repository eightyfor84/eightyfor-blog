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
                <template v-if="(layer.src || layer.fallback) && !usesBackgroundFit(layer) && !previewMediaPending(layer.src || layer.fallback)">
                  <picture v-if="previewMediaWidths(layer.src || layer.fallback, 'hero').length">
                    <source :srcset="previewMediaSrcset(layer.src || layer.fallback, 'avif', 'hero')" type="image/avif" sizes="100vw" />
                    <source :srcset="previewMediaSrcset(layer.src || layer.fallback, 'webp', 'hero')" type="image/webp" sizes="100vw" />
                    <img :src="normalizePreviewMediaUrl(layer.src || layer.fallback)" :style="{ objectFit: imageFit(layer) }" alt="" />
                  </picture>
                  <img v-else :src="normalizePreviewMediaUrl(layer.src || layer.fallback)" :style="{ objectFit: imageFit(layer) }" alt="" />
                </template>
              </div>
              <div v-else-if="!isViewHidden(layer) && layer.type === 'video'" class="studio-layer studio-video" :class="themeClass(layer)" :style="{ opacity: (layer.opacity ?? 100) / 100 }">
                <template v-if="layer.fallback && !previewMediaPending(layer.fallback)">
                  <picture v-if="previewMediaWidths(layer.fallback, 'hero').length">
                    <source :srcset="previewMediaSrcset(layer.fallback, 'avif', 'hero')" type="image/avif" sizes="100vw" />
                    <source :srcset="previewMediaSrcset(layer.fallback, 'webp', 'hero')" type="image/webp" sizes="100vw" />
                    <img :src="normalizePreviewMediaUrl(layer.fallback)" alt="" :style="videoFitStyle(layer)" />
                  </picture>
                  <img v-else :src="normalizePreviewMediaUrl(layer.fallback)" alt="" :style="videoFitStyle(layer)" />
                </template>
                <video v-if="layer.src" :src="normalizePreviewMediaUrl(layer.src)" muted :loop="layer.loop !== false" :autoplay="layer.autoplay !== false" playsinline :style="videoFitStyle(layer)" />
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
                <span v-if="(layer.htmlType || 'fx') === 'fx' && layer.preset === 'starfield'" class="bg-starfield" aria-hidden="true">
                  <span
                    v-for="(star, index) in starfieldPreviewStars(layer)"
                    :key="index"
                    :class="['bg-starfield-star', { 'is-twinkling': star.twinkle }]"
                    :style="{
                      left: `${star.x}%`,
                      top: `${star.y}%`,
                      width: `${star.size}px`,
                      height: `${star.size}px`,
                      opacity: star.opacity,
                      '--star-max': String(star.opacity),
                      '--star-min': String(Number((star.opacity * 0.12).toFixed(2))),
                      ...(star.twinkle ? { animationDuration: `${star.duration}s`, animationDelay: `${star.delay}s` } : {}),
                    }"
                  />
                </span>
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
                  <label v-if="param.type !== 'toggle'">{{ localeLabel(param.label) }} <span v-if="(param.type === 'range' || param.type === 'number') && paramValue(selectedLayer, param) !== 'time'">{{ paramValue(selectedLayer, param) }}{{ param.unit || '' }}</span></label>
                  <div v-if="param.type === 'color'" class="studio-color-row">
                    <input type="color" :value="colorHex(paramValue(selectedLayer, param))" @input="setLayerColor(selectedLayer, param.key, $event)" />
                    <input class="studio-color-value" type="text" :value="String(paramValue(selectedLayer, param) || '')" :placeholder="t('backgroundEditor.transparent')" spellcheck="false" @change="setLayerColorText(selectedLayer, param.key, $event)" />
                    <button type="button" class="studio-color-clear" :title="t('backgroundEditor.clearColor')" @click="setParam(selectedLayer, param.key, '')"><span class="icon-svg" v-html="Icons.close" /></button>
                  </div>
                  <label v-else-if="param.type === 'toggle'" class="studio-check">
                    <input type="checkbox" :checked="isToggleOn(paramValue(selectedLayer, param))" @change="setParam(selectedLayer, param.key, ($event.target as HTMLInputElement).checked)" />
                    {{ localeLabel(param.label) }}
                  </label>
                  <div v-else-if="param.type === 'number'" :class="{ 'studio-seed-row': param.randomizable }">
                    <input type="number" :disabled="paramValue(selectedLayer, param) === 'time'" :min="param.min" :max="param.max" :step="param.step" :value="paramValue(selectedLayer, param) === 'time' ? '' : paramValue(selectedLayer, param)" :placeholder="param.randomizable && paramValue(selectedLayer, param) === 'time' ? t('backgroundEditor.randomTimeSeed') : ''" @input="setParam(selectedLayer, param.key, Number(($event.target as HTMLInputElement).value))" />
                    <label v-if="param.randomizable" class="studio-check">
                      <input type="checkbox" :checked="paramValue(selectedLayer, param) === 'time'" @change="setParam(selectedLayer, param.key, ($event.target as HTMLInputElement).checked ? 'time' : param.default)" />
                      {{ t('backgroundEditor.randomTimeSeed') }}
                    </label>
                  </div>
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
                <p v-if="Number(meta.blur || 0) > 0" class="studio-deprecated-note" role="note">{{ t('backgroundEditor.legacyBlurDeprecated') }}</p>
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
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FilePicker from './FilePicker.vue'
import { Icons } from '../utils/icons'
import { HTML_PRESETS, HTML_TEXTURES, HTML_TYPES, normalizeBackgroundLayers, resolvePresetParams, resolveRibbonDriftTokens, resolveTextureParams, starfieldStars, textureMaskSize, textureMaskUrl, type BackgroundHtmlType, type BackgroundLayer, type BackgroundLayerType } from '@chronicle/shared/src/background'
import { normalizePreviewMediaUrl, previewCssImage, previewMediaPending, previewMediaSrcset, previewMediaWidths, primePreviewImageMeta } from '../utils/responsivePreview'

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
// Resolve intrinsic widths for every previewed image so the preview requests
// the same single compressed tier the site build will reference.
watch(layers, (list) => {
  for (const layer of list) {
    if (layer.type === 'image') {
      primePreviewImageMeta(layer.src)
      primePreviewImageMeta(layer.fallback)
    } else if (layer.type === 'video') {
      primePreviewImageMeta(layer.fallback)
    }
  }
}, { deep: true, immediate: true })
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
    ...(previewMediaPending(url) ? {} : { backgroundImage: previewCssImage(url, 'hero') }),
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

// A time-seeded sky is sampled once per layer while Studio is open. Other
// edits re-render the preview without reshuffling the stars.
const starfieldTimeSeeds = new WeakMap<object, number>()
function starfieldPreviewStars(layer: StudioLayer) {
  const params = layer.params || {}
  if (params.seed !== 'time' && params.seed !== 'random') {
    starfieldTimeSeeds.delete(layer)
    return starfieldStars(params)
  }
  let now = starfieldTimeSeeds.get(layer)
  if (now == null) {
    now = Date.now()
    starfieldTimeSeeds.set(layer, now)
  }
  return starfieldStars(params, { now })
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
    ...(type === 'fx' && layer.preset === 'ribbon-drift' ? resolveRibbonDriftTokens({ color1, color2, color3 }) : {}),
    ...(type === 'fx' && layer.preset === 'starfield' ? { color: color1 || 'transparent' } : {}),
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
.bg-preset-ribbon-drift{
    overflow: hidden;
    background:
      radial-gradient(76% 92% at 77% 26%, color-mix(in srgb, var(--bg-preset-color1) 76%, transparent) 0%, color-mix(in srgb, var(--bg-preset-color1) 71%, transparent) 13%, color-mix(in srgb, var(--bg-preset-color1) 59%, transparent) 25%, color-mix(in srgb, var(--bg-preset-color1) 43%, transparent) 38%, color-mix(in srgb, var(--bg-preset-color1) 28%, transparent) 50%, color-mix(in srgb, var(--bg-preset-color1) 16%, transparent) 63%, color-mix(in srgb, var(--bg-preset-color1) 8%, transparent) 75%, color-mix(in srgb, var(--bg-preset-color1) 4%, transparent) 88%, transparent 100%),
      radial-gradient(84% 68% at 51% 69%, color-mix(in srgb, var(--bg-preset-color2) 55%, transparent) 0%, color-mix(in srgb, var(--bg-preset-color2) 52%, transparent) 13%, color-mix(in srgb, var(--bg-preset-color2) 43%, transparent) 25%, color-mix(in srgb, var(--bg-preset-color2) 31%, transparent) 38%, color-mix(in srgb, var(--bg-preset-color2) 20%, transparent) 50%, color-mix(in srgb, var(--bg-preset-color2) 12%, transparent) 63%, color-mix(in srgb, var(--bg-preset-color2) 6%, transparent) 75%, color-mix(in srgb, var(--bg-preset-color2) 3%, transparent) 88%, transparent 100%),
      radial-gradient(50% 66% at 96% 74%, color-mix(in srgb, var(--bg-preset-color3) 38%, transparent) 0%, color-mix(in srgb, var(--bg-preset-color3) 36%, transparent) 13%, color-mix(in srgb, var(--bg-preset-color3) 30%, transparent) 25%, color-mix(in srgb, var(--bg-preset-color3) 22%, transparent) 38%, color-mix(in srgb, var(--bg-preset-color3) 14%, transparent) 50%, color-mix(in srgb, var(--bg-preset-color3) 8%, transparent) 63%, color-mix(in srgb, var(--bg-preset-color3) 4%, transparent) 75%, color-mix(in srgb, var(--bg-preset-color3) 2%, transparent) 88%, transparent 100%),
      radial-gradient(60% 60% at 21% 16%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 24%, transparent) 0%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 23%, transparent) 13%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 19%, transparent) 25%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 14%, transparent) 38%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 9%, transparent) 50%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 5%, transparent) 63%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 3%, transparent) 75%, color-mix(in srgb, var(--bg-ribbon-haze, transparent) 1%, transparent) 88%, transparent 100%),
      linear-gradient(180deg, var(--bg-ribbon-base1, transparent) 0%, var(--bg-ribbon-base2, transparent) 100%);
    background-blend-mode: screen, screen, screen, screen, normal;
  }
.bg-preset-ribbon-drift::before, .bg-preset-ribbon-drift::after{
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    mix-blend-mode: screen;
    -webkit-mask-size: 100% 100%;
    mask-size: 100% 100%;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
  }
.bg-preset-ribbon-drift::before{
    background-color: var(--bg-ribbon-light1, var(--bg-preset-color1));
    opacity: .38;
    -webkit-mask-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAwAAAAGwCAYAAAAe1ALSAABPsElEQVR42u2d63KjTJBtq5Df/4lbMH/ON6HDAJWXnQWy14pwWEKyu9ttYO+89m3bGgAAAAAA/A0WfgQAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAASn74EUAx/QF/h43/BgAAAAAMAPwOcZ/9e2IOAAAAAAMA8GUCv+LfiDEAAAAADAAg8v/4zwVTAAAAABgAQOT/4Z8jhgAAAAAwAIDQf/DfZ8MQAAAAAAYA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");
    mask-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAwAAAAGwCAYAAAAe1ALSAABPsElEQVR42u2d63KjTJBtq5Df/4lbMH/ON6HDAJWXnQWy14pwWEKyu9ttYO+89m3bGgAAAAAA/A0WfgQAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAAGAAAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAAAADAAAAAAAAGAAAAAAAAAAAwAAAAAAABgAAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAMAAAAAAAAAABgAAAAAAADAAAAAAAACAAQAAAAAAAAwAAAAAAABgAAAAAAAAAAMAAAAAAAAYAAAAAAAAwAAAAAAAAAAGAAAAAAAAMAAAAAAAAIABAAAAAADAAAAAAAAAAAYAAAAAAAAwAAAAAAAAgAEAAAAAAAAMAAAAAAAAYAAAAAAAAAADAAAAAAAASn74EUAx/QF/h43/BgAAAAAMAPwOcZ/9e2IOAAAAAAMA8GUCv+LfiDEAAAAADAAg8v/4zwVTAAAAABgAQOT/4Z8jhgAAAAAwAIDQf/DfZ8MQAAAAAAYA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");
  }
.bg-preset-ribbon-drift::after{
    background-color: var(--bg-ribbon-light2, var(--bg-preset-color2));
    opacity: .22;
    -webkit-mask-image: url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAwAAAAGwCAYAAAAe1ALSAABFEElEQVR42u3d61IbS9O162qBPc//cKdB6vVnzS/86O2uyqyNJOC6IwiklsAYZDxG1sjMbd/3AgAAAOBncPEtAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAgAEAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAgAEAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAACAAQAAAADAAAAAAABgAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAgAEAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAACAAQAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAgAEAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAGAAAAAAADAAAAAAAAMAAAAAgAEAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAACAAQAAAADAAAAAAAAMAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAACAAQAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAGAAAAAAADAAAAAAAL46774FAAAAwP9jW/i5dwYAAAAA+D4Cf/TP3hkAAAAA4GuK/Vlf784AAAAAAI8R+9sLRH6mmwIGAAAAAD9R8G8v9DXug593ZwAAAABA8D/fKOyDf8a+whBs+757OQEAAOA7iP7ti/YH7GVdrGhnAAAAAPBdRP828fNtLyj49xXmgQEAAADAVxH92+LHX2EPwL74cT0AAAAA+LKiv+ex7YWjQXtg6k8r77+1zIATAAAAAHwV0T/j+vZk8b8nH9uTn6f5+Z0AAAAA4KuJ/t5rPacC22Shv02Y5b9XTgK21umAEwAAAAA8S/iPiP7Z95/VAxC5Nnr/f645AQAAAMAriv6R+9ugEdgelO/fTyr228H9aScGTgAAAACwWvjPEP2Rx7aBj53RJDyS7591u/mYEwAAAAA8sto/o5K/DZiArPjfFkZ+em/vd6cEW2LE6OYEAAAAAKur/aOiv3Yt85ye04JeE5DJ6e+Ba72P/Z9rTgAAAADwDOE/KvRH34+cCsw0ABmBH3m/VU4FtlLK7gQAAAAAX0n0z34sagQi34/MRJ+R972PlVKcAAAAAGC+8D8zATPE/sjtjBnoMQHRzH+v2I/cbhoBBgAAAACPrvb3iv3s/aw5ODMF2SjQSNW/drv3sb9vbwwAAAAA4T+r2j9L9B/dP7uWeW70hCB6GrBC/Efu1643PxcDAAAAQPjPqvafXeut7m/Jx3vMQdYIZE3A/e2M8K+J/z353P/3GAMAAABA9K+s9o+K/lVvq0xAZIZ/pso//Y0BAAAAIPx7hP/9tWiVv0f0XzofGzEDI6cAUeE/KvpvPc9hAAAAAMR8SkfMZ1asJyLoL4P3Z5iAbVD8jwr/W/L+f9cuDAAAAIBqf5kU84lU+3tE/+Xg9qXz8agpqP2dek8Asnn/mpA/un87eU71NgMAAADwM4X/imr/2bVLQPhfJr+PmILMSUDUBGRGfO6DYj/7fi+l3BgAAAAAs/tXV/svHaL/7Hb08TNTUDMDZ/GlkQhQq/rfqvjXRH3XNQYAAABAzKc0mnoj1f5Wlf8SFP2R+63nZE4GZp4C1Jp/o7GfM/F/Juyz9xkAAACAH76ptxXzyVT7e6v7ZyK/9rYFrvecBtROAbIGINPw26r6n4n7s2unjzMAAAAAYj49U3xajbu1Cn9U8L8lTcElEROqnQaUgRhQpPG3FvvJiv/0GwMAAADw9UT/aMwn09TbW+3PVvbfBq5lzUC0KTg7DSgy/Scr/LOi/9p6jAEAAAD4PqJ/ZcznEqz2n4nvt4DwP7r9Vvkcb4MmoGUEMkvBMlt/o5GfvUPw1+4zAAAAAF9U9M+c3R9t6I0072aq/G+d78+u3f85NUMSPQmYZQBak39Gqv7Xg9u1a1cGAAAA4PVE/yM39Y5GfGYI/sjtqDmInASMGICtI/+fOQGIGIBr0ABcGQAAAIDvKfpnze5fKfprt8+und3vNQH3UaCoAVjRA9BrAGriv2UArgwAAADAa4r+GdX+UhG1mZn9RwL6rVP0vwWuZ0zBrFOAZzUBRyb/ZCI/h4KfAQAAAPjaov8RMZ9aY28r1pMR9z1vX80ARE4BZhuAo/sMAAAAwAMFf6/oj27qHZ3dHxnZ2VPlP3t7D15bbQBqJqC2DbhMMAHRxV81E1AzAGdG4JMBAABgrehbwe5H8GV+9ltZO8N/dHZ/diFXJLsfEffvwcdaJqC3ByC7B6A1BWhPLANr9QJkTgEiBsAJAAAAX0Dgz/z6mIXHvw5Wi/6s+G+J/i0wZz9T6X9v3H4PPi9zChAxAFnx37MF+Ggc6AoTUGv+Pbr/yQAAAPA1hP4j/46718KSj+0R/TPn92dm9/dEfM6q973vR04AjkzANpj9rxmArfJvp7cXYE/uAYg2Af+PCWAAAAAE3mubiJ1ReLmf1VbGRnn2Rn2yFf/MGM9oM2+P4D+73TICM6r/24TG3y3xs98XmYA90QxciwN9MgAAAIL/9U8IthczDduLGZntRTf1rprmUxJNvaPZ/ksjz38m9mvif9QARMX/Vmn6PbpfEpN/tuBrPDsSdA80Be8nBiBlAhgAAMBPF/2vbhT2b1LN34zwfEi+f+sc4RnN9UfF/XvwOdH4z9nkn568/yVgsEoj+78lDEDmFCBqBDJxoL/vOwEAAJjK8sNPAH5qf8CrTfIZnegzmu/PiP6IwB8xANHc/4wxn7W4z5Y84Wn1ArROAkoiEjRiBPQAAAB+7LKl1c8rTx4Huj3JKLyCYdjK87L9M7b1lo5q/zY4wjNa7Y8K/pYJuL99ZgIyVf8tKP6zFf8t8TrZS19fwJH4LwcmIGMEjqYE/T9DsO276WAAgB8l+rdFme9X3wGw2zsw5Wc8O+bzjMbekYhP71urCTg65WdkvGcZFP4lsQm4DPYHjDYKV7cFOwEAAHxXodYT35hpEsqLnRKMnAp85xOAR43wnLW4a8bSrky1/32yAWiJ/17h31vtz0756TUArROBbEQoMzHo/5wGOAEAAHxF4d8j3rfyGHNQBvLCK0T27Od9xVOBZ07y6RX+syf69GT7j95+TRL/vTn/0Wp/j+B/5Ileb+Pw0SKxv83A/0wMYgAAAN8xltESb69gCh4p3vcnGoWZn2tb+BrbymPGeN5fvzxI+J9t5D2L6fyaZACycZ/7261xnrPm95cXPr3rNQOnfQIMAADgq1b7t8n3o89ZGRF6hODfH2QUXnEPwIzX0mi1vzREf2uM59lUn9bSrhnV/l8Lqv6RWf414R8d2/nM1+y2wBREdgucngowAACAVxT+M4Va9rGR04PVufke8T77Y14tMjTSHP7sMZ49zb0jE31qjb2/JhmAUeF/b4Ba1f6Zo3L3ha/Znt8xvYageTLAAAAAXl34j0YzRm9n/7PeFlcdM6J9xnPLhFOD2WZgtOof/fm2DECv+G819m6B+f2XBY29vwYMwMhknyPRfwlGe0aiNCVxe3RsbtRYjkaXQicDDAAA4BWF/0gkI/P4DDPwrE3Ae5lX1dwnnxDsX/B1NqPaXwKCP7qxtxb1uTcAtXz/W6fgb50IHJ0qRCb7nDX21qb49EyxiuTna+9bZiD7WuwxlWVCP8NhzwADAAB4liCbOXUl+h9m5jnZqtz2IPHfI/L3xUZhdf/ArP6RHiP5qFGe24FIfmTFfzTu8/ft1gKvWrb//nvcW/Huvd0yBZlxub3N4qX07y8Ifa8YAADAqwn/GaJ/9vueU4EyYWb4bLG/wii8wonAo5Z2lVKfPNOq9req/mdxn0zGf1bF/1dimVem4h+J+IwK/rOtuq3HWoYg8lpuxcmyp0eRSVJpQ2ARGADgFcTYaDV/Sz62ygis7AHoFfb74MdkstAjTcWvKP6zQu2yoLn3smiqz4yKf62590z4nwnZqOiPiPqjKTh7wiCcGYHI6znz2uqJj0VNQtUQMAAAgFcR/qMV2cyxein54/UZpwErppM88vajokJfSfiPVPx7hH9rjv+vgZGePRn/S4fwj56MZSbbRO+fXZ9hAnrFfzQ+tgVGyIZOCRgAAMBXiF9khXz2funM224TdgaMVvxbt2dMQFl5OrDi9fesUZ6RqT6RqM8lIfxXjfRsTfVpxXwuDdG/JRZd3Rrz7Y/et65lTgZa/QARExB9XV2CJ0qta9U3BgAA8NVy16UjH7t1moNIxnbEBMwS/9lrM43CjFOBR8xXj77eRoTazM29Z7GfSOTn18TtvT35/kjEpyfKc7/Z9uh27VrmhKB2ApCJALVeX5eO11XkWnWJGgMAAHgF4d8jxnqO00eMQXY03+gisLP7vcK+Z/xhxhQ82giMVv5nTPWJxH1mT/bJiv8VM/yz1f4z8f/fa+EWFPxH92vXW2agdSLQcwKQMZeXgddVbZpUa+LShQEAAJSFS5Uix+Flsti/dBqDyJSXVSZgpvhf/b4sWqK0l/FRn6vjPtmoz4zJPjPE/0hjb2uMZ7Sh96jafxbXiQj+zFvECESjQDNOAFqvq+yJ0iW4U4IBAABMr/pnhX9v9CIi9C8TzMHM04BRExA1ABER/yxD0GMCVov/HnGW3d7byvlHp/u8dWzy7R3jmRH+kYjbnqjwn71dg9dmm4D7fzdRAxBt/q2J/4wBeMs8xgAAAGbGfXqF/6ypGJnHshM0RiYFrRD/WbEfNQOzI0Ozo0CjJ06Z19+KnP+lkfHPNPvOrvb3TPNpRXz2QJW/JuyPbl+TxuAsRpSJAa0wACOvr9YpU+02AwAAmBL3WSH8M81xrca3S9IUZEbqrT4BiExKiV7r3Yr6jNOAEQOwIu7TqsyOVP2jFf+3AcEf2djbyvdnq/21pt2WuK+9b5mC6GlANAY0MgUoegLQYwDeGobz9D0DAACYlfOftUAps1Bp65yKscIIrDgB6BX/0bnmmfnnvUZgRmNwb8Pv7EVe2Zx/dsJPJPLz1hnxeT+J90Tz/Zlqf6vSfy/gr5XbZ4/VzMAzDUDWeLaMZq/4r95mAAAAozn/lQuUMrnrzO3aiLzLEwxAdNTnqPDP3i9BY9B7KlA6RNWqyv8jsv6tyn8k9vPWKfprwj/b1Bup9p+J/ojIP3o7e37tFOAaiAB9dQMQjZr9z30GAAAwc5lSS/ivGHuXud4yA5nTgJkmYJb4j9yPXssag4wJGB0Hmn09loHpPtugEBup/L8FhP/bhNn9mZhPtNp/VOWPCP3oW8sAXCdOAioPbALOxn/eEuaTAQAAdOf8s0JrVPSPvrVmZfeeBqw2AD3NvS2R31q8lDUGJbE0KSKg9gFzunKuf1SIjYz5fGtU9KNV/t7Z/ZmYT63aH6nuf56I+s8OA9Cq/o8YgNrr+u/7W+AU4Oj+jCbzcNWfAQAAjMR9okIrIvyzgv+tYwRexBj0ngbMbASOmoBolT+6ZXXEEIzEgnpPAVaJ/9EMdlb8R41ArcL/3sh7XybFfO4n5mTjPZ8Nsf/ZYQKiBmBV/GfvfG2uPgVovRbfGQAAIP5n5fxnRiqGxtsNmoEtIJZqRmD1CUCk8h8V/qNGYXYk6NEGoPc12tvw+9ao3mfEfqvS/9Z4PffEfKLV/ozI/xwwANeOKUCjS8BqBjZycjrTiL51nkIxAABA+E9vppwpqtKj7QLmIGsCHnEKkM3/Z04ARgT/SDxolQno6UWZXfnPNF62DEArztPK9L8FXtMjMZ+/xXJrcs/nifivvf+ceAKwOvvfOwa0DE6g6mk+b/agMAAAoOo/8p/WNnlyStdIu6AxaOWhj24/2gCsyPyPvpXBU4GRPoBM/n/Ggq/RUZ89pwA9gj+ysOtScrP7a9t5I827EYH/ucAAtEaA7pUFYEf3yyIDMPp7dJt5CsAAAIAm356pPpmRiW8DFdRLQBBlDEG2L+BRfQAj+f+V4n+0N2BFDGjklGrGnP/uySvJt6zoX9HUWxP+96K9JvKjBuCzs/K/QvxHhP+eGFP7UiaAAQAAVf+skOo9qh6tmkbF0ogJ6DEArSlJ39EAPMMEzIr/jFb/e17Ll06x3xPxic7uz07yiYj+o/ut52VOAHo2/x41Mc+I/uyJ37e9UcreyUCt16UTAAAQ9xnK+M8+mu6NSMwQU5eBRuBnGoBniP8ZJmBmD8CIAeiNrGViatkIW2uKz6Xy+uuZ3X+tCP+I6K8J/89Jlf9o7Gef1PT7bLOa7adKNaczAACg6n8W97kkMv6XwckokekoUQPw9mAD8OwI0HczAHuwaX20+bdn5n9Pc3q2cf2SGN85K+ZTE/6ZKn+vAaiZgNsE8R8xAKX0jf4c7QUok4cqhAwqAwAAqv6RuE/mCHpkE2p0Bvr7oAF4C1R/Zy0DO/v51MTvVzABozsCnn0C0Hptb4ndE2+JCVaXxGbeS6mfNs2O+USr/Z+DBiBa/b89YM5/tvK/d75Oa78rZsbWQhOCGAAAUPXfBsR/ptqf3X46sgG11wCMxH9ahiszAegVpwFlF49ltwM/wgBcOqZWXRI9ATVx/zawkbokq/33lfBrRfifzefvffsIRISiVf9Io++tMsXoGeK/Z9BCWXh6dbiwjgEAgJ9T9W/9p5PdRnmWc36vCP/a7ffK9eiipMuJCYg2VF4aW4xrpycrNgHP3AdQnmQA7q/NiFVsk8csRk4CVm+g7on4nFX798CW3p5q/0fwsWtA/N9/DbfOZt99UeQnOv0nKv6jr9sywcA2f2czAADwc6r+0f9cRiv+Z5X9muCvvdXMw9FpQLYJeHTyzwzxn+0FyJqAUubO/x/ZDjzTAPRUUbMmYAuK+ctAhX9GtX/v3NKbre73iv9Is++o8B9p9I2cUI2eAMw6DbgMxjSdAACAuE/zP5GjI+Ratb9H6P8KGoD3xsbUS0f1f0bspyf+k4kB9UaCesxAWZz9X7kJODPCNmMEohODeuNkJVnt753dP1Lt/5iQ9//79m3ihJ8ZU36yTeqrp7CtmBR0cQIAAKr+R+MQo1GfWsQnI/R/BY3AW8MA9Ez/2QaEWm/0ZwsIiIwBaEVuRk1BSVb9o3GKnsrqrCjFJVlNjRiDbXB3RFT0jy7tqon/j0kGIJr17835R5d6ZbdVz6j8zzoJmGloDxuFGQAAUPXvEf6tLP+ZsP918PiviQbgclD9j45XHJn2E5n6UxafBkTy9/ui+9ns/z5YVZ3VVJk1BK3XzKXkTouiEZ8e4f+ZjPrUBP/HxAk/t0rVPyr+Z8V9orG0feLv7x4TMGNa0P/8rmcAAODnVP0jTb61jP/7QdSnVeX/W/D/SpqB90D2v1b5//vvtJ1sUJ216GuVAciYgKwRKAPiflbsZ3YEqNcEbAEhf0l+jpIU/bWITyvffztpsK2J/6zg/xic698j/EeiPrNfl/sDxzP3NAinJgYxAADwc6r+kZx/r/Cvifv72xEj8N7I/b83Gn4fueBrlvjPiI+ek4HSaQrKwOSURxiA3iz1iEEYrfJHIz7Rbb3PqPj3bPO9JRt8Ryv+o6/HvTx3T8tIf0DVCDAAAPCzqv5nS2PO4j61fP995f5I6LeuRQxAK/N/1Ki8JbepzmzwXWEAogIlc0IwwyhExdWjGiszoilrDEpi90NW9LeWdh01zH4mxX9G8H8kN/l+TpjsM2uL76w+lP0Bv9t7TgN6TgX+z6knAwAAP6fqn8n5R4R/rbLfers3DUcG4K1hALKz/XuXeWUr/CsNwOyTglGjUJ5QXW31A0T6NUZuZ3/OUdFfi/nMrviPNvj2TvZZscG3d6Z/5CRqn/z7fX9Af0CJ9Lls+777LxcAvmfVPzrP/+1klGdL/I+8HRmATOU/Ot2ntlV1dUPvM4gKmdlG4dmxipZxi4qoEjSBUcFfi/i0qv2RiT7Xzvn9oxn/GRt8H13xH3ld7hN/r8/uD+g6EWAAAOBnVv2j4zx/JYX/76QBuK/8t5p9s2M9Z43v/G7MMAo9gqpXZEXjVlsZMwi9r4Nar8QtGfNpCf/alt2ouP/oGOe5YonX7Dn+2fjZIyr/o6/jqAFI9QgwAADws6r+95X/aNQnKvp7DECk6p+p+Edmrm+LhfQjxcMrGIVeMbUvrKhm75eJVf5Mtr+34n8NVvE/GicD1+As/xVRn5XjPF9J+Pf8/u853YoUigoDAAA/o+qfyfm3Kv6/G7d/nzz/vSH+j/L+tZn+PdX+mTP5VwiJ3t6CVc3Ij+xdKA/8fo38vaLbknuq/bdKtb9nrOesan9mnOc1GPO5Lcz39zb37i/yf8GMk63W/x2FAQCA71v178n5R6v9rffRyv9Z5Ken4j+a2S4vmm+fWeGOXvuptJqbMxGf1tKuWyVO8zlJ/M/c3FuL+Vwn5vtnNfY+Kue/ysRm/n2no0EMAAB836p/NO7Tivr8Le5/B67VxH8k8nNvYLaDBV61eM+IwCvlMU2FPZXAWbdL5x6D7Zv2P0QWqUUr/Xuj2n8LzMpvNfleB8V/ptqfEf4zoj6rYz77i8T6tgVFgFTTOwMAAM8/4n1E1b8V94lU+u9vR6v/rcjPWdW/Jvx75q6XBZtto3PuV88JLx3TbGYsOHtUDGdmz0Kkyl8Cgn+viN+W8B+N+2SFfm2ST+8M/2tilOdtUPTPrPbvD+z32Z7ULNw8FWAAAOB7Vv3fT8T/r0bcJyr4zyr/vwNjPlvTfY6MztGc/p6JLBGBV0p/HCF7EjAyCrB3vOUMozDLIESf19tfED3xyTbz1sT/NdjcOxL56Xn8umiiz6Nm+H/liv/LnQgwAADwnOkOj6r6R3P+LeF/ZgLOKv+Zqv9Rxv+o4j8i+Ge8ZeMJvVtuM8f6WQMwYhTKpFODVcvS9sTpT8vk3TpiPtmc/9loz6gBuAYFfyTiMzLKs0f8f9V8//7gqV3bwO+O6r9dm4AB4HtU/SPiPxP1+Z0wAJG8/1sg7nNU8e/ZrtqKbZwJlWxGecYpQI/4n73ZdsbpQWam/vbgLH+kkXfvbOqNCP9bQ/S3cv+Z+9eOan+kqTfS3Hv2b6g8sOLfI9RXVcJnmIW98dy98+tyAgAA36jqX2vyjVT9fycNQCTycxb3uTTGePaK/pZ425M55VvJRYN6+wG6m/kqr6OR+6XkNyf3xIZ6G7h7m7r3zqbePSn8b4mqfyYCVBP7mUr/Ixt7XyHm8ypRn1U9BOmpYU4AAOA5Tb6PqPrfC/P7rH7v21neP1L1vzQae8/+4+4Va7U55C1BcxsUNbMNQO3107rfXAw0YAx6TgZmLeJaIfwjzb21Jt9s7CdiACJZ/ojon53vn1HxXyH6v0t1ew/+n7MfPF7tPWIAAGB93Ccq2mZV/WtLvGpV/3+S4j9a9e8R/iOz1veAmInmmHtNQEvIjEbFRgR/5PHW54vEh2YbgWzkp2eiTzTu01P5v1Y262bfZ8d3fqV8/7ME//7CFf7a17kFH/+f6yJAAPD9qv6/KuL/9wTxH836//d13//dWpnX1kbVjDibZQSioqe2kTR7AhB5DZUOcd/z3JmnAj0mYLb4vw28xq7Bbb49BmBE7Pdu681s7L2Vx+T7VzX17t8w/tO1XIwBAIC1y5pqYukSEP8jVf9Wxv+foAE4mvTz9595P93nbHNv6/h678xeR+/fHlD1nBkBGqn+j5qC2acCM04BIrP8M7GfnshPZNLPrcMAZIT+Z+PPykZ8Zp+ARRd3lcWz+/cf9H9Q+mNEgADgOU2+s6r+tbjPr4To/yco/u/z/tEG30y1PzNb/ZZoaOyZbnJ7sROAEQMwS/RHTgZKZWlba0rQyHK3meJ/D7yGrhNMQDbDPyPiM/PUa9U0n53gT8d/SrA/gAEAgAfFfcoDqv5nM/pbov+fyVX/SMW/Fr+ICP6a6LoFBdG10UPwSANQq5Q/0wD0nASMRIHK5O3OI5n/lgHoPQUYebsFX++3oNGNVvwf0dj7KuM7v7Mh2BkAAJgf94lU/WuNvm+Vyn+mybcW9/mnYQpqIz5by7wywv9MdPWKqltDKNWE3D7RAERyzb2m8hXEf6b3IGoCRiJAPfGfW2fTb9QA3AKvz+vAa7l3bv8jxnhGejV+0hjPlzUEDAAA9G0u7WnyfUTVPyr8M5GfWpPvJTDHvyb8j+IUreVJM2IR18EmyNJpAEZiQF/VAMyMAc3M/q8wANlY0G2wwn9dKPr3htEaWYJH9D/eENgDAACLmnwfXfWPjPSMGoCzyM+9+D/b4BsR/jUh1ds02WqKPDoJGDEAr9YEnJ32cylr+wJe3QDcBqdL9fSjRG5npvZcO6daRQxAKX0xn5kRH6L/AWaAAQCAsbhPtOofFf+jVf9/Bir/R+L/7U78H1X9e4T/yJKkljGo9QaMjkHszf/vE06WXuEkoAw0BJcy3gcwkv+fZQBGGtNXNa6PTPKZNb9/pNpP9D/YDDAAAAj/8bjP2UKvR1b9a4I/kve/b/RtNflmhf9ZtX/GBtSj+5mK6pGQGon/RMV/j9Hs2QD8DANQSv9I0JU9AFEDsCd3TFyDxqBX7GfM6q3y9y4lF/OJNPUS/V8QBgAA4T9ejY1Gft5ODMDMqn+m8l9b6lWb6T8i/D8bwv/z5NqZETiLBdUMwIxZ6CWZ/98HNknPOAUo5TXy/89uAr519gLsQZE+ezfFjGVdIzGf2dV+op8BAICXF/4zmny3OyH91oj8ZCb8/JMwADXxf1T1/9uonOX8z2b4n4n+a0Pk195GDUDPDoAZ039GegBmmYBS5s//zywGe6UTgB4TMBINmin2Zzb09sZ8VPsZAAD4kcK/VET/2UKvy11F/b0S+flbkPdU/WsGoNboe5b1r8V9bkHhHxH7HwkT0DIA2ep/NjtdKvGJRxqAntOA8kDhv2IPQMQE7I1Fc5mJQKNmIPqx0VhPb0PviqZe1X4GAAC+tfAvnaM9o42+M6r+2Sk/0dGeZ3GfVmPvWZX/o3L/Y9AAHDX/tgxAT+NkmTj9Z7TxfKQ3oJS5zb4r9wCcCdLWFuDS+JneBszAyLWeCn/vydTMpl7VfgYAAL6c8B9tuByd638v/u+XbP1OiP+WATgT//dLve7FfyTuc1Txr1X7j0T+x0QDcE1O/Rkd+dkjpMoTTgJmmoLSYQKy1f8tISgjBiC6EXjECPTe3pMGdGalf0XMh+hnAADgpUV/CQiSbdKEn0ulyfd9cMLPP4ONvmebfGtxn0jF/zMg9j8CZqBlAFqLwEYy/7dOgdVbMY2eSmUMwIgR6L0/Ev3pbQKO9gGUgKC+DRqC6HNGGngfPbuf8GcAAOBbCf9szr/W5Jud8HMU95ld9f+dmPDz398hEvc5G+FZq/R/HNy/v90yALXc/0jD78zKf6/4z7xWZ5wGlAknBqXDAETy/1tSlI6eBIyagWglv7e6v7ra3/O6JfoZAAD4McK/J+t/JvzfJ1X9z4R/Jutfi/v8J0yOmnv/E+At0f9RuR6t/p/N/a9tVM1U/W+TstTZLagjUbUeIzDLHGTjPtHm354IUHYiUEmYgGhUKPO83nGdo9V+MR8wAAC+peiPxAp6c/49Wf9ZS70iVf9/GhN+3pNNvkcjDT8bUZ+W2P/oMACRzP8tOO1nVrNv79SffUGjeukU4RlTUAaiPrOiP73NwNmTgH3QHLReT6sF/4rZ/UQ/AwAALyn6R8VSNOtfW+oVbfRtRX6yVf9/KhN+fiVHe541+J4J/4zQ/9OIBLVy/63IT++Yz5G56bOiPyNGNiq2s+K997Ge2M/W8f2J9AKUYGxm1ttodj964qTaDwYAgGp/mTNCMbrJ92yufyvr34r83Iv6aLPvr0qjb3S0572IOZvsExH9fwLXItn/VuV/VdW/TBj3uS98/Y/EgmacEmQF/0j2v0zsBZhtBkYMxOwqv029YAAA/Mhq/0zh3xL/mUbfs8jP38L9n0rsZ1bV/63UR3seTfcZEf5/EuI/G/s5avb92wQczVqfsdwrO+5zf8D+ila8rVf8l8Xif7UBmGUCyoABKJ3mctbYTjEfMAAAvrzgjwqGWcK/tc33TPi/3eXuIxN+Mht9j7L+vxtz/bdG1f9ouk8r6nMk8P+cCP4/A5n/o0bf1pSfWRN+ZlVbW49vC1/7GWG+4rEZVf+RGFDUAGSMQVbYZ4R+dmynaj8YAAA/RvRnK589031Gqv694z1/d1b9a3P9o1X/o1n+ZxX/P8H397dblf/rQeb/+uAJPyMZ65UGoMcE9BqBnqr+SNZ/lgHoiQP1GoOswI/+maU8ptpP+IMBAPBSgn90IkrPhJ+ZWf+zqn82799T9X+/MynRJt9a1f+s4v/n5PZZD8BHJfPfEv7Xzo2+M0d7zmysXBEFyhqAGeZgRPj39PZk4iujRiBape/5mEL0gwEAQPCPiZzMEqSehV6RCT+1KT+tvH/tBGCk6n+00Ot20OTbyvkfifteA9Ab+Yk2+UYXK/UI/9GlSa3njBrkFacDvR8zwwCUBScBo2agdIr72bEewh8MAIAvKfZ7lnjNbPCNVP2jc/2zkZ/fjWp/bcLP7Kr//RKv/963qv1ZAxBZ8JXN+teq/itz/r0V//1J0bgZ4nyb8NhI5X+kiTVrBGaaA6IfDACAHyvyZ2/tHan6XyZv850V+fmdnPAzUvU/ivtkhf+fjsp/NvJTq/r3NPnOmu6zOvKzP+Df0gpjkBX8q08ARk4FssZgVaRn73yNEP5gAAA8VODPnuHf09xbBoR/K+t/v9QrutH3d6DSv7LqH4n71KI+UQMQif1ExntGxP/syT5lUtxnf9C/z1oz8T7RFIwI/e2Bv2tmmYBeo1A6l3HNEv2EP/p+sey71w1AwD9ldv/K5t4tKfwvyaz/+12F/t4A/BMwAPe3Z2b9ryejPWs5/z+d4v9PRfR/TKz6P2qk50xh9hX+za0W99vE32G9YrjHDDxK5K+OlgEMAPDFhfZ3n+bTs6F0ZLpPtOrfavT9Van6twzAkfjvrfr/Lf7vIz+zhP+fwKjPz0Cz75HovyZz/rcS36r6SsJ/n/z7ZFRgb4uvP+p3Z+bnlRHqvY+tOEUi2MAAAET9y3w/Zuf7e6I+PXGfWtb/7aTqH4n8tAzAkfjvrfr/LXyvB5t8PypjPe9F/b+d4v/zIPNfE/6Z6T6Zqv9q4f/qAmxGpX1b8Ngjf8+OmICeCv6Mir5qPxgAgMB/6b//yq2l99d64j6XgSbf0UbfiAF4VNW/1uRbE/b/JsV/Tfj3ZP17t/hmliuNTvbZv/kJ3UxB/8zfvSMTg2aJe6IfDADwjYX+JuYzdYznmeiPVv17RntmxnsezfdvCf5Wzn9m1f9omVek4p8R/x/Brb4jVf9Zs/yz4v+ribOtPH4T90rjsXKC0gxTsFLwE/1gAIAXnVzzE79Po9N8VmX8Mzn/lvCvNfqeVf1/BQX/70ST78yq/5n4/7fDAGTm+0ey/hHxn636v0rUZ3/h30tbed6JwsyP3Rf8XFaIeqIfDADwRf8D/O7GYUaFL9vUOyr6Z8V9alX/1ojPXwGxH437rKz6/yfa/z2p/LcMQGS+/2dwws9Zk28061/K8+b47z/sd+b2DX8Hzvg5z2zQJbzAAABPqFp/tf/ItvKazYMzoj6RuM8lOdYzmvVvNfrOEP+/KnGf97uvc2bVv5bxbxmAj5PYz2dS/PdO93nW5t4Z/xnu3/Df/ncqfsysyu8vcDoEMAAwfWbhf1abmE8ZneQzK+Nfy/q/Jef6RyI/v4IV/t8nZqEm/GdW/WtNvn8L/kzsJ1r1/0w2+day/iUZ93nUKM/9h0ckXzFy+WjDtr9IJAxgAPDjRP8zm9de3QysMDcrhP9oxX8k7hMR/7+T036OnlMT/u93wn9l1f9I+NcMQCbyU2v0bVX9Rxt8v3tj73c4Xdy+ULW/vHgPCLCEd98CfOFRdeUJ4+q2b17xf2TUJ7vBtzXd53Ii+t+CWf8j4f8rUe0/avBtjfZcUfX/N2gAWpn/WqNvLfJz1uQ7K+c/GvUh1PLfh+2bCuFXjH0BDAB+nOhfOZv6WXOtv4JhWCX6ozGfSLU/G/c5yvpH8/6/KtX9iPBvxX1WVf0jwv/fgSk/10bkZ2SZVxmo+j9yfv/+Q0ch7z/sBIDYBwMAvNCEmfKENfUr40SvFKPaSv/yrkzFvwxGfaJNvpkpP63K/69gxj8S97mcCP+ZVf9M5f9M/Ecafc/E/97Z5FtKbqrPzIz/dxB5+wv9rvoOQpnYBwMAPDC2kxHwI9dWmIWvYAYif+eZozxLoNo/I+7TEv/3wr+V+T+r8t8//70y0/9I+J9V/f/OzvdW/aOZ/49E5KeV9f/vax6Z7nNf/dfY+3OMArEPMAAg+stILGXkOVnjMCtS9F1HeZZgzCdT9e/N+r+fCP9fQQPwKxH1OYv71Kr+90I6W/VvGYBIs+/n3ftrR9V/5ljPVaKfyFsnijcCH2AAQPivEuA9MZUVxqB0nh68SsRqdHlXb87/siDu04r81MR/1AD8Cs7zf3uxqv+/nY2+0Qk/2ar/LOFvwyqBDYABwBdpKl0p6LdFpmDGScErLPR51DjPLVn5z1T9729Hqv4Z8X9mBs5E/6+DryPS5PuIqv+/E2b7z8z6r27wJUQBgAHAF5om0yvsayK153bWKIwYgVWmIGMARib69Fb8szn/M+GfifxEm34joj8a9zka7bm66v9vx2Kv+8r/iqx/ZqzniPAn+gGAAcCLVZfLBIG+Tbg2YhbKxNOCV676318bGek5I+7T2uZba/Z9PxHxv4Lxnqzwj1b9j8Z7fgTEf2/VPzre83Ni1X9U+BP9AMAA4AsL/1Ghn6lO9z4nawxaj63ayjs7cjVzc++MsZ6RrH8k71+r+r8HRH+P8L+c/AweXfWvTfn5DG70zTT53kpug6/lXQDAAOCbCv/M/Phs7GTl+1VxotVRoBHxPzLPP7PIa7TqfyT83wKV//egAXivTPV5P/haLgdm55lV/38bc/3vDcC1stF39mjPV1ngBQBgADA5Rz4a32kJz1mPtZ4TNQhnj0dOB57VfzFrkdfsmf7ZKT9vicz/e0Po10R/Tfi34j77gfC/HozbPGr0Ha36/xnI+l8f1OSr2g8ADAC+ofCfIfaz8+ZbtzMGoSw4MfhKjb4ZA5AV/pmqf1T8RwxA7TnvJ0u87r/GLRD3iWzzPRL//w6M+PwITvl5dNaf8AcABgDfVPjPiJZk8uYznlsGjEKPKVgVB5rd6Dsy2nNkrn+t2bcW+zmL/5yJ/KPbb8mKf3S0Zyvr/3FSzc8u9vpINPr+9zXdTqb8ZLP+pbLBNyP8iX4AYADwwsJ/tIm0V7y3rkeuZc3BzBOCZy1ZWznTvyb6eyI/lwMR/j5gAN4b8Z5IxT8i/Eez/qur/q2sf88231LGRnsS/gDAAOCLCv/oyMgySeT3Pq/HMMyMEM1u/u2dvjTLAIxGflqV/1rsJ2IAatdr1f6zyT5/f2/2g7jPmfD/uwr/JzDlJ5r1bzX6Rif8ZLf5zljmRfgDAAOAFxH/j1wSla0yR8dN9lawsycHvWZgZvRnpgF4VOQnk/lv5f7fAlX9SKW/FvW5BCv+tap/tNG3Ve0/E/5/7k4YolX/64Hgvx38/aKjPTNVf8IfABgAfCPhP0Ps90ybWfVWJpqCleM+v1vl/yj7HzUAbx3V/rOoT0/c53on/O+n8vybNACRCT9Hwv9RE34IfwBgAPBNhP+sSn9EXF6Sj41ce6YhmBkBWpn5L4nv7ZHo305Ef2/1vxUBat1+myD8W3GfTNX/T6PKH4n7RKr+n3eiv2fCz+gmX8IfABgAfLGqf0Y4lolV/Evgdu/zZpmDnsjQisz/rJ9l7e91GWj4bTX99pwAZN6fCf6jcZ414R+J+5xl/T8qFf1I3CeT9Y9W/UcXepVgzp/wBwAGAN9Q+PfMiI8K+Esgb9661mMOjr7OMuGE4BnZ/0fk/rPRnx4DcCbu3ysfc2lU+zPCP1L1z075GRH+I1X/s7GePXEfwh8AGAC8sPjvyfn3Cv9LZxV59P1sc1D7u/UYgleY+d9zenOZNOu/NvbzLWEE3gKNvG8nEaRo1Cdb9f8I5P0zwv9RVf9Mk28k7kP4AwADgBev+meF4pmwvQwKx1ZFOXO7di1rDmbHhVYsBRuZ+jOr8bcn/hPtA2jl92uZ/lnC/3ZXXT/K+mfy/hnhn8n614T/zCZfVX8AYADwxav+GeFfOmM9WZEfFZi152TMwaPMwCtU/3vjP5cJ+f+a+L8kRX600p8V/mfTfVpV/1bkp3b7kVX/W0D0E/4AwADgG1T9VzeF9lb2L8EISc/jEXOwHVSHL50xocuAARjtAVid/790TP9pnQJcAoL+LXByUBP9l8bJS034j1b9M6L/TPx/PqDqL+4DAAwAvnHVP5rzz4zsjM6D3zqF/ay3jBmIxoZ6DMEjGoBXRIAug03AGSMQuRYR/bXv+R7M+fdW/f9URP/RWM9ok++Kqn9P3IfwBwAGAF+86j/SCLoNiv23pGhcbQi2gKi8DIwaXRH/Wd0APKMJOPPzfev4OUZPW1rC/6jq/3Ey3rNH/EfiPq9S9Rf3AQAGAF+86v/sCEhU2L91iMO3hacCM4zApczbBbDixKdnhGv0FGDk9bAFBP+ltDcuZ4T/9UB4ZyM/Zybg40D8z676t8Z7FlV/AAAD8POq/rPmvmeE3ltHFKTndq8hGDEC2dGijzQAs6cAjTR4Z0+Gar0Zmd6KrPCvZf17xP+fgZn+r1L1J/wBgAHAN6j6Z+b394i6t85RkNFmz6gZeLYRuJzsDnjGErBSGUk6+yRgZLTrFoj2RKr9Z0u8IsK/VfX/GBD90ek+j6j6a/IFADAAqv5Dox4j4x4vg5NeekxBb6b8MrhrINuU2msMtgf3Asze4pxZwlaS1f6zWf63ivC/n7f/52S5V1T0/zkwER8nvQVXVX8AAAOA2VX/1vKu3ubOyJz36KjHGcZg1AhETUDPpuKZ4n/lONDeWFDP/RHRfxbzaU32uZ5U3c+m/EQMwFnGvyX8j0T/I6r+mnwBAAzAFxP/s6r+oxNd3pILni6BpU6jRiA6OvKR0aBL5ef3qG3AIycBpdMMZIV+VvSXAzF8S4z1jOb9WwbgoxH3yWzyVfUHADAAhP/wIq+Z4v+to9I/sul11AjUDMBbcjfBNiEaNCL+H2UCIqcBpUPYb5U/Kyr6S6Xav9+J5kjV/yNY+f9oRHzOKv61sZ6fJ1/jmfBfVfUn/AGAAcA3r/rX5vcf3c/GezJCv9cInBmCHhNweUAsaCQCVAY2CI9sgo6eDpRAJb9X8J+J/vtq/36Q77+dZOojwr8V/flINPfObPJV9QcAMADE/1BeOxP1yVb6M8I/awRWnwBsk03AihOAkcbgyJ6AjCnIiPzo37sm+vdKdfxvIf0ZrPp/nlTu/zROAj4Cs/w/KlGfz4NpRKr+AAAGgPAPz3IvD4z6RCv+vW8zDMDsE4BtQl/AzDGgK2NBWYMwKvbLiYiNNPYejfRsZf0/T3L5GQPwkcz4j8R9VP0BAAyAqn8oepGd5d8r/Fe8XV5I/G+TmoJXTgGaZQZaAn5LfJ5slT8q+o8y/rcD0R9t9P2s5PZrmf5atf8j0ODbivuo+gMAGIAfLv57G33vs/4jwn+G+H9PRoQyY0FXZP57Kv8rDMCoKdgGT5/KpNhSRPDX8v23YINvZsrPR7AHoCb6WxX/zw7hr+oPAGAAiP9w5OfSkfVfUfF/n1z9z1b8Zyz/mh39uUw0ALNOC7ZFX8feEP1nk3x6hX9rqVevAchW+zM5/+vJCYeqPwCAARD5mbLJt7e591HCPyv+Hyn6o4L/FQzAo9krt7Oiv9Xc21P17zEAnxOEfy3nfz2p9qv6AwAYAOI/FflpjfaMiv9WNOf9yVX/1SM9R7bWluDtryrwa6I/G+85y/fXKv63A9F/PRDg9wK9ZQA+A/Gej5PPfQ02+F4bUZ9bQ/QT/gAABkDkZ4rw7436vE8wADOq/X8/tgUEf694H4nK7H997P5kE7CXOWI/EukplThLRvhHqv612E+r8fezQ/SPCv9oxf/oe0z8AwAYgB8i/jORn6MK91ug6n+ZKPbfJ4z1zFT5t4bYbwn6I5G+H9wulWu3///Pvr9dTq7NFu8jn2PvrPBHK/37ScW7J+5zPRHgUQPw2Yj0RJd3zRD+qv4AAAbgh4j/WXn/zISf0Yp/TfS/P7ja3xL6tWr9mXi/F+l/vy8n185M2/5Xzn//S/RfFou00ep+S2hGKv2ZfP9+IpSvFQPQiv2cVesjIr8m+KPC/9owNqr+AAAGQNW/lBLLjc/M+s+I+/RGfSLZ/mhcp1foH4n8/94fifr7k4Do+7M/57Kwwj9a5c9M7SkVwZ+t+Eeq/rWG32tDyH8EzEFU9H+emJRag29E/Kv6AwAYAJGf/3P/kljqNWOs50jOP1Lx763ut4R+S9hvd5X5v4X737dvf30dZ5/z0vl+ZaV/tNpfi/iUQMSnlfG/JRp9rxUB/tnxlqnytyr+t86c/y3wvVX1BwAwAPL+w3P9H9Hk2yv6e6r75UTwbwfV++1O7G8Hov9vQX8LTgOq7VtomYBnZPtHK/6txt6M8M+I/2tltv5nIwqUebsmYz6RuI+qPwCAASD+0xN+WsJ/a4zI7Mn6z5jjXxP9tUhPpLp/JNT3u899L/ZvjShVpM9ipil4ZNZ/dtSnZ7JPLe4TnfZTMwDXYEW/VeWPNvbWRnr2LPNS9QcAMADEf1fevxb7WWUAzvL9M0R/ORD+ZwL/TOSveJthCp4R+4lO8+mZ7FPL+u8ngvmarP5HTgKuAaHfyvVnYz7ZBl8LvQAADMAPF/9nBiCa939rNPv2jPfsqfZn5u63RP9ZlT9imMrAtUeagrKg+v+Iyn+00Tea+b+dCO4zYZ45DbgGKvyfQdE/UvFvxX2IfwAAA/DNxH920s+RaFyd94+YgUtQ/LdEf7TCf1TlL6Vv627k46OmoEyKD82a9d+7uGtl5T8r/meYgGugsh+J90Sr/bfK96FlqIqqPwCAAfi54r8mKCPNvlHhfxms+N9//mzE50z0l0pspyXiS2JzcgnGr8oDTwlmGIDext9WDr1H+K80AK2KfaSqfx3I9meXeGWbfIl/AAAD8M3E/+ikn0yz70juPxPz2ZKifwuI/qzIH7k2YgpmGIMV24B74j89JwC34Jz/vSL+awbglhTv106xnxH+2ahPpNeC8AcAMADEf2rEZ2vKz2WS8L+cCP9LUvS3qvxRod/aqlw6ty4/44RgdfRnRfU/YwDur12TU4BuDfEeFfmteM81KPozk30iwp/4BwAwAN/IEKwW/28TxnzWPqYW74lMsBkR/RFBXwYfX2kIMqZgRfxntQG4VW7POgWImIGIwK9V+GdX+zX5AgAYgB9Y/Z8p/s8MwNuk2M/l5MSgd0HX3hA1W0PwlzI+F3/mlKZHmYHZ1f/Mpt+emf9ZAxBdABbtDbgFBX5W8Ney/TNGeu4dPzcAABiALyb+S0L8XwLTfkbGfEaF/1sg219r6i0nW3gjFf6ZYy9n/Syzm5tL5xjS3r/DjObfMmgAepqAb4mtwBFjcAuK/WsgpjS7uVfcBwDAAHxz8V8C036ym31rVf9o9f8SrPjXxlZGJvlEK/094jZ7PyuuZp0M9JiCVeJ/lQFonQKMmoDMCUGmuh8V/LeE6I9W+gl/AAAD8E3NQGazbyvvvzWq/pdEjj8T88nk+8tfFf9S6hGh6OeLVq9bAqtXcK0wAq0G4kefAMxoAo42A88yAz0iP9LM2zPR5+i2uA8AgAH4YYJ/tvjPTPu5BIR/bZJPb75/pNo/ElHJmoFnG4ESjES9whKw7ClA70lAa1LQqMC/NUzI3rm1N/N6VPUHADAAP2zyz2jlPzrx51KJ+Vwa1f7LpHz/iOiPitHZpiAqxrbS1/uRORkoEyv/vXsAepuBMz0BkROBPSnsb0GjsQ9W+2e81oh/AAAD8M3iPmVgHvzlpAn4klj4dak09EYy/mdTe/aT6zUhHM2gZ8dRzjAEGfG8DTYNZ/YbzBD+MwxAbwyoNxa0J0R8JMbTyvJnm3oJfwAAA4BQFbhn1GcmAnQJCP3LyUnD1hCe+19/j/0u5hPN9vfkzEtQhEUNRDSPvT9patCMkaePOgVYZQR6zEH082Tn9mfNprgPAIABsPH3sAH2KAp0qYz9vCSq/5GYz6yozx7oDSiDufKea6WMzV9vibN94oKx1rUZlf/sUrBVcaBINCjaO7AHG3Zvga+hDAj/nhMl4h8AwAB8802/0ex/pun3khT7mfn9EZEYFaozmklL8rHeam1vHGgkEjTzBGAvjzEBo43BUUPQEvK35Mf3xntmvnYIfwAAA/CNq/+lU/hnxf8lEfG5BEV/T8a/LMqPlwXibcbI0NXbhcuEMaCz4kB75891xAxEK/fZx8uCiI+cPwCAAWAE0tN+tkZ1fqYZ2AINvvfvIxn/aLZ/pkCc0RcwIv73hBnMngbMNAC9i8FGTcDqn/ut8/OXgW29cv4AAAbAt6Aq9FqZ/2j1f5tQ7S/JmM99zn+m8F/x1nMCsLoZeIYJKC8QBZptBMqkU5+e6v6K/hBVfwAAA6D6XxX8JTjuszb/v9Yr0Kr2b4GoTyTus0L438p8wVcmN3Duk2NizzIAq03AiBkoZUzgP2pELOEPAGAA5P/Def9WDOhsBOgWHOO5usF31mz42wNOAGbHf/ZF/SJnRmCmmMzGmaLjQTNL2jKGIDP+NWv8Rowg4Q8AYAAQFndRExCp/mcbe2c0+N6LpZXV/lsZmwbUW/kf7QHoeW2UCVX/Z5mAFScDpUPUR/6sVZuhCX8AAANgA3A1frMFG31rPQLR04WI+B+Z7FMT5s+a4LJa/O8PMIs9hqD365rVHFwSJwMZ0T4jwjM6xYfwBwCAAehqBt6CE39qfQG9UZ/9IFKyHzT5lsrpQG/V/7Yw/vOVmzu3zue8YiQoK/57TglKZ4yn92c96+QHAAAG4AcK/ZLsCdgCpwA1wb9Voj37ifDfJjX43h5gAkqZv/TrlcY5bouF/exdAaO9AqPCPvNnj1T7CX8AABiAcIxjC47/PBP+2ajPUczndvf8fSDuM2ur66s0+45UgrPP217wNbyXuZOCeg1Br2HrEfqEPwAADMDSHQCt04BLUPhnhOXeaAC+/7jINJdVcZ9bWdfo25P5/onLnPaytk/gEbdXxLkIfwAAGIBw9OdoN8CKt8g8/6M+gBXTfW4TGoHLQuH/FSrC24OF/ar+gBFzMFvk9xg6wh8AAAZgmimYJfizVdroxz6q6t8T9ykvkPX/CcJw1mnACqOwUvQT/gAAMADTNgKfif/RCvHsqv/sef6PbvB9RKPvTxGII2K5Ny7UaxjK4MQmoh8AAAZgufjPbgvOLPPKVP0zG1dvT1roNXOs5+wRn/sLTAJ6lHgdEdGzTwxmndQQ/gAAMABTm36PxH9U+Eeq/hFhtCXjPmVwe+8rVPy/S+Rn/yJ/5qOMwaxKPtEPAAAD8JATgFr+v2Umeqv+W2BR04rYzyOXeL2a6N9fqPl3teiddUqyL/pYwh8AAAbgKbsAtoCoj/QERKv+0X6A2ZX/Fc29X0X4zxKWe+M19GoCdoX43p/05wIAAAZgWvW/Ff+JGIls1b8sGvH5Cvn+ldn+Z1T9yzcRs3t5zukB0Q8AAAPwstX/sxOASJNvtOq/BeelzzAAI6L/VRt7X1U47uVrmon9hT8GAAAwAA+r/pdg1Cca59lOGn6jW33LgPgvZf4M/1HxP2OyD1G5/nuyf+PTEAAAGACnAqH7PXGVLVHVPhPsZXKuf2Rj7yMm+hCfP9MwAAAABuAhwj8q+jNV/2yzbyTyUyYL/kdm+2dk+onLrx8dAgAADMCXF1hbRfD2TPqZKf5LR9W/R/y/cr6fSPV9BACAASgq/yVwCtCq+m+NaMss8V8GBf+rjvHUSErkAwAABuBLCKTtRAxvk8V/6RT7j1ratXJuPyFK3AMAAAbgJYX/isp/Gajuz6j4zxjjuWJR1KsL443wBgAADMDXF/x/x332SeNAo7P+Zwr+7zy7f1dhBwAAYAAeVfXvmQpUktGfMhjxGZ3f/6wRnoQ1AAAAA/Cwqv82kFvfAkI6W/0v5fWbenciHwAAgAH4LiM+S6XxtzYVqLXlNxLdmR3xebboJ/YBAAAYgJep+u+NCn5vTGjEAJQXmuZD8AMAADAAP3JcYiYmNMsArJzmM1P0E/wAAAAMwJeN/exBExCZ9lOS4r53S+8jtvUS/AAAAAzAt2j6vRe020AGvif/X8rXqPYT/QAAAAzAlxzv2Vvx3jqF/6zqfuvPKAuq/UQ/AAAAA/AtzcBRJGjvzP2XB4j9FUu7iH4AAAAG4Ec3/fZ+rhFx/4xtvUQ/AAAAA/DjK/8jwn+G2B9t6iX6AQAAGABURO8WqKBvQcEdEf2q/QAAAGAAXmAUaM/0n4yAV+0HAAAAA/Ck6M+Z8H9EDKhMGOFJ+AMAAIABSAjh7WA3wMjnzZqBVTEfoh8AAIABQMIU9G7EjYp7MR8AAAAwAE/eCNx7CtBb0RfzAQAAAAPwxcR/TzVfzAcAAAAMwIuJ/21gCtBIpEe1HwAAAAzAwmlA9+J/G6i+R66Z3Q8AAAAG4Aniv3Z7tIk4U9kX8wEAAAAD8OAIUBmM//TEeQh/AAAAMABP3gCcFd/7pOuEPwAAAKaz7fuP15bbyfuz580S7oQ/AAAAihOA8nINwbNOAGZ9DgAAAIABWNAMXBonArMFPdEPAAAABuCF+gFWfRzhDwAAAAbghZp/V5kFwh8AAAAMwItk/veJ8R+iHwAAAAzAN4//EP4AAABgAL7g5B+iHwAAAAwAE0D0AwAAgAH4qSaA6AcAAAAD8I1y/xuhDwAAAAZAIzAAAADw5bj4FgAAAAAMAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAACAAQAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAMAAAAAAAGAAAAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAgAEAAAAAwAAAAAAAYAAAAAAAMAAAAAAAAwAAAACAAQAAAADAAAAAAABgAAAAAAAwAAAAAAAYAAAAAAAMAAAAAAAGAAAAAAADAAAAAIABAAAAAMAAAAAAAAwAAAAAgB/C/wcIk280jjYRrQAAAABJRU5ErkJggg==");
    mask-image: url("data:image/png;base64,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");
  }
.bg-texture-grain::after { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .35; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='.55'/%3E%3C/svg%3E"); background-repeat: repeat; background-size: 180px 180px; mix-blend-mode: soft-light; }
.bg-preset-starfield { overflow: hidden; background: transparent; }
.bg-preset-starfield .bg-starfield { position: absolute; inset: 0; display: block; pointer-events: none; }
.bg-preset-starfield .bg-starfield-star { position: absolute; display: block; border-radius: 50%; background: currentColor; box-shadow: 0 0 3px currentColor; transform: translate(-50%, -50%); }
.bg-preset-starfield .bg-starfield-star.is-twinkling { animation-name: studio-star-twinkle; animation-timing-function: ease-in-out; animation-iteration-count: infinite; animation-direction: alternate; }
@keyframes studio-star-twinkle { from { opacity: var(--star-min, .1); transform: translate(-50%, -50%) scale(.7); } to { opacity: var(--star-max, 1); transform: translate(-50%, -50%) scale(1.14); } }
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
  .bg-preset-starfield .bg-starfield-star.is-twinkling { animation: none; }
}
.bg-studio__empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--comp-text-sec); font-size: .8rem; }
.bg-studio__inspector { border-left: 1px solid var(--border-color); padding: .8rem; overflow: auto; display: flex; flex-direction: column; gap: .7rem; }
.studio-field { display: grid; gap: .3rem; }
.studio-deprecated-note { margin: 0; padding: .4rem .55rem; border: 1px solid color-mix(in srgb, #f59e0b 42%, var(--border-color)); border-radius: 7px; background: color-mix(in srgb, #f59e0b 10%, transparent); color: var(--comp-text-sec); font-size: .72rem; line-height: 1.45; }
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
.studio-field select, .studio-field textarea, .studio-field input[type="number"] { width: 100%; box-sizing: border-box; border: 1px solid var(--border-color); border-radius: 8px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .4rem .5rem; font-size: .78rem; }
.studio-seed-row { display: flex; align-items: center; gap: .55rem; }
.studio-seed-row input[type="number"] { flex: 1; min-width: 0; }
.studio-seed-row .studio-check { white-space: nowrap; display: flex; align-items: center; gap: .3rem; font-size: .72rem; color: var(--comp-text-sec); }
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
