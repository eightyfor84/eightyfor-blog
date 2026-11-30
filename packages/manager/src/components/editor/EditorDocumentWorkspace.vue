<template>
  <EditorWorkspace
    ref="workspaceRef"
    :panes="panes"
    :active-id="activeId"
    :drop-side="dropSide"
    @activate="activatePane"
    @close="closePane"
    @dragstart="dragStart"
    @dragend="endDrag"
    @dragover="dragOver"
    @drop="dropPane"
    @resize-start="startResize"
    @save-pane="savePane"
    @revert-pane="revertPane"
    @layout-change="$emit('layout-change', $event)"
  />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, markRaw, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import EditorWorkspace, { type WorkspacePane } from './EditorWorkspace.vue'
import EditorTextContent from './EditorTextContent.vue'
import ViewPickerContent, { type ViewPickerOption } from './ViewPickerContent.vue'
// Preview and slides panes carry MarkdownIt/Marp/KaTeX. Load them only when
// that pane type is actually opened, keeping the editor shell small.
const EditorPreviewContent = defineAsyncComponent(() => import('./EditorPreviewContent.vue'))
const EditorSlidesContent = defineAsyncComponent(() => import('./EditorSlidesContent.vue'))
import { LANGUAGE_CATALOG, normalizeLanguageCode, type LanguageOption } from '../../data/languages'
import { getSourceToolbarConfig } from './sourceToolbar'
import { applyScrollRatio, scrollRatio } from '../../composables/editor/core/paneScrollSync'
import { useTranslationDocuments } from '../../composables/editor/core/useTranslationDocuments'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  postId: string
  format?: 'article' | 'slides'
  shape?: 'folder' | 'flat'
  modelValue: string
  layout?: 'split' | 'edit' | 'preview' | 'slideshow'
  fontClass?: string
  placeholder?: string
  disabled?: boolean
  sourceLocale?: string
  sourceDirty?: boolean
  translationsEnabled?: boolean
  contentKind?: 'post' | 'page'
}>(), {
  shape: 'folder',
  layout: 'split',
  fontClass: 'font-sans',
  placeholder: '',
  disabled: false,
  sourceLocale: 'zh-CN',
  sourceDirty: false,
  translationsEnabled: true,
  format: 'article',
  contentKind: 'post',
})

const showTranslationTitle = props.contentKind !== 'page'

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'save-source': []
  'revert-source': []
  'dirty-change': [dirty: boolean]
  'layout-change': [mode: 'split' | 'edit' | 'preview']
}>()

interface PaneState extends WorkspacePane {
  docId: string
  mode: 'edit' | 'preview'
  kind: 'source' | 'translation' | 'picker'
  locale?: string
  stale?: boolean
}

const workspaceRef = ref<any>(null)
const panes = ref<PaneState[]>([])
const activeId = ref('source-edit')
const focusedDocId = ref<string | null>(null)
const cursorLines = reactive<Record<string, number>>({ source: 1 })
const dropSide = ref<{ index: number; side: 'left' | 'right' } | null>(null)
const draggingId = ref<string | null>(null)
const pickerSeq = ref(0)
const translationLocales = ref<string[]>([])
const { docs, ensure, refreshStale, save, discover, revert, remove } = useTranslationDocuments(
  () => props.postId,
  () => props.shape,
  () => props.contentKind || 'post',
)

const LANGUAGES: LanguageOption[] = LANGUAGE_CATALOG

function widthStorageKey() {
  // A brand-new document has no stable id yet. Do not restore or persist
  // widths under the empty key: that would leak a previous split layout into
  // every new editor session.
  if (!props.postId) return ''
  return `chronicle:editor:pane-widths:${props.postId}`
}
function readStoredWidths(): Record<string, number> {
  const key = widthStorageKey()
  if (!key) return {}
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : {}
  } catch { return {} }
}
function persistWidths() {
  const key = widthStorageKey()
  if (!key) return
  try {
    const total = panes.value.reduce((sum, pane) => sum + pane.width, 0)
    if (total <= 0) return
    const widths = Object.fromEntries(panes.value.map(pane => [pane.id, (pane.width / total) * 100]))
    localStorage.setItem(key, JSON.stringify(widths))
  } catch { /* storage unavailable */ }
}
function applyStoredWidths(items: PaneState[]) {
  const stored = readStoredWidths()
  const values = items.map(pane => stored[pane.id])
  if (values.some(value => typeof value !== 'number' || !Number.isFinite(value) || value <= 0)) return false
  const total = values.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return false
  // Stored widths can be stale (e.g. a translation pane was removed, leaving
  // 33 + 33 = 66%). Normalize over the panes that actually exist so the split
  // always fills the workspace.
  for (let i = 0; i < items.length; i++) {
    items[i].width = (values[i] / total) * 100
  }
  return true
}

