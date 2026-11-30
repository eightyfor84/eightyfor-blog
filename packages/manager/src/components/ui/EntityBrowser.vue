<template>
  <section class="entity-browser">
    <header class="eb-heading">
      <div class="eb-title-wrap">
        <h2>{{ title }}</h2>
        <p v-if="hint">{{ hint }}</p>
      </div>
    </header>
    <div class="eb-toolbar">
      <div class="eb-toolbar-left">
        <FilterDropdown
          v-if="filters.length"
          :groups="filters"
          :model-value="filterModel"
          :label="filterLabel"
          @update:model-value="applyFilterModel"
        />
        <div v-if="sorts.length" class="chr-fb-sort-group">
          <select class="chr-fb-sort-select" :value="sortKey" @change="emit('update:sort', ($event.target as HTMLSelectElement).value)">
            <option v-for="sort in sorts" :key="sort.key" :value="sort.key">{{ sort.label }}</option>
          </select>
          <button class="chr-fb-sort-toggle" :class="sortDir" type="button" :title="sortDir === 'asc' ? 'Ascending' : 'Descending'" @click="emit('update:sortDir', sortDir === 'asc' ? 'desc' : 'asc')">
            <span class="icon-svg" v-html="sortIcon" />
          </button>
        </div>
      </div>
      <div class="eb-tools">
        <label class="chr-fb-search">
          <span class="icon-svg" v-html="searchIcon" />
          <input :value="search" type="search" :placeholder="searchPlaceholder" @input="emit('update:search', ($event.target as HTMLInputElement).value)" />
        </label>
        <slot name="actions" />
        <button ref="createButtonEl" class="chr-fb-btn primary" type="button" @click="onCreate">
          <span class="icon-svg" v-html="plusIcon" />
          <span>{{ createLabel }}</span>
        </button>
      </div>
    </div>

    <div class="eb-body" :class="{ 'eb-body--split': hasDetail, 'eb-body--no-detail': detailHidden }">
      <div class="eb-list-pane">
        <div v-if="pinned?.length" class="eb-pinned">
          <div class="eb-section-label">{{ pinnedLabel }}</div>
          <div
            v-for="item in pinned"
            :key="item.id"
            class="eb-row-wrap"
            :class="{ active: item.id === selectedId, selected: selectedSet.has(item.id), 'eb-row-wrap--multi': multiSelect }"
          >
            <label v-if="multiSelect" class="eb-check" @click.stop>
              <input type="checkbox" :checked="selectedSet.has(item.id)" @change="toggleSelect(item.id)" />
            </label>
            <button
              type="button"
              class="eb-row eb-row--pinned"
              :class="{ active: item.id === selectedId }"
              @click="emit('update:selectedId', item.id)"
            >
              <slot name="row" :item="item" :pinned="true">
                <span class="eb-row__image">
                  <img v-if="item.image" :src="item.image" alt="" />
                  <span v-else class="eb-row__initial font-bold">{{ item.title.slice(0, 1) }}</span>
                </span>
                <span class="eb-row__text">
                  <strong>{{ item.title }}</strong>
                  <small>{{ item.subtitle }}</small>
                </span>
                <span v-if="item.badge" class="eb-badge">{{ item.badge }}</span>
              </slot>
            </button>
          </div>
        </div>

          <div class="eb-section-label">
            {{ listLabel }}
            <span class="eb-count">{{ items.length }}</span>
          </div>
          <div v-if="items.length === 0" class="eb-empty">{{ emptyText }}</div>
          <div
            v-for="item in items"
            :key="item.id"
            class="eb-row-wrap"
            :class="{ active: item.id === selectedId, selected: selectedSet.has(item.id), 'eb-row-wrap--multi': multiSelect }"
          >
            <label v-if="multiSelect" class="eb-check" @click.stop>
              <input type="checkbox" :checked="selectedSet.has(item.id)" @change="toggleSelect(item.id)" />
            </label>
            <button
              type="button"
              class="eb-row"
              :class="{ active: item.id === selectedId, selected: selectedSet.has(item.id) }"
              @click="emit('update:selectedId', item.id)"
            >
            <slot name="row" :item="item" :pinned="false">
              <span class="eb-row__image">
                <img v-if="item.image" :src="item.image" alt="" />
                <span v-else class="eb-row__initial">{{ item.title.slice(0, 1) }}</span>
              </span>
              <span class="eb-row__text">
                <strong>{{ item.title }}</strong>
                <small>{{ item.subtitle }}</small>
              </span>
              <span v-if="item.badge" class="eb-badge">{{ item.badge }}</span>
            </slot>
          </button>
        </div>
      </div>

      <div v-if="hasDetail" class="eb-detail-pane">
        <slot name="detail" :item="selectedItem" />
      </div>
    </div>

    <BatchBar
      v-if="multiSelect && localSelectedIds.length"
      class="eb-selection-bar"
      :count-label="t('entityBrowser.selected', { count: localSelectedIds.length })"
      :select-all-label="t('entityBrowser.selectAll')"
      :delete-label="t('entityBrowser.deleteSelected')"
      :clear-label="t('entityBrowser.clearSelection')"
      :checked="allSelected"
      :delete-disabled="deletableSelected.length === 0"
      @select-all="toggleAll"
      @delete="emit('delete-selected', deletableSelected, localSelectedIds.length - deletableSelected.length)"
      @clear="emit('update:selectedIds', [])"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BatchBar from './BatchBar.vue'
