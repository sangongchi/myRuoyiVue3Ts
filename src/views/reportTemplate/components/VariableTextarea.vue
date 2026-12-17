<template>
  <div class="variable-textarea" :class="{ 'is-compact': compact, 'is-single': rows <= 1 }">
    <textarea
      ref="textareaRef"
      class="variable-textarea-input"
      :value="modelValue"
      :rows="rows"
      :placeholder="placeholder"
      @input="onInput"
      @keydown="onKeyDown"
      @click="updateSuggestions"
      @keyup="updateSuggestions"
      @scroll="updateCaretPosition"
      @blur="onBlur"
    ></textarea>
    <div ref="mirrorRef" class="variable-mirror" aria-hidden="true"></div>
    <button type="button" class="variable-trigger" title="插入变量" @mousedown.prevent @click="openFromButton">
      {x}
    </button>

    <div
      v-if="open && suggestions.length"
      ref="suggestionsRef"
      class="variable-suggestions"
      :style="{ left: `${dropdownLeft}px`, top: `${dropdownTop}px` }"
    >
      <div
        v-for="(field, index) in suggestions"
        :key="field.key"
        class="variable-item"
        :class="{ 'is-active': index === activeIndex }"
        @mousedown.prevent="selectField(field)"
        @mouseenter="activeIndex = index"
      >
        <span class="variable-label" :title="field.pathLabel || field.label">{{ field.pathLabel || field.label }}</span>
        <code class="variable-key" :title="field.key">{{ field.key }}</code>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { FieldDefinition } from '../core/types'

const props = withDefaults(
  defineProps<{
    modelValue: string
    fields: FieldDefinition[]
    rows?: number
    placeholder?: string
    compact?: boolean
  }>(),
  {
    rows: 1,
    placeholder: '',
    compact: false
  }
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'change'): void
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const mirrorRef = ref<HTMLElement | null>(null)
const open = ref(false)
const suggestions = ref<FieldDefinition[]>([])
const suggestionsRef = ref<HTMLElement | null>(null)
const activeIndex = ref(0)
const triggerIndex = ref(-1)
const triggerEnd = ref(-1)
const dropdownLeft = ref(0)
const dropdownTop = ref(0)

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  updateSuggestions()
}

function filterFields(keyword: string): FieldDefinition[] {
  const search = keyword.trim().toLowerCase()
  return props.fields.filter(field => {
    if (!search) return true
    return (field.pathLabel || field.label).toLowerCase().includes(search) || field.key.toLowerCase().includes(search)
  })
}

function openSuggestions(keyword: string, start: number, end: number) {
  suggestions.value = filterFields(keyword)
  triggerIndex.value = start
  triggerEnd.value = end
  activeIndex.value = 0
  open.value = suggestions.value.length > 0
  if (open.value) {
    nextTick(() => {
      if (suggestionsRef.value) suggestionsRef.value.scrollTop = 0
      updateCaretPosition()
    })
  }
}

function scrollActiveIntoView() {
  const container = suggestionsRef.value
  const item = container?.querySelector<HTMLElement>('.variable-item.is-active')
  if (!container || !item) return
  const top = item.offsetTop
  const bottom = top + item.offsetHeight
  if (top < container.scrollTop) {
    container.scrollTop = top
  } else if (bottom > container.scrollTop + container.clientHeight) {
    container.scrollTop = bottom - container.clientHeight
  }
}

watch(activeIndex, () => nextTick(scrollActiveIntoView))

function updateSuggestions() {
  const textarea = textareaRef.value
  if (!textarea || props.fields.length === 0) {
    open.value = false
    return
  }

  const cursor = textarea.selectionStart ?? textarea.value.length
  const before = textarea.value.slice(0, cursor)

  const doubleIndex = before.lastIndexOf('{{')
  const doubleClose = before.lastIndexOf('}}')
  const doubleKeyword = doubleIndex >= 0 ? before.slice(doubleIndex + 2) : ''
  const doubleValid = doubleIndex >= 0 && doubleIndex > doubleClose && !/[\n}\r]/.test(doubleKeyword)
  if (doubleValid) {
    openSuggestions(doubleKeyword, doubleIndex, cursor)
    return
  }

  const slashIndex = before.lastIndexOf('/')
  const slashKeyword = slashIndex >= 0 ? before.slice(slashIndex + 1) : ''
  const slashPrev = slashIndex > 0 ? before[slashIndex - 1] : ''
  const slashValid = slashIndex >= 0 && !/[\w:/]/.test(slashPrev) && !/[\s/]/.test(slashKeyword)
  if (slashValid) {
    openSuggestions(slashKeyword, slashIndex, cursor)
    return
  }

  open.value = false
}

function openFromButton() {
  const textarea = textareaRef.value
  if (!textarea) return
  const cursor = textarea.selectionStart || props.modelValue.length
  textarea.focus()
  textarea.setSelectionRange(cursor, cursor)
  openSuggestions('', cursor, cursor)
}

