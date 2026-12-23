<template>
  <ModalShell
    :title="title"
    :close-label="String(t('settings.cancel'))"
    @close="emit('close')"
  >
    <SchemaForm
      :schema="schema"
      :data="draft"
      :disabled="disabled"
      @update:data="(value: Record<string, any>) => (draft = value)"
    />
    <template #footer>
      <button type="button" class="secondary" @click="emit('close')">{{ t('settings.cancel') }}</button>
      <button type="button" class="primary" :disabled="disabled" @click="confirm">{{ t('settings.instanceConfirm') }}</button>
    </template>
  </ModalShell>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ModalShell from '../modals/ModalShell.vue'
import SchemaForm from './SchemaForm.vue'

/**
 * Generic modal-only instance editor for any schema-backed data model.
 * The host owns when to open it. Edits stay in a local draft; Confirm emits a
 * complete cloned instance and Cancel/close discards it.
 */
const props = defineProps<{
  modelValue?: Record<string, any> | null
  schema: Record<string, any>
  title: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, any>]
  close: []
}>()

const { t } = useI18n()

function cloneObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? JSON.parse(JSON.stringify(value))
    : {}
}

const draft = ref<Record<string, any>>(cloneObject(props.modelValue))

function confirm() {
  emit('update:modelValue', cloneObject(draft.value))
  emit('close')
}
</script>