function setCursor(docId: string, line: number) {
  cursorLines[docId] = line
  if (focusedDocId.value === docId) updatePreviewCursor(docId)
}
function focusDoc(docId: string) {
  focusedDocId.value = docId
  updatePreviewCursor(docId)
}
function blurDoc(docId: string) {
  if (focusedDocId.value !== docId) return
  focusedDocId.value = null
  updatePreviewCursor(docId)
}
function updatePreviewCursor(docId: string) {
  const line = focusedDocId.value === docId ? (cursorLines[docId] || 1) : 0
  for (const pane of panes.value) {
    if (pane.kind !== 'picker' && pane.docId === docId && pane.mode === 'preview') {
      pane.props.cursorLine = line
    }
  }
}
function clearCursorHighlight() {
  focusedDocId.value = null
  for (const pane of panes.value) {
    if (pane.kind !== 'picker' && pane.mode === 'preview') pane.props.cursorLine = 0
  }
}
function activatePane(id: string) {
  activeId.value = id
  const pane = panes.value.find(item => item.id === id)
  if (pane && pane.kind !== 'picker' && pane.mode === 'edit' && pane.docId) focusDoc(pane.docId)
  else clearCursorHighlight()
}
watch(activeId, (id) => {
  const pane = panes.value.find(item => item.id === id)
  if (pane && pane.kind !== 'picker' && pane.mode === 'edit' && pane.docId) {
    focusDoc(pane.docId)
  } else {
    clearCursorHighlight()
  }
})
function onWindowFocusIn(event: FocusEvent) {
  const target = event.target as HTMLElement | null
  const paneEl = target?.closest('.editor-pane-shell') as HTMLElement | null
  if (!paneEl) { clearCursorHighlight(); return }
  const shells = [...document.querySelectorAll('.editor-workspace-shell .editor-pane-shell')]
  const pane = panes.value[shells.indexOf(paneEl)]
  if (pane && pane.kind !== 'picker' && pane.mode === 'edit' && pane.docId) focusDoc(pane.docId)
  else clearCursorHighlight()
}
onMounted(() => window.addEventListener('focusin', onWindowFocusIn, true))
onBeforeUnmount(() => window.removeEventListener('focusin', onWindowFocusIn, true))

function sourcePane(mode: 'edit' | 'preview', width = 50): PaneState {
  const id = `source-${mode}`
  return {
    id,
    title: `${t('editor.pane.source')} · ${mode === 'edit' ? t('editor.pane.edit') : t('editor.pane.preview')}`,
    width,
    docId: 'source',
    mode,
    kind: 'source',
    component: markRaw(props.format === 'slides' ? EditorSlidesContent : (mode === 'edit' ? EditorTextContent : EditorPreviewContent)),
    props: props.format === 'slides'
      ? {
          modelValue: props.modelValue,
          'onUpdate:modelValue': (value: string) => emit('update:modelValue', value),
          view: mode,
          disabled: props.disabled,
          fontClass: props.fontClass,
          placeholder: props.placeholder,
        }
      : mode === 'edit'
      ? {
          modelValue: props.modelValue,
          'onUpdate:modelValue': (value: string) => emit('update:modelValue', value),
          fontClass: props.fontClass,
          placeholder: props.placeholder,
          disabled: props.disabled,
          onScroll: () => syncFrom(id),
          onCursorChange: (line: number) => setCursor('source', line),
          onFocus: () => focusDoc('source'),
          onBlur: () => blurDoc('source'),
        }
      : {
          markdown: props.modelValue,
          cursorLine: focusedDocId.value === 'source' ? (cursorLines.source || 1) : 0,
          fontClass: props.fontClass,
          onScroll: () => syncFrom(id),
        },
  }
}