function selectField(field: FieldDefinition) {
  const textarea = textareaRef.value
  if (!textarea) return
  const value = props.modelValue
  const cursor = textarea.selectionStart ?? value.length
  const triggerStart = triggerIndex.value >= 0 ? triggerIndex.value : cursor
  const triggerStop = triggerEnd.value >= 0 ? triggerEnd.value : cursor
  const start = Math.min(triggerStart, triggerStop)
  let end = Math.max(triggerStop, cursor)

  // 如果光标后已经存在闭合括号，一并替换，避免重复追加 }}
  if (value.slice(end, end + 2) === '}}') {
    end += 2
  }

  const insert = `{{${field.key}}}`
  const before = value.slice(0, start)
  const after = value.slice(end)
  emit('update:modelValue', before + insert + after)
  open.value = false
  triggerIndex.value = -1
  triggerEnd.value = -1
  nextTick(() => {
    textarea.focus()
    const position = before.length + insert.length
    textarea.setSelectionRange(position, position)
  })
}

function onKeyDown(event: KeyboardEvent) {
  if (!open.value || suggestions.value.length === 0) {
    if (props.compact && event.key === 'Enter') event.preventDefault()
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + suggestions.value.length) % suggestions.value.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    selectField(suggestions.value[activeIndex.value])
  } else if (event.key === 'Escape') {
    event.preventDefault()
    open.value = false
  }
}

function updateCaretPosition() {
  const textarea = textareaRef.value
  const mirror = mirrorRef.value
  if (!textarea || !mirror) return

  const cursor = textarea.selectionStart ?? textarea.value.length
  const style = window.getComputedStyle(textarea)
  const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.6 || 20

  mirror.style.width = `${textarea.clientWidth}px`
  mirror.style.fontFamily = style.fontFamily
  mirror.style.fontSize = style.fontSize
  mirror.style.fontWeight = style.fontWeight
  mirror.style.fontStyle = style.fontStyle
  mirror.style.lineHeight = style.lineHeight
  mirror.style.letterSpacing = style.letterSpacing
  mirror.style.padding = style.padding
  mirror.style.boxSizing = 'border-box'
  mirror.style.whiteSpace = 'pre-wrap'
  mirror.style.wordWrap = 'break-word'
  mirror.style.wordBreak = 'break-word'
  mirror.textContent = textarea.value.slice(0, cursor)

  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.appendChild(marker)

  const rect = textarea.getBoundingClientRect()
  const width = 320
  const maxLeft = Math.max(8, window.innerWidth - width - 8)
  dropdownLeft.value = Math.max(8, Math.min(rect.left + marker.offsetLeft - textarea.scrollLeft, maxLeft))
  let top = rect.top + marker.offsetTop - textarea.scrollTop + lineHeight + 4
  if (top > window.innerHeight - 240) top = Math.max(8, rect.top - 220)
  dropdownTop.value = Math.max(8, top)
}

function onBlur() {
  open.value = false
  emit('change')
}
</script>

<style scoped lang="scss">
.variable-textarea {
  position: relative;
  width: 100%;

  &.is-single {
    .variable-textarea-input {
      height: 32px;
      min-height: 32px;
      padding: 5px 42px 5px 11px;
      line-height: 20px;
      white-space: pre;
      overflow-x: auto;
      overflow-y: hidden;
      resize: none;
    }
  }

  &.is-compact {
    .variable-textarea-input {
      height: 28px;
      min-height: 28px;
      padding: 3px 34px 3px 8px;
      font-size: 12px;
      line-height: 20px;
      white-space: pre;
      overflow-x: auto;
      overflow-y: hidden;
      resize: none;
    }

    .variable-trigger {
      top: 3px;
      right: 3px;
      padding: 1px 4px;
      font-size: 10px;
      line-height: 16px;
    }
  }
}

.variable-textarea-input {
  width: 100%;
  min-height: 32px;
  padding: 5px 42px 5px 11px;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  background: #fff;
  color: #606266;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  box-sizing: border-box;
  outline: none;
  transition: border-color 0.2s;

  &:focus {
    border-color: #409eff;
  }

  &::placeholder {
    color: #a8abb2;
  }
}

.variable-mirror {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: -1;
  overflow: hidden;
}

.variable-trigger {
  position: absolute;
  top: 4px;
  right: 6px;
  z-index: 2;
  padding: 2px 6px;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  background: #fff;
  color: #606266;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
  transition:
    color 0.15s,
    border-color 0.15s;

  &:hover {
    border-color: #409eff;
    color: #409eff;
  }
}

.variable-suggestions {
  position: fixed;
  width: 320px;
  max-width: calc(100vw - 24px);
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  z-index: 3000;
}

.variable-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 6px 8px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  color: #303133;

  &.is-active,
  &:hover {
    background: #ecf5ff;
  }
}

.variable-label {
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.variable-key {
  width: 100%;
  color: #909399;
  font-family: Consolas, Monaco, monospace;
  font-size: 11px;
  line-height: 1.4;
  word-break: break-all;
}
</style>
