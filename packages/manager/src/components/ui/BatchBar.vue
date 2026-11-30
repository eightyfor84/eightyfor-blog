<template>
  <div class="batch-bar">
    <span class="batch-count font-semibold">{{ countLabel }}</span>
    <label class="batch-check-all">
      <input type="checkbox" :checked="checked" @change="$emit('select-all')" />
      {{ selectAllLabel }}
    </label>
    <div class="batch-actions">
      <button class="chr-fb-btn batch-delete-btn" type="button" :disabled="deleteDisabled" @click="$emit('delete')">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        <span class="label">{{ deleteLabel }}</span>
      </button>
    </div>
    <button class="chr-fb-btn batch-clear-btn" type="button" :title="clearLabel" @click="$emit('clear')">
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  countLabel: string
  selectAllLabel: string
  deleteLabel: string
  clearLabel: string
  checked?: boolean
  deleteDisabled?: boolean
}>(), {
  checked: false,
  deleteDisabled: false,
})

defineEmits<{ 'select-all': []; delete: []; clear: [] }>()
</script>
