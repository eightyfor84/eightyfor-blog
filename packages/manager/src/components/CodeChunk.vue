<template>
  <div ref="chunkRoot" class="code-chunk-container" :class="[selectedLanguage, { 'is-long': isLongReadonly && folded, 'is-open': isLongReadonly && !folded }]">
    <div class="code-toolbar" role="toolbar">
      <span class="language-label" :title="selectedLanguage">{{ selectedLanguage }}</span>
      <div class="toolbar">
        <!-- Mermaid group (左侧，靠近基础按钮) -->
        <template v-if="selectedLanguage === 'mermaid'">
          <button class="icon-btn" :title="t('editor.mermaidPreview')" @click="previewMermaid" :disabled="!lastRenderedSvg" style="margin-right:0.25rem;">
            <!-- zoom-in icon -->
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><line x1="16" y1="16" x2="21" y2="21"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
          </button>
          <div class="mermaid-group">
            <button class="icon-btn" :class="{active: mermaidMode === 'code'}" @click="toggleMermaidCode" :title="t('editor.mermaidCode')">
              <!-- code / diagram toggle -->
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 7 2 12 7 17"/><line x1="14" y1="5" x2="10" y2="19"/><polyline points="17 7 22 12 17 17"/></svg>
            </button>
          </div>
        </template>
        
        <button v-if="!readonly" class="icon-btn format-btn" @click="formatCode" :title="t('editor.formatCode')">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none"><path d="M4 17h12M7 13l3-3 3 3M10 10V3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="icon-btn copy-btn" @click="copyCode" :title="t('editor.copyCode')">
          <template v-if="!copySuccess">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          </template>
          <template v-else>
            <!-- check icon -->
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </template>
        </button>
        <button v-if="!readonly" class="icon-btn clear-btn" @click="clearContent" :title="t('editor.clearContent')">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none"><path d="M6 6l8 8M6 14L14 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        </button>
      </div>
    </div>
    
    <div v-if="(mermaidMode !== 'preview') || selectedLanguage !== 'mermaid'" class="editor-wrapper" :style="{ height: editorHeight }">
  <div class="editor-content" @sync-scroll="syncScroll">
        <!-- 语法高亮层 -->
        <AsyncHighlight
          :code="code"
          :language="selectedLanguage"
          :style-object="{ height: textareaHeight, padding: '0.9rem 1rem 1rem', boxSizing: 'border-box' }"
          ref="highlightLayer"
        />
        <!-- 文本输入层 -->
        <textarea
          v-model="code"
          ref="codeInput"
          class="code-textarea"
          @input="onInput"
          @keydown="onKeyDown"
          @scroll="(e) => {const t = e.target as HTMLTextAreaElement;syncScroll();const h = highlightLayer;const hType = h === null ? 'null' : (h === undefined ? 'undefined' : 'object');console.log(`[scroll] textarea: (${t?.scrollTop},${t?.scrollLeft}) | highlight: (${h ? h.scrollTop : 'undefined'},${h ? h.scrollLeft : 'undefined'}) | highlightLayer: ${hType}`);}"
          @sync-scroll="syncScroll"
          @click="updateCurrentLine"
          @keyup="updateCurrentLine"
          spellcheck="false"
          :placeholder="placeholder"
          :readonly="readonly"
          :style="{ height: textareaHeight, padding: '0.9rem 1rem 1rem', color: 'transparent', boxSizing: 'border-box' }"
        ></textarea>
      </div>
    </div>
    
    <!-- mermaid 预览区域 -->
    <div v-if="selectedLanguage === 'mermaid' && mermaidMode !== 'code'" class="mermaid-preview" ref="mermaidPreview" style="padding:0.5rem 1rem;">
      <div ref="mermaidContainer" style="align-items: center; justify-content: center; display: flex;"></div>
    </div>

    <div v-if="showFold" class="code-fold" :data-fold-mode="previewMode ? 'preview' : 'expand'">
      <button type="button" class="code-fold-btn" @click="onFoldClick"><span class="code-fold-label">{{ previewMode ? '查看全部' : '展开' }}</span><svg v-if="previewMode" class="code-fold-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><line x1="16" y1="16" x2="21" y2="21"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg><svg v-else class="code-fold-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button>
    </div>

  </div>
</template>

