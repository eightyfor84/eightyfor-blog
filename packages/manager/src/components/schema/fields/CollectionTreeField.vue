<template>
  <div class="form-row">
    <CardListEditor
      :cards="collectionCards"
      :show-image="true"
      :title="cardListTitle"
      :hint="cardListHint"
      :add-label="cardAddLabel"
      :empty-text="cardEmptyText"
      @add="addCollection"
      @edit="openCollectionModal"
      @remove="removeCollection"
      @move="moveCollection"
    />
  </div>

  <div v-if="isCollectionModalOpen && activeCollection" class="modal-overlay collection-modal-overlay" @click.self="closeCollectionModal">
    <div class="collection-modal">
      <div class="collection-modal__header">
        <h3>{{ activeCollection.name || t('settings.collection') }}</h3>
        <button type="button" class="close-btn" @click="closeCollectionModal">
          <span class="icon-svg" v-html="Icons.close"></span>
        </button>
      </div>

      <div class="collection-modal__body">
        <div class="collection-modal__fields">
          <div class="collection-modal__fields-layout">
            <div class="collection-modal__preview">
              <div v-if="activeCollection.cover" class="cover-preview">
                <img :src="resolveUrl(activeCollection.cover)" alt="cover" />
              </div>
              <div v-else class="cover-placeholder">
                <span class="icon-svg" v-html="Icons.image"></span>
                <span>No Cover</span>
              </div>
            </div>
            <div class="collection-modal__inputs">
              <label class="field">
                <span>Name</span>
                <input v-model.trim="activeCollection.name" placeholder="Collection name" />
              </label>
              <label class="field">
                <span>Description</span>
                <textarea v-model.trim="activeCollection.description" rows="2" placeholder="Short description"></textarea>
              </label>
              <label class="field">
                <span>Cover</span>
                <div style="display:flex;gap:.5rem;align-items:center;">
                  <input v-model.trim="activeCollection.cover" placeholder="Cover URL" style="flex:1" />
                  <button type="button" class="primary" @click="openFilePicker()">Pick</button>
                  <button type="button" class="secondary" @click="activeCollection.cover = ''">Clear</button>
                </div>
              </label>
              <div class="collection-flags">
                <label class="flag">
                  <input type="checkbox" v-model="activeCollection.primary" @change="onPrimaryChange" />
                  <span>Primary collection</span>
                </label>
                <label class="flag">
                  <input type="checkbox" v-model="activeCollection.completed" />
                  <span>Completed</span>
                </label>
                <label class="field append-mode">
                  <span>Append new posts</span>
                  <select v-model="activeCollection.appendMode">
                    <option value="end">To the end</option>
                    <option value="start">To the start</option>
                  </select>
                </label>
              </div>
              <div class="collection-i18n">
                <label class="field">
                  <span>中文名称</span>
                  <input v-model="activeCollection.i18n['zh-CN'].name" placeholder="Chronicle 指南" />
                </label>
                <label class="field">
                  <span>中文描述</span>
                  <input v-model="activeCollection.i18n['zh-CN'].description" placeholder="从基础到进阶…" />
                </label>
              </div>
            </div>
          </div>
        </div>
        <div class="collection-modal__toolbar">
          <button type="button" class="primary" @click="addRootNode">Add Root Node</button>
        </div>
        <CollectionNodeEditor
          v-if="Array.isArray(activeCollection.nodes)"
          :nodes="activeCollection.nodes"
          :onPostPicked="handlePostPicked"
          class="collection-modal__tree"
        />
      </div>
    </div>
  </div>

  <div v-if="isFilePickerOpen" class="file-picker-overlay" @click.self="handleFilePickerCancel">
    <div class="file-picker-modal">
      <div class="file-picker-modal__header">
        <h3>Choose Image</h3>
        <button type="button" class="close-btn" @click="handleFilePickerCancel">
          <span class="icon-svg" v-html="Icons.close"></span>
        </button>
      </div>
      <FilePicker selectionMode="single" :restrictedTypes="['image']" :allowUpload="true"
        @select="handleFilePickerSelect" @cancel="handleFilePickerCancel" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icons } from '../../../utils/icons'