import FilterDropdown from '../FilterDropdown.vue'

const { t } = useI18n()

export interface EntityBrowserItem {
  id: string
  title: string
  subtitle?: string
  image?: string
  badge?: string
  deletable?: boolean
  [key: string]: any
}
export interface EntityBrowserFilterOption { value: string; label: string }
export interface EntityBrowserFilterGroup {
  key: string
  label: string
  allLabel?: string
  options: EntityBrowserFilterOption[]
}
export interface EntityBrowserSort { key: string; label: string }

const props = withDefaults(defineProps<{
  title: string
  hint?: string
  items: EntityBrowserItem[]
  pinned?: EntityBrowserItem[]
  selectedId?: string
  search?: string
  searchPlaceholder?: string
  filters?: EntityBrowserFilterGroup[]
  activeFilters?: Record<string, string>
  sorts?: EntityBrowserSort[]
  sortKey?: string
  sortDir?: 'asc' | 'desc'
  createLabel?: string
  createTypes?: { value: string; label: string }[]
  pinnedLabel?: string
  listLabel?: string
  emptyText?: string
  detailHidden?: boolean
  multiSelect?: boolean
  selectedIds?: string[]
  filterLabel?: string
}>(), {
  pinned: () => [],
  filters: () => [],
  activeFilters: () => ({}),
  sorts: () => [],
  createTypes: () => [],
  detailHidden: false,
  multiSelect: false,
  selectedIds: () => [],
  filterLabel: 'Filter',
  sortDir: 'asc',
  searchPlaceholder: 'Search',
  createLabel: 'New',
  pinnedLabel: 'Pinned',
  listLabel: 'All',
  emptyText: 'No items.',
})

const emit = defineEmits<{
  'update:selectedId': [id: string]
  'update:search': [value: string]
  'update:filter': [key: string, value: string]
  'update:sort': [key: string]
  'update:sortDir': [dir: 'asc' | 'desc']
  'update:selectedIds': [ids: string[]]
  'delete-selected': [ids: string[], skipped: number]
  create: [type?: string]
}>()

const localSelectedIds = ref<string[]>([...props.selectedIds])
const selectedSet = computed(() => new Set(localSelectedIds.value))
watch(() => props.selectedIds, (ids) => {
  localSelectedIds.value = [...ids]
}, { deep: true })
const filterModel = computed<Record<string, string[]>>(() => {
  const model: Record<string, string[]> = {}
  for (const group of props.filters) {
    const value = props.activeFilters[group.key]
    model[group.key] = value ? [value] : []
  }
  return model
})
function applyFilterModel(value: Record<string, string[]>) {
  for (const group of props.filters) {
    emit('update:filter', group.key, value[group.key]?.[0] || '')
  }
}
const selectableItems = computed(() => props.items.filter(item => item.deletable !== false))
const allSelected = computed(() => selectableItems.value.length > 0 && selectableItems.value.every(item => selectedSet.value.has(item.id)))
const someSelected = computed(() => selectableItems.value.some(item => selectedSet.value.has(item.id)))
const deletableSelected = computed(() =>
  [...(props.pinned || []), ...props.items]
    .filter(item => selectedSet.value.has(item.id) && item.deletable !== false)
    .map(item => item.id),
)

