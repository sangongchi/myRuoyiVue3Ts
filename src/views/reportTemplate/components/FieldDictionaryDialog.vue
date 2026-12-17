<template>
  <el-dialog v-model="visible" title="字段字典" width="94%" style="max-width: 1100px" top="6vh" append-to-body>
    <div class="dict-toolbar">
      <div class="dict-meta">
        <el-tag size="small" effect="plain">{{ preview.fields.length }} 个字段</el-tag>
        <span class="muted">字段字典决定属性面板可选的绑定字段，样例数据用于预览和导出。</span>
      </div>
      <div class="dict-actions">
        <input ref="fileInputRef" type="file" accept=".json,application/json" hidden @change="onFileChange" />
        <el-button size="small" @click="fileInputRef?.click()">导入 JSON 文件</el-button>
        <el-dropdown trigger="click" @command="loadExample">
          <el-button size="small">
            载入示例
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="standard">标准字段字典</el-dropdown-item>
              <el-dropdown-item command="array">兼容字段数组</el-dropdown-item>
              <el-dropdown-item command="sample">简化样例数据</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button size="small" @click="formatJson">格式化</el-button>
      </div>
    </div>

    <el-alert type="info" :closable="false" show-icon class="dict-help">
      <template #title>支持多种格式</template>
      <div class="help-line">1. 标准格式：&#123; "fields": [&#123; "key": "patient_name", "label": "姓名", "type": "text" &#125;], "sampleData": &#123; "patient_name": "张三" &#125; &#125;</div>
      <div class="help-line">2. 兼容格式：字段数组，元素支持 key/value/field 和 label/name/title；可直接粘贴 kmpath 的关键字列表。</div>
      <div class="help-line">3. list/object 字段可配置 children，列表子字段引用路径为 items[*].name，样例数据对应数组。</div>
      <div class="help-line">4. 也可以只粘贴 sampleData 对象，系统会自动推断字段层级、数组对象和基础类型。</div>
    </el-alert>

    <div class="dict-body">
      <div class="dict-editor">
        <div class="editor-title">字典 JSON</div>
        <el-input v-model="jsonText" type="textarea" :rows="20" class="json-input" spellcheck="false" />
        <div v-if="parseError" class="parse-error">{{ parseError }}</div>
        <div class="editor-actions">
          <el-button type="primary" size="small" @click="apply">应用字典</el-button>
          <el-button size="small" @click="reset">恢复当前字典</el-button>
        </div>
      </div>

      <div class="dict-preview">
        <div class="editor-title">字段预览</div>
        <el-table :data="editableTree" row-key="key" :tree-props="{ children: 'children' }" default-expand-all size="small" height="380" border>
          <el-table-column prop="key" label="字段 key" min-width="190" show-overflow-tooltip />
          <el-table-column label="名称" min-width="150">
            <template #default="{ row }">
              <el-input v-model="row.label" size="small" />
            </template>
          </el-table-column>
          <el-table-column prop="type" label="类型" width="80" />
        </el-table>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="apply">应用字典</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown } from '@element-plus/icons-vue'
import type { FieldDefinition, FieldDictionary } from '../core/types'
import { EXAMPLE_DICTIONARY, EXAMPLE_FIELD_ARRAY, EXAMPLE_SAMPLE_DATA } from '../core/constants'
import { normalizeDictionary } from '../core/templateIO'
import { useReportTemplateStore } from '../store'

const store = useReportTemplateStore()

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const fileInputRef = ref<HTMLInputElement | null>(null)
const jsonText = ref('')
const editableTree = ref<FieldDefinition[]>([])

const parsed = computed<{ data: FieldDictionary; error: string }>(() => {
  try {
    return { data: normalizeDictionary(JSON.parse(jsonText.value || '{}')), error: '' }
  } catch (error: any) {
    return { data: { fields: [], sampleData: {} }, error: `JSON 解析失败：${error.message}` }
  }
})

const preview = computed(() => parsed.value.data)
const parseError = computed(() => parsed.value.error)

watch(
  preview,
  data => {
    editableTree.value = JSON.parse(
      JSON.stringify(data.tree && data.tree.length > 0 ? data.tree : data.fields)
    )
  },
  { immediate: true }
)

watch(
  () => visible.value,
  value => {
    if (value) reset()
  }
)


function reset() {
  jsonText.value = JSON.stringify(
    { fields: store.dictionary.tree && store.dictionary.tree.length > 0 ? store.dictionary.tree : store.dictionary.fields, sampleData: store.dictionary.sampleData },
    null,
    2
  )
}

function formatJson() {
  try {
    jsonText.value = JSON.stringify(JSON.parse(jsonText.value || '{}'), null, 2)
  } catch (error: any) {
    ElMessage.error(`JSON 解析失败：${error.message}`)
  }
}

function loadExample(command = 'standard') {
  if (command === 'array') {
    jsonText.value = JSON.stringify(EXAMPLE_FIELD_ARRAY, null, 2)
  } else if (command === 'sample') {
    jsonText.value = JSON.stringify(EXAMPLE_SAMPLE_DATA, null, 2)
  } else {
    jsonText.value = JSON.stringify(EXAMPLE_DICTIONARY, null, 2)
  }
}

function flattenFields(nodes: FieldDefinition[]): FieldDefinition[] {
  return nodes.flatMap(node => [node, ...flattenFields(node.children || [])])
}

function relabelTree(nodes: FieldDefinition[], parentLabel = ''): FieldDefinition[] {
  return nodes.map(node => {
    const label = String(node.label || node.key).trim() || node.key
    const pathLabel = parentLabel ? `${parentLabel} / ${label}` : label
    return {
      ...node,
      label,
      pathLabel,
      children: node.children && node.children.length ? relabelTree(node.children, pathLabel) : undefined
    }
  })
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    JSON.parse(text)
    jsonText.value = JSON.stringify(JSON.parse(text), null, 2)
    ElMessage.success(`已读取文件：${file.name}`)
  } catch (error: any) {
    ElMessage.error(`文件解析失败：${error.message}`)
  } finally {
    input.value = ''
  }
}

function apply() {
  try {
    const raw = JSON.parse(jsonText.value || '{}')
    const dictionary = normalizeDictionary(raw)
    if (dictionary.fields.length === 0) {
      ElMessage.warning('没有解析到有效字段，请检查 JSON 格式')
      return
    }
    const tree = relabelTree(editableTree.value.length > 0 ? editableTree.value : dictionary.tree || [])
    dictionary.tree = tree
    dictionary.fields = flattenFields(tree)
    store.setDictionary(dictionary)
    visible.value = false
  } catch (error: any) {
    ElMessage.error(`JSON 解析失败：${error.message}`)
  }
}
</script>

<style scoped lang="scss">
.dict-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.dict-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.muted {
  font-size: 12px;
  color: #909399;
}
.dict-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.dict-actions :deep(.el-button) {
  margin-left: 0;
}
.dict-help {
  margin-bottom: 12px;
}
.help-line {
  font-size: 12px;
  line-height: 1.7;
  word-break: break-all;
}
.dict-body {
  display: flex;
  gap: 14px;
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 4px;
}
.dict-editor {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dict-preview {
  width: 430px;
  flex-shrink: 0;
}
.editor-title {
  font-size: 12px;
  font-weight: 600;
  color: #303133;
}
.json-input :deep(textarea) {
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.parse-error {
  color: #f56c6c;
  font-size: 12px;
}
.editor-actions {
  display: flex;
  gap: 8px;
}
.editor-actions :deep(.el-button) {
  margin-left: 0;
}
</style>