import CardListEditor from '../../ui/CardListEditor.vue'
import CollectionNodeEditor from '../../CollectionNodeEditor.vue'
import FilePicker from '../../FilePicker.vue'

const props = defineProps<{
  modelValue: any[]
  schema: Record<string, any>
  cardListTitle?: string
  cardListHint?: string
  cardAddLabel?: string
  cardEmptyText?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: any[]]
}>()

const { t } = useI18n()

const nodes = ref<any[]>([])
const isCollectionModalOpen = ref(false)
const isFilePickerOpen = ref(false)
const activeCollectionIndex = ref<number | null>(null)
const activeCollection = ref<any>(null)

const collectionCards = computed(() => nodes.value.map((col: any) => ({
  ...col,
  intro: String(col?.description || '').trim() || t('settings.collectionNoDescription'),
  avatar: String(col?.cover || col?.avatar || ''),
  link: String(col?.link || ''),
  storyPostId: String(col?.storyPostId || ''),
})))

function makeId() { return 'n_' + Math.random().toString(36).slice(2, 9) }

function ensureLocalIds(cols: any[]) {
  if (!Array.isArray(cols)) return cols
  for (const c of cols) {
    if (!c) continue
    if (!c._localId) c._localId = makeId()
    if (Array.isArray(c.nodes)) {
      function walk(list: any[]) {
        if (!Array.isArray(list)) return
        for (const n of list) {
          if (!n) continue
          if (!n._localId) n._localId = makeId()
          if (n.type === 'group' && Array.isArray(n.children)) walk(n.children)
        }
      }
      walk(c.nodes)
    }
  }
  return cols
}

watch(() => props.modelValue, (v) => {
  nodes.value = ensureLocalIds(JSON.parse(JSON.stringify(Array.isArray(v) ? v : [])))
}, { immediate: true })

function emitUpdate() {
  // Keep _localId — it flows to the server and back, giving the watch a stable key
  emit('update:modelValue', JSON.parse(JSON.stringify(nodes.value)))
}

function addCollection() { nodes.value.push({ _localId: makeId(), name: 'New Collection', description: '', nodes: [] }); emitUpdate() }

function removeCollection(idx: number) { nodes.value.splice(idx, 1); emitUpdate() }

function moveCollection(from: number, to: number) {
  if (from === to) return
  const next = nodes.value.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  nodes.value = next
  emitUpdate()
}

function openCollectionModal(index: number) {
  activeCollectionIndex.value = index
  // Deep-clone to avoid mutating nodes.value directly via v-model
  activeCollection.value = JSON.parse(JSON.stringify(nodes.value[index]))
  // Localized display fields (collections.yml `i18n`). Canonical `name` stays
  // the identity used by memberships and slugs.
  if (!activeCollection.value.i18n || typeof activeCollection.value.i18n !== 'object') {
    activeCollection.value.i18n = {}
  }
  if (!activeCollection.value.i18n['zh-CN']) {
    activeCollection.value.i18n['zh-CN'] = { name: '', description: '' }
  }
  isCollectionModalOpen.value = true
}

function closeCollectionModal() {
  // Write edited data back to nodes array
  const idx = activeCollectionIndex.value
  if (idx !== null && activeCollection.value) {
    nodes.value[idx] = activeCollection.value
  }
  isCollectionModalOpen.value = false
  activeCollectionIndex.value = null
  emitUpdate()
}

function addRootNode() {
  if (!activeCollection.value) return
  activeCollection.value.nodes = activeCollection.value.nodes || []
  activeCollection.value.nodes.push({ _localId: makeId(), id: '', type: 'post' })
}

function openFilePicker() { isFilePickerOpen.value = true }

/** Only one collection can be primary: checking one clears the others. */
function onPrimaryChange() {
  if (!activeCollection.value?.primary) return
  for (const collection of nodes.value) {
    if (collection !== activeCollection.value) collection.primary = false
  }
}

function resolveUrl(url: string): string {
  if (!url) return ''
  if (url.startsWith('asset://')) return '/data/assets/' + url.slice(8)
  return url
}

function handleFilePickerSelect(entry: any) {
  if (!entry || !activeCollection.value) return
  const picked = Array.isArray(entry) ? entry[0] : entry
  const url = picked.uploadedUrl || picked.url
  if (url) activeCollection.value.cover = url
  isFilePickerOpen.value = false
}