function toggleSelect(id: string) {
  const next = new Set(localSelectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  localSelectedIds.value = [...next]
  emit('update:selectedIds', [...next])
}

function toggleAll() {
  const ids = selectableItems.value.map(item => item.id)
  if (allSelected.value) {
    const visible = new Set(ids)
    localSelectedIds.value = localSelectedIds.value.filter(id => !visible.has(id))
  } else {
    localSelectedIds.value = [...new Set([...localSelectedIds.value, ...ids])]
  }
  emit('update:selectedIds', [...localSelectedIds.value])
}

const slots = useSlots()
const createButtonEl = ref<HTMLElement | null>(null)
const hasDetail = computed(() => !!slots.detail)
const selectedItem = computed(() => [...(props.pinned || []), ...props.items].find((item) => item.id === props.selectedId))

const searchIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/></svg>'
const plusIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
const sortIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><line x1="6" y1="20" x2="6" y2="3"/><line x1="3" y1="6" x2="6" y2="3"/><line x1="10" y1="4" x2="18" y2="4"/><line x1="10" y1="9" x2="19" y2="9"/><line x1="10" y1="14" x2="20" y2="14"/><line x1="10" y1="19" x2="21" y2="19"/></svg>'

function onCreate() {
  if (props.createTypes.length === 0) {
    emit('create')
    return
  }
  if (props.createTypes.length === 1) {
    emit('create', props.createTypes[0].value)
    return
  }
  // Multiple creation types: a tiny inline menu keeps the layout chrome-free.
  const menu = document.createElement('div')
  menu.className = 'eb-create-menu'
  const rect = createButtonEl.value?.getBoundingClientRect()
  menu.style.left = `${Math.min(rect?.left ?? 16, window.innerWidth - 180)}px`
  menu.style.top = `${(rect?.bottom ?? 56) + 6}px`
  menu.style.minWidth = '150px'
  menu.style.display = 'grid'
  menu.style.gap = '2px'
  menu.style.padding = '4px'
  menu.style.borderRadius = '12px'
  menu.style.background = 'var(--comp-bg)'
  menu.style.border = '1px solid var(--border-color)'
  menu.style.boxShadow = 'var(--shadow-elev-2)'
  for (const type of props.createTypes) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = type.label
    button.style.border = 'none'
    button.style.background = 'transparent'
    button.style.color = 'var(--comp-text-pri)'
    button.style.padding = '.45rem .65rem'
    button.style.textAlign = 'left'
    button.style.borderRadius = '8px'
    button.style.cursor = 'pointer'
    button.addEventListener('click', () => {
      menu.remove()
      emit('create', type.value)
    })
    menu.appendChild(button)
  }
  document.body.appendChild(menu)
  const close = () => { menu.remove(); document.removeEventListener('click', close) }
  setTimeout(() => document.addEventListener('click', close), 0)
}
</script>