<script setup lang="ts">
// 让渲染层和输入层高度一致
// 已有computed引入，无需重复
const textareaHeight = computed(() => {
  const lines = code.value.split('\n').length
  const lineHeight = CODE_BLOCK.lineHeightPx // px
  const minHeight = 80 // px
  const h = Math.max(minHeight, lines * lineHeight + 30.4)
  return h + 'px'
})
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePreview } from '../composables/usePreview'
import { CODE_BLOCK } from '@chronicle/shared/src/codeBlock'

// Lazy-load mermaid only when the editor requires it (preview/download).
let mermaidModule: any = null
    // Resolve a CSS custom property to a concrete rgb()/rgba() string for the
  // current colour mode. Theme tokens often use color-mix(); mermaid's colour
  // parser (and standalone SVG viewers) cannot read that, so convert it here.
  function resolveCssColor(name: string, fallback: string): string {
    try {
      const probe = document.createElement('span');
      probe.style.display = 'none';
      probe.style.color = 'var(' + name + ')';
      document.body.appendChild(probe);
      const raw = (getComputedStyle(probe).color || '').trim();
      probe.remove();
      const m = raw.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
      if (m) {
        const r = Math.round(Number(m[1]) * 255);
        const g = Math.round(Number(m[2]) * 255);
        const b = Math.round(Number(m[3]) * 255);
        const a = m[4] !== undefined ? Number(m[4]) : 1;
        return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
      }
      return raw || fallback;
    } catch {
      return fallback;
    }
  }

function mermaidThemeVariables() {
    const bg = resolveCssColor('--comp-bg-inset', '#0f0f11');
    const fg = resolveCssColor('--comp-text-pri', '#e6e6e6');
    const dim = resolveCssColor('--comp-text-sec', '#a0a0a0');
    const border = resolveCssColor('--border-color', dim);
    const node = resolveCssColor('--comp-bg-glass', bg);
    return {
      fontFamily: 'var(--app-font-stack)',
      background: bg,
      primaryColor: node, primaryTextColor: fg, primaryBorderColor: dim,
      secondaryColor: node, secondaryTextColor: fg, secondaryBorderColor: dim,
      tertiaryColor: bg, tertiaryTextColor: fg, tertiaryBorderColor: border,
      mainBkg: node, nodeBorder: dim, nodeTextColor: fg,
      textColor: fg, lineColor: fg, titleColor: fg,
      clusterBkg: bg, clusterBorder: dim, edgeLabelBackground: bg,
      labelBoxBkgColor: node, labelBoxBorderColor: dim, labelTextColor: fg,
      actorBkg: node, actorBorder: dim, actorTextColor: fg, actorLineColor: dim,
      signalColor: fg, signalTextColor: fg, labelColor: fg,
      noteBkgColor: node, noteBorderColor: dim, noteTextColor: fg,
    } as Record<string, string>;
  }

let mermaidInitialized = false
async function ensureMermaidLoaded() {
  if (!mermaidModule) {
    const mod = await import('mermaid')
    mermaidModule = (mod && mod.default) || mod
  }
  if (!mermaidInitialized) {
    try {

    } catch (e) {
      console.warn('mermaid init failed', e)
    }
    mermaidInitialized = true
  }
}

// Props 定义
interface Props {
  modelValue?: string
  language?: string
  title?: string
  placeholder?: string
  readonly?: boolean
  showHeader?: boolean
  showToolbar?: boolean
  // showLineNumbers?: boolean
  showFooter?: boolean
  height?: string
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: '',
  language: 'plain',
  title: '',
  placeholder: 'Code here...',
  readonly: false,
  showHeader: true,
  showToolbar: true,
  showLineNumbers: true,
  showFooter: true,
  height: '400px'
})

// Emits 定义
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'change': [value: string, language: string]
  'copy': [value: string]
}>()

// 响应式数据
const code = ref(props.modelValue)
const selectedLanguage = ref(props.language)
const codeInput = ref<HTMLTextAreaElement>()
const highlightLayer = ref<any>(null)

// textarea 滚动时同步高亮层并输出调试信息
/*
function onTextareaScroll(e: Event) {
  const t = e.target as HTMLTextAreaElement;
  syncScroll();
  const h = highlightLayer.value;
  const hType = h === null ? 'null' : (h === undefined ? 'undefined' : 'object');
  console.log(`[scroll] textarea: (${t?.scrollTop},${t?.scrollLeft}) | highlightLayer: ${hType} | highlight: (${h ? h.scrollTop : 'undefined'},${h ? h.scrollLeft : 'undefined'}) `);
}
*/
const currentLine = ref(1)
const currentColumn = ref(1)
const { t } = useI18n()
const { openImagePreview, openTextPreview } = usePreview()