function handleFilePickerCancel() { isFilePickerOpen.value = false }

function handlePostPicked(targetNode: any, pickedId: string) {
  if (!pickedId || !activeCollection.value) return
  const id = String(pickedId)
  function walk(list: any[], target: any) {
    if (!Array.isArray(list)) return
    for (const n of list) {
      if (!n || n === target) continue
      if (n.type === 'post' && String(n.id || '') === id) n.id = ''
      else if (n.type === 'group') walk(n.children || [], target)
    }
  }
  walk(activeCollection.value.nodes || [], targetNode)
  targetNode.id = id
}
</script>

<style scoped>
.collection-modal-overlay { inset: 0; z-index: 10040; display: grid; place-items: center; position: fixed; background: rgba(0,0,0,.45); padding: 1rem; }
.collection-modal { width: min(980px, 100%); max-height: min(88vh, 900px); display: grid; grid-template-rows: auto 1fr; gap: 1rem; padding: 1rem; border-radius: 18px; background: var(--comp-bg); border: 1px solid var(--border-color); box-shadow: var(--shadow-elev-2); overflow: hidden; }
.collection-modal__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.collection-modal__header h3 { margin: 0; font-size: 1.25rem; }
.collection-modal__body { min-height: 0; overflow: auto; padding-right: .25rem; }
.collection-modal__fields { display: grid; gap: .9rem; margin-bottom: 1rem; }
.collection-modal__fields-layout { display: grid; grid-template-columns: 200px 1fr; gap: 1.5rem; align-items: start; }
.collection-modal__preview { display: flex; flex-direction: column; gap: .5rem; min-width: 200px; }
.cover-preview { width: 200px; height: 200px; border-radius: 12px; overflow: hidden; border: 1px solid var(--border-color); background: var(--comp-bg); }
.cover-preview img { width: 100%; height: 100%; object-fit: cover; }
.cover-placeholder { width: 200px; height: 200px; border-radius: 12px; border: 1px dashed var(--border-color); background: var(--comp-bg); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; color: var(--comp-text-sec); }
.cover-placeholder .icon-svg { width: 48px; height: 48px; opacity: 0.5; }
.collection-modal__inputs { display: grid; gap: .9rem; min-width: 0; }
.collection-modal__toolbar { display: flex; justify-content: flex-end; margin-bottom: .75rem; }
.field { display: grid; gap: .45rem; }
.field input, .field textarea { font-size: .9rem; width: 100%; border: 1px solid var(--border-color); border-radius: 12px; background: var(--app-bg-pri); color: var(--comp-text-pri); padding: .4rem .6rem; box-sizing: border-box; }
.field select { width: 100%; border: 1px solid var(--border-color); border-radius: 12px; background: var(--comp-bg); color: var(--comp-text-pri); padding: .4rem .8rem; box-sizing: border-box; }
.collection-flags { display: flex; flex-wrap: wrap; gap: .75rem 1.25rem; align-items: end; }
.collection-i18n { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: .75rem; padding-top: .25rem; border-top: 1px dashed var(--border-color); }
.collection-flags .flag { display: inline-flex; gap: .45rem; align-items: center; color: var(--comp-text-pri); }
.collection-flags .flag input { width: auto; }
.collection-flags .append-mode { min-width: 190px; }
.close-btn { background: none; border: none; color: var(--comp-text-sec); cursor: pointer; padding: 4px; display: flex; align-items: center; justify-content: center; border-radius: 4px; }
.close-btn :deep(svg) { width: 24px; height: 24px; }
.file-picker-overlay { position: fixed; inset: 0; z-index: 10050; display: grid; place-items: center; background: rgba(0,0,0,.45); padding: 1rem; }
.file-picker-modal { width: min(800px, 90vw); display: grid; grid-template-rows: auto 1fr; gap: 1rem; padding-top: 1rem; border-radius: 18px; background: var(--comp-bg); border: 1px solid var(--border-color); box-shadow: var(--shadow-elev-2); overflow: hidden; }
.file-picker-modal__header { padding: 0 1rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.file-picker-modal__header h3 { margin: 0; font-size: 1.25rem; }
</style>
