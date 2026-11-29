<template>
  <select :value="modelValue" class="modern-input" @change="onChange">
    <option value="">{{ placeholder }}</option>
    <option v-for="profile in profiles" :key="profile.id" :value="profile.id">
      {{ profile.name }} · {{ profile.kind === 'project' ? 'project' : 'person' }}
    </option>
  </select>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { readYaml } from '../../../data/dataAccess'

defineProps<{
  modelValue?: string
  placeholder?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const profiles = ref<Array<{ id: string; name: string; kind: string }>>([])

function onChange(event: Event) {
  emit('update:modelValue', (event.target as HTMLSelectElement).value)
}

onMounted(async () => {
  const raw = (await readYaml<Record<string, any>>('data/profile.yml')) || {}
  const map = raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)
    ? raw.profiles
    : raw.name ? { site: raw } : {}
  profiles.value = Object.entries(map)
    .map(([id, value]: [string, any]) => ({
      id,
      name: String(value?.name || id),
      kind: String(value?.kind || 'person'),
    }))
    .sort((a, b) => (a.id === 'site' ? -1 : b.id === 'site' ? 1 : a.name.localeCompare(b.name)))
})
</script>