function translationPane(locale: string, mode: 'edit' | 'preview'): PaneState {
  const doc = ensure(locale)
  const id = `translation-${locale}-${mode}-${Date.now().toString(36)}`
  return {
    id,
    title: `${locale} · ${mode === 'edit' ? t('editor.pane.edit') : t('editor.pane.preview')}`,
    width: 50,
    docId: locale,
    mode,
    kind: 'translation',
    locale,
    component: markRaw(props.format === 'slides' ? EditorSlidesContent : (mode === 'edit' ? EditorTextContent : EditorPreviewContent)),
    props: props.format === 'slides'
      ? {
          modelValue: doc.body,
          'onUpdate:modelValue': (value: string) => { doc.body = value; refreshStale(props.modelValue) },
          view: mode,
          ...(showTranslationTitle ? {
            title: doc.title,
            titlePlaceholder: t('editor.postTitle'),
            'onUpdate:title': (value: string) => { doc.title = value; refreshStale(props.modelValue) },
          } : {}),
          fontClass: props.fontClass,
          placeholder: t('editor.pane.write', { locale }),
        }
      : mode === 'edit'
      ? {
          modelValue: doc.body,
          'onUpdate:modelValue': (value: string) => { doc.body = value; refreshStale(props.modelValue) },
          ...(showTranslationTitle ? {
            title: doc.title,
            titlePlaceholder: t('editor.postTitle'),
            'onUpdate:title': (value: string) => { doc.title = value; refreshStale(props.modelValue) },
          } : {}),
          fontClass: props.fontClass,
          placeholder: `Write ${locale}…`,
          onScroll: () => syncFrom(id),
          onCursorChange: (line: number) => setCursor(locale, line),
          onFocus: () => focusDoc(locale),
          onBlur: () => blurDoc(locale),
        }
      : {
          markdown: doc.body,
          cursorLine: focusedDocId.value === locale ? (cursorLines[locale] || 1) : 0,
          fontClass: props.fontClass,
          onScroll: () => syncFrom(id),
        },
  }
}

function pickerPane(): PaneState {
  const id = `picker-${Date.now().toString(36)}-${pickerSeq.value++}`
  return {
    id,
    title: t('editor.pane.selectView'),
    width: 50,
    docId: 'picker',
    mode: 'edit',
    kind: 'picker',
    component: markRaw(ViewPickerContent),
    props: {
      options: pickerOptions(id),
      languages: LANGUAGES,
      disabled: !props.translationsEnabled,
      onSelect: (option: ViewPickerOption) => chooseView(id, option),
      onCreate: (locale: string) => createTranslationView(id, locale),
    },
  }
}

function pickerOptions(pickerId: string): ViewPickerOption[] {
  const options: ViewPickerOption[] = [
    {
      id: 'source', label: 'Source', docId: 'source', locale: props.sourceLocale,
      editDisabled: panes.value.some(p => p.id === 'source-edit'),
      previewDisabled: panes.value.some(p => p.id === 'source-preview'),
    },
  ]
  for (const code of translationLocales.value) {
    options.push({
      id: code,
      label: code,
      docId: code,
      locale: code,
      editDisabled: panes.value.some(p => p.docId === code && p.mode === 'edit'),
      previewDisabled: panes.value.some(p => p.docId === code && p.mode === 'preview'),
    })
  }
  void pickerId
  return options
}

function createTranslationView(pickerId: string, locale: string) {
  locale = normalizeLanguageCode(locale)
  if (!locale) return
  const existingEdit = panes.value.find(pane => pane.docId === locale && pane.mode === 'edit')
  if (existingEdit) {
    panes.value = panes.value.filter(p => p.id !== pickerId)
    activeId.value = existingEdit.id
    syncPaneState()
    return
  }
  ensure(locale)
  if (!translationLocales.value.includes(locale)) translationLocales.value = [...translationLocales.value, locale].sort()
  const next = panes.value.filter(p => p.id !== pickerId)
  next.push(translationPane(locale, 'edit'))
  panes.value = next
  activeId.value = panes.value[panes.value.length - 1]?.id || ''
  rebalance()
  syncPaneState()
}

function rebalance() {
  const width = panes.value.length ? 100 / panes.value.length : 100
  for (const pane of panes.value) pane.width = width
}

