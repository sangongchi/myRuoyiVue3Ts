<template>
  <div class="report-rich-editor">
    <div class="rich-editor-actions">
      <span class="rich-editor-label">变量</span>
      <el-select
        v-model="selectedVariable"
        size="small"
        clearable
        filterable
        placeholder="选择变量插入到光标处"
        @change="insertVariable"
      >
        <el-option
          v-for="field in fields"
          :key="field.key"
          :label="`${field.label}（${field.key}）`"
          :value="field.key"
        />
      </el-select>
    </div>
    <QuillEditor
      ref="editorRef"
      v-model:content="content"
      contentType="html"
      theme="snow"
      :options="editorOptions"
      :style="{ height: resolvedHeight }"
      @textChange="onTextChange"
      @blur="onBlur"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { QuillEditor } from '@vueup/vue-quill'
import '@vueup/vue-quill/dist/vue-quill.snow.css'
import type { FieldDefinition } from '../core/types'

const props = withDefaults(
  defineProps<{
    modelValue: string
    fields: FieldDefinition[]
    height?: string
    placeholder?: string
  }>(),
  {
    height: '240px',
    placeholder: ''
  }
)
const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'change'): void
}>()

const editorRef = ref<any>(null)
const selectedVariable = ref('')
const content = ref(props.modelValue || '<p><br></p>')
const resolvedHeight = computed(() => props.height)

const editorOptions = {
  theme: 'snow',
  placeholder: props.placeholder || '请输入富文本内容',
  modules: {
    toolbar: [
      ['bold', 'italic'],
      [{ size: ['small', false, 'large', 'huge'] }],
      [{ list: 'ordered' }, { list: 'bullet' }],
      [{ color: [] }],
      ['clean']
    ]
  }
}

watch(
  () => props.modelValue,
  value => {
    const next = value || '<p><br></p>'
    if (content.value !== next) content.value = next
  }
)

function normalizeHtml(html: string): string {
  if (!html) return ''
  if (html === '<p><br></p>' || html === '<p></p>') return ''
  return html
}

function onTextChange() {
  const html = editorRef.value?.getQuill?.()?.root?.innerHTML ?? content.value
  emit('update:modelValue', normalizeHtml(html))
}

function onBlur() {
  onTextChange()
  emit('change')
}

function insertVariable(key: string) {
  if (!key) return
  const quill = editorRef.value?.getQuill?.()
  if (!quill) {
    selectedVariable.value = ''
    return
  }
  const range = quill.getSelection(true)
  const index = range?.index ?? quill.getLength()
  const value = `{{${key}}}`
  quill.insertText(index, value, 'user')
  quill.setSelection(index + value.length, 0)
  selectedVariable.value = ''
  nextTick(() => {
    content.value = quill.root.innerHTML
    emit('update:modelValue', normalizeHtml(content.value))
  })
}
</script>

<style scoped lang="scss">
.report-rich-editor {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;

  :deep(.ql-toolbar.ql-snow) {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 1px;
    width: 100%;
    padding: 3px 2px;
    border-radius: 4px 4px 0 0;
    border-color: #dcdfe6;
    background: #fff;
    overflow: visible;
  }

  :deep(.ql-toolbar .ql-formats) {
    display: flex;
    align-items: center;
    margin-right: 2px !important;
    white-space: nowrap;
  }

  :deep(.ql-toolbar button) {
    width: 20px;
    height: 20px;
    padding: 1px;
  }

  :deep(.ql-toolbar .ql-picker) {
    width: 48px;
  }

  :deep(.ql-toolbar .ql-picker-label) {
    padding: 0 2px;
    font-size: 10px;
  }

  :deep(.ql-container.ql-snow) {
    flex: 1;
    min-height: 0;
    border-color: #dcdfe6;
    border-radius: 0 0 4px 4px;
    font-family: inherit;
    font-size: 13px;
  }

  :deep(.ql-editor) {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
  }

  :deep(.ql-editor.ql-blank::before) {
    font-style: normal;
    color: #a8abb2;
  }
}

.rich-editor-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  flex: 0 0 auto;
}

.rich-editor-label {
  color: #909399;
  font-size: 11px;
  white-space: nowrap;
}
</style>