// 计算属性
const lineCount = computed(() => {
  return Math.max(1, code.value.split('\n').length)
})

// 代码块高度自适应，最大高度 360px，最小 80px
const editorHeight = computed(() => {
  const lines = code.value.split('\n').length
  const lineHeight = CODE_BLOCK.lineHeightPx // px
  const minHeight = 80 // px
  const h = Math.max(minHeight, lines * lineHeight + 30.4)
  return h + 'px'
})

import AsyncHighlight from './AsyncHighlight.vue'

function escapeHtml(text: string) {
  if (!text) return ''
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

// 输入处理
function onInput() {
  emit('update:modelValue', code.value)
  emit('change', code.value, selectedLanguage.value)
  nextTick(() => {
          // 同步滚动
          syncScroll()
    updateCurrentLine()
          // 输入后始终同步高亮层scrollTop为textarea的scrollTop
          if (codeInput.value && highlightLayer.value?.highlightDom) {
            const textarea = codeInput.value;
            const value = textarea.value;
            const cursor = textarea.selectionStart;
            const dom = highlightLayer.value.highlightDom;
            if (dom) {
              dom.scrollTop = textarea.scrollTop;
              dom.scrollLeft = textarea.scrollLeft;
              nextTick(() => {
                dom.scrollTop = textarea.scrollTop;
              });
            }
            // 仅在光标在最后且内容以换行结尾时自动滚动到底部
            if (cursor === value.length && value.endsWith('\n')) {
              const style = window.getComputedStyle(textarea);
              const paddingBottom = parseFloat(style.paddingBottom || '0');
              const scrollTarget = textarea.scrollHeight - textarea.clientHeight + paddingBottom;
              textarea.scrollTop = scrollTarget;
              const setScroll = () => {
                if (dom) {
                  const style2 = window.getComputedStyle(dom);
                  const paddingBottom2 = parseFloat(style2.paddingBottom || '0');
                  dom.scrollTop = dom.scrollHeight - dom.clientHeight + paddingBottom2;
                }
              };
              setScroll();
              requestAnimationFrame(setScroll);
              setTimeout(setScroll, 32);
            }}
          });
}

// 按键处理 - 智能缩进
function onKeyDown(event: KeyboardEvent) {
  if (props.readonly) return
  
  const textarea = codeInput.value!
  const { selectionStart, selectionEnd, value } = textarea

  if (event.key === 'Tab') {
    event.preventDefault()
    
    if (event.shiftKey) {
      // Shift+Tab: 减少缩进
      const lines = value.split('\n')
      const startLineIndex = value.substring(0, selectionStart).split('\n').length - 1
      const endLineIndex = value.substring(0, selectionEnd).split('\n').length - 1
      
      let newValue = ''
      let offsetStart = 0
      let offsetEnd = 0
      
      lines.forEach((line, index) => {
        if (index >= startLineIndex && index <= endLineIndex) {
          if (line.startsWith('  ')) {
            newValue += line.substring(2)
            if (index === startLineIndex) offsetStart -= 2
            if (index <= endLineIndex) offsetEnd -= 2
          } else if (line.startsWith('\t')) {
            newValue += line.substring(1)
            if (index === startLineIndex) offsetStart -= 1
            if (index <= endLineIndex) offsetEnd -= 1
          } else {
            newValue += line
          }
        } else {
          newValue += line
        }
        if (index < lines.length - 1) newValue += '\n'
      })
      
      code.value = newValue
      nextTick(() => {
        textarea.setSelectionRange(
          Math.max(0, selectionStart + offsetStart),
          Math.max(0, selectionEnd + offsetEnd)
        )
      })
    } else {
      // Tab: 增加缩进
      if (selectionStart === selectionEnd) {
        // 单行缩进
        const before = value.substring(0, selectionStart)
        const after = value.substring(selectionEnd)
        code.value = before + '  ' + after
        nextTick(() => {
          textarea.setSelectionRange(selectionStart + 2, selectionStart + 2)
        })
      } else {
        // 多行缩进
        const lines = value.split('\n')
        const startLineIndex = value.substring(0, selectionStart).split('\n').length - 1
        const endLineIndex = value.substring(0, selectionEnd).split('\n').length - 1
        
        let newValue = ''
        let offsetEnd = 0
        
        lines.forEach((line, index) => {
          if (index >= startLineIndex && index <= endLineIndex) {
            newValue += '  ' + line
            offsetEnd += 2
          } else {
            newValue += line
          }
          if (index < lines.length - 1) newValue += '\n'
        })
        
        code.value = newValue
        nextTick(() => {
          textarea.setSelectionRange(selectionStart + 2, selectionEnd + offsetEnd)
        })
      }
    }
  } else if (event.key === 'Enter') {
    event.preventDefault()
    
    // 智能缩进：检测当前行的缩进并应用到新行
    const lines = value.substring(0, selectionStart).split('\n')
    const currentLineContent = lines[lines.length - 1]
    const indent = currentLineContent.match(/^(\s*)/)?.[1] || ''
    
    // 如果当前行以 { 结尾，增加一层缩进
    let extraIndent = ''
    if (currentLineContent.trim().endsWith('{') || 
        currentLineContent.trim().endsWith('[') || 
        currentLineContent.trim().endsWith('(') ||
        currentLineContent.trim().endsWith(':')) {
      extraIndent = '  '
    }
    
    const before = value.substring(0, selectionStart)
    const after = value.substring(selectionEnd)
    const newContent = before + '\n' + indent + extraIndent + after
    
    code.value = newContent
    nextTick(() => {
      const newCursorPos = selectionStart + 1 + indent.length + extraIndent.length
      textarea.setSelectionRange(newCursorPos, newCursorPos)
    })
  } else if (event.key === 'Backspace') {
    // 智能删除：如果光标前是空格，尝试删除整个缩进级别
    if (selectionStart === selectionEnd && selectionStart > 0) {
      const beforeCursor = value.substring(0, selectionStart)
      const currentLine = beforeCursor.split('\n').pop() || ''
      
      if (currentLine.match(/^\s+$/) && currentLine.length >= 2) {
        event.preventDefault()
        const deleteCount = currentLine.length % 2 === 0 ? 2 : 1
        const before = value.substring(0, selectionStart - deleteCount)
        const after = value.substring(selectionEnd)
        code.value = before + after
        nextTick(() => {
          textarea.setSelectionRange(selectionStart - deleteCount, selectionStart - deleteCount)
        })
      }
    }
  }
  
  // 自动括号匹配和智能换行
  const pairs: Record<string, string> = {
    '(': ')',
    '[': ']',
    '{': '}',
    '"': '"',
    "'": "'"
  }


  // 只自动补全右括号，不换行
  if ((event.key === '{' || event.key === '(' || event.key === '[') && selectionStart === selectionEnd) {
    event.preventDefault()
    const before = value.substring(0, selectionStart)
    const after = value.substring(selectionEnd)
    const closing = pairs[event.key]
    code.value = before + event.key + closing + after
    nextTick(() => {
      textarea.setSelectionRange(selectionStart + 1, selectionStart + 1)
    })
    return
  }

  // 仅输入右括号时，跳过光标
  if ((event.key === ')' || event.key === ']' || event.key === '}') && selectionStart === selectionEnd) {
    if (value[selectionStart] === event.key) {
      event.preventDefault()
      textarea.setSelectionRange(selectionStart + 1, selectionStart + 1)
      return
    }
  }

  // 在括号内按回车时，智能缩进
  if (event.key === 'Enter') {
    // 检查光标前后是否为匹配的括号
    const before = value.substring(0, selectionStart)
    const after = value.substring(selectionEnd)
    const prevChar = before.slice(-1)
    const nextChar = after[0]
    // 花括号内换行
    if (prevChar === '{' && nextChar === '}') {
      event.preventDefault()
      const lines = before.split('\n')
      const currentLine = lines[lines.length - 1]
      const indent = currentLine.match(/^\s*/)?.[0] || ''
      code.value = before + '\n' + indent + '  ' + '\n' + indent + after
      nextTick(() => {
        textarea.setSelectionRange(selectionStart + 1 + indent.length + 2, selectionStart + 1 + indent.length + 2)
      })
      return
    }
    // 圆括号或方括号内换行
    if ((prevChar === '(' && nextChar === ')') || (prevChar === '[' && nextChar === ']')) {
      event.preventDefault()
      code.value = before + '\n' + after
      nextTick(() => {
        textarea.setSelectionRange(selectionStart + 1, selectionStart + 1)
      })
      return
    }
  }
}

// 同步滚动
function syncScroll() {
  const highlightDom = highlightLayer.value?.highlightDom;
  if (highlightDom && codeInput.value) {
    highlightDom.scrollTop = codeInput.value.scrollTop;
    highlightDom.scrollLeft = codeInput.value.scrollLeft;
    /* console.log('[syncScroll]', {
      textareaScrollTop: codeInput.value.scrollTop,
      textareaScrollLeft: codeInput.value.scrollLeft,
      highlightScrollTop: highlightDom.scrollTop,
      highlightScrollLeft: highlightDom.scrollLeft
    });*/
  }/* else {
    console.log('[syncScroll] highlightDom is', highlightDom);
  }*/
}

// 更新当前行和列
function updateCurrentLine() {
  if (codeInput.value) {
    const textarea = codeInput.value
    const { selectionStart, value } = textarea
    const beforeCursor = value.substring(0, selectionStart)
    const lines = beforeCursor.split('\n')
    
    currentLine.value = lines.length
    currentColumn.value = lines[lines.length - 1].length + 1
  }
}

// 更新语法高亮
function updateHighlighting() {
  emit('change', code.value, selectedLanguage.value)
  nextTick(() => {
    syncScroll()
  })
}

// 格式化代码
function formatCode() {
  if (props.readonly) return
  const lang = selectedLanguage.value
  const lines = code.value.split('\n')
  let newLines
  if (lang === 'python') {
    // Python 缩进规则
    let indentLevel = 0
    const indentSize = 2
    const dedentKeywords = /^(elif |else:|except |finally:)/
    const dedentLineKeywords = /^(return|break|continue|pass|raise)\b/
    const indentKeywords = /(:\s*$)/
    newLines = lines.map(line => {
      let trimmed = line.trim()
      // 先判断dedent（elif/else/except/finally）
      if (dedentKeywords.test(trimmed)) {
        indentLevel = Math.max(0, indentLevel - 1)
      }
      // 行首dedent（return等）
      let indented = ' '.repeat(indentLevel * indentSize) + trimmed
      if (dedentLineKeywords.test(trimmed)) {
        // 但不减少本行缩进，只影响后续
        indentLevel = Math.max(0, indentLevel - 1)
      }
      // 行尾冒号增加缩进
      if (indentKeywords.test(trimmed)) {
        indentLevel++
      }
      return indented
    })
  } else {
    // 括号法
    let indentLevel = 0
    const indentSize = 2
    const openBrackets = /[{[(]$/
    const closeBrackets = /^[})\]]/
    newLines = lines.map(line => {
      let trimmed = line.trim()
      if (closeBrackets.test(trimmed)) {
        indentLevel = Math.max(0, indentLevel - 1)
      }
      const indented = ' '.repeat(indentLevel * indentSize) + trimmed
      if (openBrackets.test(trimmed)) {
        indentLevel++
      }
      return indented
    })
  }
  code.value = newLines.join('\n')
  onInput()
}

// 复制代码
async function copyCode() {
  try {
    await navigator.clipboard.writeText(code.value)
    emit('copy', code.value)
    // 这里可以添加一个提示消息
    copySuccess.value = true
    setTimeout(() => (copySuccess.value = false), 1500)
  } catch (err) {
    console.error('复制失败:', err)
    // 备用方案：使用传统的复制方法
    const textArea = document.createElement('textarea')
    textArea.value = code.value
    document.body.appendChild(textArea)
    textArea.select()
    try {
      document.execCommand('copy')
      emit('copy', code.value)
      copySuccess.value = true
      setTimeout(() => (copySuccess.value = false), 1500)
    } catch (err) {
      console.error('复制失败:', err)
    }
    document.body.removeChild(textArea)
  }
}

// 清空内容
function clearContent() {
  if (props.readonly) return
  
  if (confirm('确定要清空所有内容吗？')) {
    code.value = ''
    currentLine.value = 1
    currentColumn.value = 1
    onInput()
  }
}

// 监听 props 变化
watch(() => props.modelValue, (newValue) => {
  if (newValue !== code.value) {
    code.value = newValue
  }
})

watch(() => props.language, (newLanguage) => {
  selectedLanguage.value = newLanguage
})

// 监听代码变化以更新高亮
// 监听代码变化，自动同步到 v-model 和 markdown
watch(code, (newVal) => {
  emit('update:modelValue', newVal)
  nextTick(() => {
    syncScroll()
  })
})

onMounted(() => {
  // 不自动聚焦，避免markdown编辑时跳焦点
  try {
    // initialize mermaid asynchronously (if used)
    ensureMermaidLoaded().catch(e => console.warn('mermaid init failed', e))
  } catch (e) {
    console.warn('mermaid init failed', e)
  }
  // 如果当前语言是 mermaid，则在组件挂载时立即渲染一次
  if (selectedLanguage.value === 'mermaid') {
    nextTick(() => {
      renderMermaid()
    })
  }
})

// mermaid 支持：模式 preview | split | code
const mermaidMode = ref<'preview'|'split'|'code'>(props.language === 'mermaid' ? 'preview' : 'code')
function toggleMermaidCode() { mermaidMode.value = mermaidMode.value === 'code' ? 'preview' : 'code' }

// Long code: fold at 20 lines in read-only previews; over 80 lines opens the file preview (like the site).
const chunkRoot = ref<HTMLElement | null>(null)
const isLongReadonly = computed(() => props.readonly && code.value.split('\n').length > CODE_BLOCK.foldAt)
const previewMode = computed(() => code.value.split('\n').length > CODE_BLOCK.previewAt)
const folded = ref(true)
const showFold = computed(() => isLongReadonly.value && folded.value && (selectedLanguage.value !== 'mermaid' || mermaidMode.value === 'code'))
function onFoldClick() {
  if (previewMode.value) {
    const hl = chunkRoot.value?.querySelector('.syntax-hl') as HTMLElement | null
    const html = hl?.innerHTML || ''
    openTextPreview((selectedLanguage.value || 'code') + '.txt', hl?.textContent || code.value, html.length <= 500000 ? html : '')
    return
  }
  folded.value = false
}
const mermaidContainer = ref<HTMLElement | null>(null)
const mermaidPreview = ref<HTMLElement | null>(null)
const lastRenderedSvg = ref<string | null>(null)
const copySuccess = ref(false)

function buildMermaidSvg(): string {
  if (!lastRenderedSvg.value) return ''
  // Prepare a standalone SVG that matches page display:
  // - embed global defs (chronicle-mermaid-arrow) if present
  // - inline resolved CSS rules (resolve CSS variables to computed values)
  try {
    const raw = lastRenderedSvg.value || ''
    const parser = new DOMParser()
    const doc = parser.parseFromString(raw, 'image/svg+xml')
    const svgEl = doc.documentElement

    // Ensure <defs> exists
    let defs = svgEl.querySelector('defs')
    if (!defs) {
      defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs')
      svgEl.insertBefore(defs, svgEl.firstChild)
    }

    // If there's a global marker in the page, clone it into this svg's defs
    try {
      const globalMarker = document.querySelector('marker#chronicle-mermaid-arrow')
      if (globalMarker) {
        const cloned = globalMarker.cloneNode(true) as Element
        // Avoid duplicate id inside defs
        // remove any existing marker with same id
        const existing = defs.querySelector('#chronicle-mermaid-arrow')
        if (existing) existing.remove()
        defs.appendChild(doc.importNode(cloned, true))
      }
    } catch (e) {
      // ignore if not in browser env
    }

    // Build style rules based on computed CSS variables so standalone SVG looks same
    try {
      const vars = {
        '--comp-bg-inset': resolveCssColor('--comp-bg-inset', '#0f0f11'),
        '--comp-bg-glass': resolveCssColor('--comp-bg-glass', '#17171a'),
        '--app-text-pri': resolveCssColor('--app-text-pri', '#111111'),
        '--comp-text-pri': resolveCssColor('--comp-text-pri', '#111111'),
        '--comp-text-sec': resolveCssColor('--comp-text-sec', '#a0a0a0')
      }
      const styleContent = `
        svg { background: ${vars['--comp-bg-inset']}; }
        rect { fill: ${vars['--comp-bg-glass']}; stroke: ${vars['--comp-text-sec']}; }
        path { stroke: ${vars['--comp-text-pri']}; fill: none; }
        text { fill: ${vars['--comp-text-pri']}; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif; }
      `
      // remove previous style if any
      const prevStyle = svgEl.querySelector('style[data-chronicle-inline]')
      if (prevStyle) prevStyle.remove()
      const styleEl = doc.createElementNS('http://www.w3.org/2000/svg', 'style')
      styleEl.setAttribute('data-chronicle-inline', '1')
      styleEl.textContent = styleContent
      svgEl.insertBefore(styleEl, svgEl.firstChild)
    } catch (e) {
      // noop
    }

    const serializer = new XMLSerializer()
    const outSvg = serializer.serializeToString(svgEl)
    return outSvg
  } catch (err) {
    return lastRenderedSvg.value || ''
  }
}

function previewMermaid() {
  const outSvg = buildMermaidSvg()
  if (!outSvg) return
  const blob = new Blob([outSvg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  openImagePreview(url, 'mermaid.svg')
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}

async function renderMermaid() {
  if (selectedLanguage.value !== 'mermaid') return
  if (!mermaidContainer.value) return
  const codeText = code.value || ''
  try {
    await ensureMermaidLoaded()
    mermaidModule.initialize({ startOnLoad: false, theme: 'base', themeVariables: mermaidThemeVariables() })
    const id = 'mermaid_' + Date.now()
    const { svg } = await mermaidModule.render(id, codeText)
    mermaidContainer.value.innerHTML = svg
    lastRenderedSvg.value = svg
  } catch (err) {
    // render error -> show as preformatted text
    mermaidContainer.value.innerHTML = '<pre style="color:var(--status-error);background:transparent;white-space:pre-wrap;">' + escapeHtml(String(err)) + '\n---\n' + escapeHtml(codeText) + '</pre>'
    lastRenderedSvg.value = null
  }
}

// 观察 code 和模式的变化
watch([code, selectedLanguage, () => mermaidMode.value], () => {
  if (selectedLanguage.value === 'mermaid' && mermaidMode.value !== 'code') {
    nextTick(() => renderMermaid())
  }
})

// 当 props.language 初始为 mermaid 时设置模式
watch(() => props.language, (n) => {
  if (n === 'mermaid') mermaidMode.value = 'preview'
})
</script>

<style>
.icon-btn {
  background: transparent;
  color: var(--comp-text-sec);
  border: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border-radius: 6px;
  cursor: pointer;
  font-size: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s, color 0.2s;
}
.transparent-select {
  background: transparent !important;
  border: none;
  color: var(--comp-text-sec);
  font-size: 11px;
  letter-spacing: .06em;
  text-transform: uppercase;
  font-family: var(--app-font-stack-mono);
  outline: none;
  box-shadow: none;
  padding: 0 14px 0 6px;
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  cursor: pointer;
  min-width: 0;
}
.transparent-select:focus {
  outline: none;
  box-shadow: none;
}
.transparent-select option {
  background: var(--comp-bg);
  color: var(--comp-text-pri);
}
.toolbar {
  align-items: center;
}
.chunk-title {
  font-family: var(--app-font-stack);
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--comp-text-pri);
  letter-spacing: 0.01em;
}
.editor-header, .editor-footer {
  font-family: var(--app-font-stack);
}
/* 代码块主体统一深灰色，降低饱和度 */
/* 代码块：悬浮工具栏（与站点端一致） */
.code-chunk-container {
  position: relative;
  display: flex;
  flex-direction: column;
  --code-fold-lines: 10;
  --code-line-height: 19.575px;
  background: var(--comp-bg-inset);
  border: 1px solid var(--border-color);
  color: var(--app-text-pri);
  font-family: var(--app-font-stack-mono);
  border-radius: 8px;
  overflow: hidden;
  margin: 8px 0;
  box-shadow: var(--comp-inset-shadow);
}

/* 控件沉浸式透明风格 */
.code-toolbar {
  position: absolute; top: 6px; right: 6px; z-index: 3;
  display: flex; align-items: center; gap: 2px;
  padding: 1px; border-radius: 7px;
  border: 1px solid var(--border-color);
  background: color-mix(in srgb, var(--comp-bg-inset) 88%, transparent);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
  opacity: 0; pointer-events: none; transition: opacity .16s ease;
  font-size: 11px;
}
.code-chunk-container:hover .code-toolbar,
.code-chunk-container:focus-within .code-toolbar { opacity: 1; pointer-events: auto; }
.toolbar {
  display: flex;
  flex-direction: row;
  gap: 0.2rem;
  align-items: center;
  justify-content: flex-end;
}
.icon-btn:hover {
  background: var(--hover);
  color: var(--app-text-pri);
}
.icon-btn.active {
  color: var(--accent);
}
.mermaid-preview {
  background: transparent;
  border-top: 0;
  min-height: 160px;
  max-height: 480px;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.75rem 1rem;
  font-family: var(--app-font-stack) !important;
}
.mermaid-preview > div {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  margin: auto;
}
.mermaid-preview svg {
  background: transparent !important;
}
.mermaid-preview svg,
.mermaid-preview svg * {
  font-family: inherit !important;
}
.mermaid-preview svg rect {
  fill: var(--comp-bg-glass) !important;
  stroke: var(--app-text-pri) !important;
}
.mermaid-preview svg path {
  stroke: var(--comp-text-pri) !important;
}
.mermaid-preview svg text {
  fill: var(--comp-text-pri) !important;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif !important;
}
.mermaid-preview svg .node rect,
.mermaid-preview svg .node circle,
.mermaid-preview svg .node ellipse,
.mermaid-preview svg .node polygon,
.mermaid-preview svg .cluster rect,
.mermaid-preview svg .label-container rect,
.mermaid-preview svg .actor,
.mermaid-preview svg .task,
.mermaid-preview svg .section,
.mermaid-preview svg .legend rect {
  fill: var(--comp-bg-glass) !important;
  stroke: var(--comp-text-sec) !important;
}
.mermaid-preview svg .edgePath path,
.mermaid-preview svg .flowchart-link,
.mermaid-preview svg .relation,
.mermaid-preview svg .marker path {
  fill: none !important;
  stroke: var(--comp-text-pri) !important;
}
.mermaid-preview svg .nodeLabel,
.mermaid-preview svg .label,
.mermaid-preview svg .messageText,
.mermaid-preview svg .legend text {
  fill: var(--comp-text-pri) !important;
  color: var(--comp-text-pri) !important;
}

.mermaid-group { display:flex; gap:0.2rem; align-items:center }
.editor-wrapper {
  display: flex;
  overflow-x: auto;
  overflow-y: visible;
  width: 100%;
}
.line-numbers {
  background: transparent;
  border-right: none;
  padding: 1rem 0.5rem;
  min-width: 50px;
  text-align: right;
  user-select: none;
  overflow: hidden;
  flex-shrink: 0;
}
.line-number {
  height: 1.2em;
  line-height: 1.2em;
  color: var(--comp-text-sec);
  font-size: 0.9rem;
}
.line-number.active {
  color: var(--comp-text-pri);
  font-weight: bold;
}
.editor-content {
  flex: 1;
  position: relative;
  overflow: hidden;
}
.syntax-hl {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0.9rem 1rem 1rem;
  background: transparent;
  color: var(--comp-text-pri);
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.45em;
  overflow-wrap: nowrap;
  overflow: auto;
  tab-size: 2;
  vertical-align: top;
  z-index: 0;
  letter-spacing: normal;
}
.code-textarea {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  padding: 0.9rem 1rem 1rem;
  background: transparent;
  color: transparent;
  caret-color: var(--app-text-pri);
  border: none;
  outline: none;
  resize: none;
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.45em;
  overflow: auto;
  white-space: nowrap;
  tab-size: 2;
  vertical-align: top;
  z-index: 1;
}
.code-textarea:read-only {
  display:  none;
}
.editor-footer {
  color: var(--comp-text-sec);
  padding: 0.1rem 1rem 0.2rem 1rem;
  font-size: 0.8rem;
  display: flex;
  justify-content: space-between;
  flex-shrink: 0;
}
/* 滚动条样式 */
.syntax-hl::-webkit-scrollbar,
.code-textarea::-webkit-scrollbar {
  cursor: default;
  width: 8px;
  height: 8px;
}

.code-chunk-container.is-long:not(.is-open) .editor-wrapper { max-height: calc(var(--code-fold-lines, 10) * var(--code-line-height, 19.575px) + 1rem); overflow: hidden; }
.code-fold { display: flex; justify-content: center; }
.code-fold-btn { width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 10px; background: transparent; border: 0; font-family: var(--app-font-stack); font-size: 12.5px; color: var(--comp-text-sec); cursor: pointer; transition: background .16s, color .16s; }
.code-fold-icon { width: 14px; height: 14px; flex: none; }
.code-fold-btn:hover { color: var(--app-text-pri); background: var(--hover); }

/* 工具栏（覆盖 .chr-md 共享样式里的旧 .icon-btn/.toolbar/.syntax-hl 规则） */
.code-chunk-container .code-toolbar .icon-btn { width: 26px; height: 26px; padding: 0; justify-content: center; border-radius: 6px; background: transparent; color: var(--comp-text-sec); }
.code-chunk-container .code-toolbar .icon-btn:hover { background: var(--hover); color: var(--app-text-pri); }
.code-chunk-container .code-toolbar .icon-btn.active { color: var(--accent); }
.code-chunk-container .code-toolbar .toolbar { display: flex; align-items: center; gap: 2px; min-height: 0; }
.code-chunk-container .code-toolbar .language-label { font-family: var(--app-font-stack-mono); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--comp-text-sec); padding: 0 6px; white-space: nowrap; }
.code-chunk-container .syntax-hl, .code-chunk-container .code-textarea { line-height: 1.45em; }
</style>