<style scoped>
.entity-browser {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  position: relative;
  color: var(--app-text-pri);
}
.eb-heading { padding: 1.35rem 1.5rem 0; }
.eb-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: .65rem 1.5rem .75rem;
  flex-wrap: wrap;
}
.eb-toolbar-left { display: flex; align-items: center; gap: 1.25rem; flex-wrap: wrap; }
.eb-title-wrap h2 { margin: 0; font-size: 1.35rem; font-weight: var(--fw-600); font-variation-settings: 'wght' var(--fw-600);}
.eb-title-wrap p { margin: .25rem 0 0; color: var(--comp-text-sec); font-size: .85rem; }
.eb-tools { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; margin-left: auto; }
.eb-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.eb-body--split { grid-template-columns: minmax(260px, 360px) minmax(0, 1fr); gap: 1.25rem; padding: 0 1.5rem 1.25rem; }
.eb-list-pane { min-height: 0; overflow: auto; padding: 0 .25rem .75rem 0; }
.eb-pinned { margin-bottom: .9rem; }
.eb-section-label { display: flex; align-items: center; gap: .4rem; padding: .45rem .7rem; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; color: var(--comp-text-sec); }
.eb-count { margin-left: auto; font-size: .72rem; }
.eb-row { width: 100%; display: flex; align-items: center; gap: .7rem; padding: .55rem .7rem; border: 1px solid transparent; border-radius: 11px; background: transparent; color: var(--comp-text-pri); text-align: left; cursor: pointer;  }
.eb-row-wrap { display: flex; align-items: center; gap: .25rem; position: relative; }
.eb-row-wrap .eb-row { flex: 1; min-width: 0; }
.eb-row-wrap--multi .eb-row { padding-left: 2.15rem; }
.eb-row.selected { background: color-mix(in srgb, var(--accent) 9%, transparent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
.eb-check { position: absolute; left: .55rem; top: 50%; transform: translateY(-50%); display: grid; place-items: center; width: 22px; height: 22px; z-index: 2; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .12s ease; }
.eb-row-wrap:hover .eb-check,
.eb-row-wrap.active .eb-check,
.eb-row-wrap.selected .eb-check { opacity: 1; pointer-events: auto; }
.eb-check input { width: 15px; height: 15px; accent-color: var(--accent); cursor: pointer; }
.eb-check--all { margin-left: .15rem; }
.eb-selection-bar { position: absolute; left: 1.25rem; right: auto; bottom: 1.25rem; z-index: 30; width: max-content; max-width: calc(100% - 2.5rem); }
.eb-row:hover { background: color-mix(var(--comp-bg-glass) 34%, transparent); }
.eb-row.active { background: color-mix(var(--comp-bg-glass) 58%, transparent); border-color: color-mix(var(--border-color) 75%, transparent); }
.eb-row--pinned { background: color-mix(var(--comp-bg-glass) 26%, transparent); }
.eb-row__image { width: 38px; height: 38px; flex: 0 0 38px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: color-mix(var(--comp-bg-glass) 50%, transparent); }
.eb-row--pinned .eb-row__image { border-radius: 10px; }
.eb-row__image img { width: 100%; height: 100%; object-fit: cover; }
.eb-row__initial { color: var(--comp-text-sec); }
.eb-row__text { display: grid; gap: .1rem; min-width: 0; }
.eb-row__text strong { font-size: .92rem; font-weight: var(--fw-600); font-variation-settings: 'wght' var(--fw-600);overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.eb-row__text small { font-size: .78rem; color: var(--comp-text-sec); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.eb-badge { margin-left: auto; font-size: .7rem; color: var(--comp-text-sec); border: 1px solid var(--border-color); border-radius: 999px; padding: .1rem .45rem; flex: 0 0 auto; }
.eb-detail-pane { min-height: 0; overflow: auto; padding: 0 .25rem 1rem 0; }
.eb-empty { padding: 1rem .7rem; color: var(--comp-text-sec); font-size: .88rem; }
@media (max-width: 860px) {
  .eb-body--split {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(0, 38%) minmax(0, 1fr);
    gap: .75rem;
  }
  .eb-body--split.eb-body--no-detail {
    grid-template-rows: minmax(0, 1fr);
  }
  .eb-body--no-detail .eb-detail-pane { display: none; }
  .eb-body--no-detail .eb-list-pane { max-height: none; height: 100%; }
  .eb-list-pane { max-height: 38vh; }
  .eb-detail-pane { border-top: 1px solid var(--border-color); padding-top: 1rem; }
  .eb-heading { padding: 1rem 1rem 0; }
  .eb-toolbar { padding: .5rem 1rem .5rem; }
  .eb-body--split { padding: 0 1rem 1rem; }
  .chr-fb-search input { width: 130px; }
}
@media (max-width: 560px) {
  .eb-tools { width: 100%; }
  .eb-tools .chr-fb-search { flex: 1; }
  .chr-fb-search input { width: 100%; }
  .eb-body--split { grid-template-rows: minmax(0, 32%) minmax(0, 1fr); }
  .eb-list-pane { max-height: 32vh; }
}
</style>

