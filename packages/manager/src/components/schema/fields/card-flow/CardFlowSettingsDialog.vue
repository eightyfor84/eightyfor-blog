<template>
  <InstanceConfigModal
    v-if="settingsCard && usesInstanceEditor"
    :model-value="instanceConfig"
    :schema="instanceSchema || {}"
    :title="cardTitle"
    @update:model-value="(value: Record<string, any>) => flow.updateCardField(settingsKey, value)"
    @close="flow.closeSettings"
  />
  <Teleport v-else-if="settingsCard" to="body">
    <div v-if="settingsCard" class="hp-modal-overlay" @click.self="flow.closeSettings">
      <div class="hp-modal" role="dialog" aria-modal="true">
        <header class="hp-modal-head" :style="{ '--hp-accent': flow.toneFor(settingsCard.type) }">
          <span class="hp-modal-icon" v-html="flow.cardIcon(settingsCard.type)"></span>
          <div class="hp-modal-title">
            <strong>{{ flow.cardLabel(settingsCard.type) }}</strong>
            <span>{{ settingsCard.type }}</span>
          </div>
          <button type="button" class="hp-icon-btn" @click="flow.closeSettings" v-html="Icons.close"></button>
        </header>

        <div class="hp-modal-body">
          <dl v-if="settingsEntries.length > 0" class="hp-settings-list">
            <div v-for="[key, value] in settingsEntries" :key="key" class="hp-settings-row">
              <dt>{{ key }}</dt>
              <dd>{{ String(value) }}</dd>
            </div>
          </dl>
          <div v-else class="hp-modal-placeholder">
            <span class="hp-placeholder-icon" v-html="Icons.generic"></span>
            <p>{{ t('cardFlow.noSettings') }}</p>
          </div>
        </div>

        <footer class="hp-modal-foot">
          <button type="button" class="secondary" @click="flow.closeSettings">
            {{ t('cardFlow.done') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icons } from '../../../../utils/icons'
import { cardFlowKey } from './context'
import InstanceConfigModal from '../../InstanceConfigModal.vue'
import { schemaStore } from '../../../../composables/schemaApi'

const flow = inject(cardFlowKey)!
const { t } = useI18n()
const settingsCard = flow.settingsCard
const settingsEntries = flow.settingsEntries
const settingsKey = computed(() => {
  const type = settingsCard.value?.type
  return type ? flow.typeMeta(type)?.settingsKey || '' : ''
})
const instanceSchema = computed<Record<string, any> | null>(() => {
  const type = settingsCard.value?.type
  const editor = type ? flow.typeMeta(type)?.settingsEditor : ''
  return editor ? schemaStore[`chronicle:${editor}`] || null : null
})
const usesInstanceEditor = computed(() => Boolean(instanceSchema.value))
const cardTitle = computed(() => settingsCard.value ? flow.cardLabel(settingsCard.value.type) : '')
const instanceConfig = computed<Record<string, any>>(() => {
  const value = settingsKey.value && settingsCard.value
    ? settingsCard.value[settingsKey.value]
    : null
  const own = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const type = settingsCard.value?.type
  const defaults = type ? flow.typeMeta(type)?.instanceDefaults || {} : {}
  // Show the same effective defaults the runtime will merge. Confirm emits a
  // complete snapshot into this card, while Cancel leaves its stored config.
  return { ...defaults, ...own }
})
</script>