function chooseView(pickerId: string, option: ViewPickerOption) {
  const disabled = option.view === 'preview' ? option.previewDisabled : option.editDisabled
  if (disabled) return
  const next = panes.value.filter(p => p.id !== pickerId)
  if (option.docId === 'source') {
    const exists = next.some(p => p.id === (option.view === 'preview' ? 'source-preview' : 'source-edit'))
    if (!exists) next.push(sourcePane(option.view === 'preview' ? 'preview' : 'edit'))
  } else if (option.locale) {
    next.push(translationPane(option.locale, option.view === 'preview' ? 'preview' : 'edit'))
  }
  panes.value = next
  activeId.value = panes.value[panes.value.length - 1]?.id || ''
  rebalance()
  syncPaneState()
}

function closePane(id: string) {
  const pane = panes.value.find(item => item.id === id)
  if (pane?.dirty && !window.confirm(t('editor.pane.closeDirty'))) return
  panes.value = panes.value.filter(p => p.id !== id)
  if (activeId.value === id) activeId.value = panes.value[0]?.id || ''
  if (!panes.value.length) addViewPicker()
  else rebalance()
  syncPaneState()
}

function addViewPicker() {
  const picker = pickerPane()
  panes.value.push(picker)
  activeId.value = picker.id
  rebalance()
  syncPaneState()
}

function closeAll() {
  if (panes.value.some(pane => pane.dirty) && !window.confirm(t('editor.pane.closeDirty'))) return
  panes.value = []
  addViewPicker()
}

function applyLayout(mode: 'split' | 'edit' | 'preview' | 'slideshow') {
  if (mode === 'slideshow') {
    panes.value = [sourcePane('preview', 100)]
    activeId.value = 'source-preview'
    rebalance()
    syncPaneState()
    return
  }
  const next: PaneState[] = []
  if (mode !== 'preview') next.push(sourcePane('edit', mode === 'split' ? 50 : 100))
  if (mode !== 'edit') next.push(sourcePane('preview', mode === 'split' ? 50 : 100))
  panes.value = next
  activeId.value = next[0]?.id || ''
  if (!next.length) addViewPicker()
  else rebalance()
  syncPaneState()
}

function isCanonicalLayout(mode: string) {
  const ids = panes.value.map(p => p.id).sort().join(',')
  if (mode === 'split') return ids === 'source-edit,source-preview'
  if (mode === 'edit') return ids === 'source-edit'
  if (mode === 'preview' || mode === 'slideshow') return ids === 'source-preview'
  return false
}

/** Active-state probe: based on the panes actually present, not exact ids. */
function isLayoutMode(mode: string) {
  const editable = panes.value.some(p => p.kind !== 'picker' && p.mode === 'edit')
  const preview = panes.value.some(p => p.kind !== 'picker' && p.mode === 'preview')
  if (mode === 'split') return editable && preview
  if (mode === 'edit') return editable
  if (mode === 'preview') return preview
  return false
}

/**
 * Keep the parent's layout preset in sync with manual pane changes:
 * closing one half of a split should activate Edit/Preview, and creating a
 * view from the picker should activate its mode. Picker-only states are left
 * alone so closing all views clears every preset.
 */
const sourceLayoutMode = computed<'split' | 'edit' | 'preview' | null>(() => {
  const edit = panes.value.some(p => p.kind === 'source' && p.mode === 'edit')
  const preview = panes.value.some(p => p.kind === 'source' && p.mode === 'preview')
  if (edit && preview) return 'split'
  if (edit) return 'edit'
  if (preview) return 'preview'
  return null
})
watch(sourceLayoutMode, (mode) => {
  if (mode) emit('layout-change', mode)
})

function isDocDirty(doc: { title: string; body: string; originalTitle: string; originalBody: string } | undefined) {
  return !!doc && (doc.title !== doc.originalTitle || doc.body !== doc.originalBody)
}
function syncPaneState() {
  for (const pane of panes.value) {
    if (pane.kind === 'source') {
      pane.dirty = props.sourceDirty
      pane.saving = false
      pane.error = ''
      pane.stale = false
    } else if (pane.kind === 'translation' && pane.locale) {
      pane.dirty = isDocDirty(docs[pane.locale])
      pane.saving = !!docs[pane.locale]?.saving
      pane.error = docs[pane.locale]?.error || ''
      pane.stale = !!docs[pane.locale]?.stale
    } else {
      pane.dirty = false
      pane.saving = false
      pane.error = ''
      pane.stale = false
    }
  }
  emit('dirty-change', props.sourceDirty || Object.values(docs).some(isDocDirty))
}
watch(() => props.sourceDirty, syncPaneState)
watch(docs, syncPaneState, { deep: true })

