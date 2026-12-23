<template>
  <div class="language-manager" :class="{ 'is-disabled': disabled }">
    <p v-if="hint" class="language-manager__hint">{{ hint }}</p>

    <div v-if="packsLoading" class="language-manager__note">{{ t('settings.languageManager.loading') }}</div>
    <div v-else class="language-transfer">
      <section class="language-transfer__column">
        <div class="language-transfer__heading">{{ t('settings.languageManager.available') }}</div>
        <CardListEditor
          :cards="disabledCards"
          :show-image="false"
          :compact="true"
          :show-toolbar="false"
          :show-add="false"
          :editable="false"
          :removable="false"
          :sortable="false"
          :secondary-optional="false"
          drag-group="language-packs"
          list-id="available"
          :empty-text="t('settings.languageManager.noAvailable')"
          @transfer="onTransferFromAvailable"
        >
          <template #actions="{ card }">
            <button
              type="button"
              class="icon-btn"
              :disabled="disabled"
              :title="t('settings.languageManager.enable')"
              :aria-label="t('settings.languageManager.enable')"
              @click="enablePack(card.code)"
              v-html="Icons.arrowRight"
            ></button>
          </template>
        </CardListEditor>
      </section>

      <section class="language-transfer__column">
        <div class="language-transfer__heading">{{ t('settings.languageManager.enabled') }}</div>
        <CardListEditor
          :cards="enabledCards"
          :show-image="false"
          :compact="true"
          :show-toolbar="false"
          :show-add="false"
          :editable="false"
          :removable="false"
          :sortable="!disabled"
          :secondary-optional="false"
          drag-group="language-packs"
          list-id="enabled"
          :empty-text="t('settings.languageManager.noEnabled')"
          @move="moveEnabled"
          @transfer="onTransferFromEnabled"
        >
          <template #actions="{ card }">
            <button
              type="button"
              class="icon-btn"
              :disabled="disabled || enabledCodes.length === 1"
              :title="t('settings.languageManager.disable')"
              :aria-label="t('settings.languageManager.disable')"
              @click="disablePack(card.code)"
              v-html="Icons.arrowLeft"
            ></button>
          </template>
        </CardListEditor>
      </section>
    </div>

    <p class="language-manager__note">{{ t('settings.languageManager.orderHint') }}</p>

    <div class="language-manager__plugin-link">
      <RouterLink to="/settings/plugins" class="language-manager__link">
        {{ t('settings.languageManager.installLink') }} →
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listLanguagePacks, type LanguagePackInfo } from '../../../data/dataAccess'
import { Icons } from '../../../utils/icons'
import CardListEditor from '../../ui/CardListEditor.vue'

const props = withDefaults(defineProps<{
  modelValue?: { enabled?: string[] }
  schema?: Record<string, any>
  label?: string
  hint?: string
  disabled?: boolean
}>(), {
  modelValue: () => ({}),
  disabled: false,
})

const emit = defineEmits<{ 'update:modelValue': [value: Record<string, any>] }>()
const { t } = useI18n()

const packs = ref<LanguagePackInfo[]>([])
const packsLoading = ref(true)

const validCodes = computed(() => new Set(packs.value.map((pack) => pack.code)))

const enabledCodes = computed(() => {
  const raw = Array.isArray(props.modelValue?.enabled) ? props.modelValue.enabled : []
  const unique = [...new Set(raw.map((code) => String(code)).filter((code) => validCodes.value.has(code)))]
  return unique.length ? unique : (packs.value[0] ? [packs.value[0].code] : [])
})

function packCard(pack: LanguagePackInfo) {
  return { _localId: pack.code, code: pack.code, name: `${pack.label} (${pack.code})` }
}

const enabledCards = computed(() =>
  enabledCodes.value
    .map((code) => packs.value.find((pack) => pack.code === code))
    .filter((pack): pack is LanguagePackInfo => !!pack)
    .map(packCard),
)

const disabledCards = computed(() =>
  packs.value
    .filter((pack) => !enabledCodes.value.includes(pack.code))
    .map(packCard),
)

async function loadPacks() {
  try {
    const rows = await listLanguagePacks()
    if (rows.length) packs.value = rows
  } finally {
    packsLoading.value = false
  }
}

onMounted(loadPacks)

function update(patch: Record<string, any>) {
  if (props.disabled) return
  const next = { ...(props.modelValue || {}), ...patch }
  // Single-language mode is derived from the enabled list now. Drop the legacy
  // toggle as soon as the manager edits the list.
  delete next.singleLang
  emit('update:modelValue', next)
}

function enablePack(code: string) {
  const current = enabledCodes.value
  if (current.includes(code)) return
  update({ enabled: [...current, code] })
}

function disablePack(code: string) {
  const current = enabledCodes.value
  if (current.length <= 1) return
  update({ enabled: current.filter((item) => item !== code) })
}

function moveEnabled(from: number, to: number) {
  const current = [...enabledCodes.value]
  if (from < 0 || to < 0 || from >= current.length || to >= current.length || from === to) return
  const [moved] = current.splice(from, 1)
  current.splice(to, 0, moved)
  update({ enabled: current })
}

type TransferPayload = { fromIndex: number; toListId: string; toIndex: number }

function onTransferFromAvailable(payload: TransferPayload) {
  if (payload.toListId !== 'enabled') return
  const pack = disabledCards.value[payload.fromIndex]
  if (!pack) return
  const next = [...enabledCodes.value]
  const to = Math.max(0, Math.min(payload.toIndex, next.length))
  next.splice(to, 0, pack.code)
  update({ enabled: next })
}

function onTransferFromEnabled(payload: TransferPayload) {
  if (payload.toListId !== 'available') return
  const pack = enabledCards.value[payload.fromIndex]
  if (!pack || enabledCodes.value.length <= 1) return
  update({ enabled: enabledCodes.value.filter((item) => item !== pack.code) })
}
</script>

<style scoped>
.language-manager {
  display: grid;
  gap: 0.75rem;
}
.language-manager.is-disabled {
  opacity: 0.6;
}
.language-manager__hint,
.language-manager__note {
  margin: 0;
  color: var(--comp-text-sec);
  font-size: 0.76rem;
  line-height: 1.45;
}
.language-transfer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.75rem;
  align-items: start;
}
.language-transfer__column {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
}
.language-transfer__heading {
  font-size: 0.8rem;
  font-weight: 600;
}
.language-transfer__column :deep(.card-list-editor) {
  padding: 0.55rem;
  gap: 0.45rem;
}
.language-transfer__column :deep(.card-list) {
  gap: 0.4rem;
}
.language-transfer__column :deep(.card-list__actions) {
  flex-wrap: nowrap;
  margin-left: auto;
}
.language-manager__note {
  margin-top: 0.1rem;
}
.language-manager__plugin-link {
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-color);
}
.language-manager__link {
  color: var(--accent);
  font-size: 0.76rem;
  text-decoration: none;
}
.language-manager__link:hover {
  text-decoration: underline;
}
@media (max-width: 720px) {
  .language-transfer {
    grid-template-columns: 1fr;
  }
}
</style>
