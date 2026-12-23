<template>
  <div class="instance-settings">
    <div class="instance-settings__copy">
      <strong>{{ title }}</strong>
      <span v-if="description">{{ description }}</span>
    </div>
    <button type="button" :disabled="disabled" @click="editorOpen = true">
      {{ t('settings.instanceConfigure') }}
    </button>
  </div>

  <InstanceConfigModal
    v-if="editorOpen"
    :model-value="modelValue"
    :schema="schema"
    :title="title"
    :disabled="disabled"
    @update:model-value="(value: Record<string, any>) => emit('update:modelValue', value)"
    @close="editorOpen = false"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import InstanceConfigModal from '../InstanceConfigModal.vue'

/**
 * Optional row header for a schema-backed instance. It adds only the title,
 * guidance, and Configure trigger; the shared modal-only editor owns editing
 * and draft semantics. Hosts without a row can render InstanceConfigModal.
 */
defineProps<{
  modelValue?: Record<string, any> | null
  schema: Record<string, any>
  title: string
  description?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, any>]
}>()

const { t } = useI18n()
const editorOpen = ref(false)
</script>

<style scoped>
.instance-settings {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: .7rem .8rem;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: color-mix(in srgb, var(--comp-bg) 64%, transparent);
}
.instance-settings__copy { display: grid; gap: .2rem; min-width: 0; }
.instance-settings__copy strong { font-size: .84rem; }
.instance-settings__copy span { color: var(--comp-text-sec); font-size: .76rem; line-height: 1.45; }
.instance-settings button { flex: 0 0 auto; padding: .42rem .75rem; border-radius: 8px; font-size: .78rem; }
</style>