function savePane(id: string) {
  const pane = panes.value.find(item => item.id === id)
  if (!pane) return
  if (pane.kind === 'source') { emit('save-source'); return }
  if (pane.kind === 'translation' && pane.locale) void save(pane.locale, props.modelValue)
}
function revertPane(id: string) {
  const pane = panes.value.find(item => item.id === id)
  if (!pane) return
  if (pane.kind === 'source') { emit('revert-source'); return }
  if (pane.kind === 'translation' && pane.locale) void revert(pane.locale)
}

function buildInitial() {
  const next = [sourcePane('edit', 50)]
  if (props.layout !== 'edit') next.push(sourcePane('preview', 50))
  panes.value = next
  activeId.value = next[0]?.id || ''
  if (!applyStoredWidths(next)) rebalance()
  syncPaneState()
}
watch(() => props.layout, (mode) => {
  // A layout-change emitted from manual pane edits (close one half, create a
  // view from the picker) only needs to update the parent's active button.
  // The workspace is already in that layout; reapplying would destroy other
  // panes, such as translations.
  if (isCanonicalLayout(mode)) return
  if (!panes.value.length && mode === 'split') {
    buildInitial()
    return
  }
  applyLayout(mode as 'split' | 'edit' | 'preview' | 'slideshow')
}, { immediate: true })
onMounted(async () => {
  translationLocales.value = await discover()
  refreshStale(props.modelValue)
})
watch(() => props.modelValue, (value) => {
  for (const pane of panes.value) {
    if (pane.kind === 'source' && pane.mode === 'edit') pane.props.modelValue = value
    if (pane.kind === 'source' && pane.mode === 'preview') {
      pane.props.markdown = value
      pane.props.cursorLine = focusedDocId.value === 'source' ? (cursorLines.source || 1) : 0
    }
  }
  refreshStale(value)
})
watch(() => props.fontClass, (fontClass) => {
  for (const pane of panes.value) {
    if (pane.kind === 'source' || pane.kind === 'translation') {
      pane.props.fontClass = fontClass
    }
  }
})

watch(() => props.disabled, (disabled) => {
  for (const pane of panes.value) {
    if (pane.kind === 'source' || pane.kind === 'translation') {
      pane.props.disabled = disabled
    }
  }
})
watch(docs, () => {
  for (const pane of panes.value) {
    if (pane.kind === 'translation' && pane.locale) {
      if (pane.mode === 'edit') {
        pane.props.modelValue = docs[pane.locale]?.body || ''
        pane.props.title = docs[pane.locale]?.title || ''
      }
      else {
        pane.props.markdown = docs[pane.locale]?.body || ''
        pane.props.cursorLine = focusedDocId.value === pane.locale ? (cursorLines[pane.locale] || 1) : 0
      }
    }
  }
}, { deep: true })

function paneScroll(id: string): HTMLElement | null {
  const api = workspaceRef.value?.getPaneApi(id)
  if (!api) return null
  if (api.getScrollDom) return api.getScrollDom()
  return api.previewRef || null
}
const programmaticScroll = new WeakMap<HTMLElement, number>()

function syncFrom(id: string) {
  const pane = panes.value.find(p => p.id === id)
  if (!pane) return
  const target = panes.value.find(p => p.docId === pane.docId && p.mode !== pane.mode)
  if (!target) return
  const sourceEl = paneScroll(id)
  const targetEl = paneScroll(target.id)
  if (!sourceEl || !targetEl) return

  // Ignore the scroll event produced by our own programmatic write. Without
  // this, edit and preview chase each other, which becomes very visible near
  // the end of the document where the ratios clamp.
  const expected = programmaticScroll.get(sourceEl)
  if (expected !== undefined && Math.abs(sourceEl.scrollTop - expected) < 2) {
    programmaticScroll.delete(sourceEl)
    return
  }

  const ratio = scrollRatio(sourceEl)
  const max = targetEl.scrollHeight - targetEl.clientHeight
  if (max > 0) programmaticScroll.set(targetEl, ratio * max)
  applyScrollRatio(targetEl, ratio)
}

function dragStart(id: string) { draggingId.value = id }
function endDrag() { draggingId.value = null; dropSide.value = null }
function dragOver(id: string, index: number, event: DragEvent) {
  if (!draggingId.value || draggingId.value === id) return
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const ratio = (event.clientX - rect.left) / rect.width
  dropSide.value = ratio < 1 / 3 ? { index, side: 'left' } : ratio > 2 / 3 ? { index, side: 'right' } : null
}
function dropPane(id: string, index: number) {
  const fromId = draggingId.value
  const side = dropSide.value?.side
  if (!fromId || fromId === id || !side) { endDrag(); return }
  const fromIndex = panes.value.findIndex(p => p.id === fromId)
  if (fromIndex < 0) { endDrag(); return }
  const next = panes.value.slice()
  const [moved] = next.splice(fromIndex, 1)
  let target = index
  if (fromIndex < index) target -= 1
  if (side === 'right') target += 1
  next.splice(target, 0, moved)
  panes.value = next
  endDrag()
}
function startResize(index: number, event: PointerEvent) {
  if (index <= 0) return
  const left = panes.value[index - 1]
  const right = panes.value[index]
  if (!left || !right) return
  const startX = event.clientX
  const startLeft = left.width
  const startRight = right.width
  const width = (event.currentTarget as HTMLElement).closest('.editor-workspace-shell')?.clientWidth || window.innerWidth
  const move = (e: PointerEvent) => {
    const delta = (e.clientX - startX) / width * 100
    const total = startLeft + startRight
    const next = Math.min(Math.max(startLeft + delta, 20), total - 20)
    left.width = next
    right.width = total - next
  }
  const onUp = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', onUp)
    persistWidths()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', onUp)
}

const activeApi = computed(() => {
  void panes.value
  return workspaceRef.value?.getPaneApi(activeId.value) || null
})
const activeEditorRef = computed(() => activeApi.value?.editorRef || null)
function insertAtCursor(...args: any[]) { activeEditorRef.value?.insertAtCursor?.(...args) }
function getSelection() { return activeEditorRef.value?.getSelection?.() || '' }
function undo() { activeEditorRef.value?.undo?.() }
function redo() { activeEditorRef.value?.redo?.() }
function clearHistory() { activeEditorRef.value?.clearHistory?.() }
function scrollToCursor() { activeEditorRef.value?.scrollToCursor?.() }
const canUndo = computed(() => !!activeEditorRef.value?.canUndo)
const canRedo = computed(() => !!activeEditorRef.value?.canRedo)

async function saveActive(sourceBody: string): Promise<boolean> {
  const pane = panes.value.find(p => p.id === activeId.value)
  if (!pane || pane.kind !== 'translation') return false
  return save(pane.locale!, sourceBody)
}

async function saveAllTranslations(sourceBody: string) {
  for (const doc of Object.values(docs)) {
    if (isDocDirty(doc)) await save(doc.locale, sourceBody)
  }
}

function getDocuments() {
  return Object.values(docs)
    .filter(doc => doc.exists || isDocDirty(doc))
    .map(doc => ({ locale: doc.locale, title: doc.title || doc.locale, dirty: isDocDirty(doc), stale: doc.stale, exists: doc.exists }))
}

async function deleteTranslation(locale: string) {
  const ok = await remove(locale)
  if (!ok) return false
  translationLocales.value = translationLocales.value.filter(item => item !== locale)
  panes.value = panes.value.filter(pane => pane.docId !== locale)
  activeId.value = panes.value[0]?.id || ''
  if (!panes.value.length) addViewPicker()
  else { rebalance(); syncPaneState() }
  return true
}

function getToolbarConfig() {
  return activeApi.value?.getToolbarConfig?.() || getSourceToolbarConfig()
}
function handleActiveToolAction(action: string) {
  activeApi.value?.handleToolAction?.(action)
}

defineExpose({
  getToolbarConfig,
  handleToolAction: handleActiveToolAction,
  insertAtCursor, getSelection, undo, redo, clearHistory, scrollToCursor,
  canUndo, canRedo, editorRef: activeEditorRef,
  addViewPicker, closeAll, applyLayout, isCanonicalLayout, isLayoutMode, saveActive,
  saveAllTranslations, getDocuments, deleteTranslation,
})
</script>
