<template>
  <el-dialog
    v-model="visible"
    title="全局变量"
    width="860px"
    top="8vh"
    append-to-body
    @closed="draft = []"
  >
    <el-alert type="info" :closable="false" show-icon class="variable-help">
      <template #title>当前模板所有元素可用</template>
      <div>变量按列表顺序计算，后定义的变量可以引用前面已经计算出的变量。代码上下文为 <code>ctx = &#123; data, raw, value &#125;</code>，返回变量值。</div>
    </el-alert>

    <div class="variable-toolbar">
      <el-button size="small" type="primary" plain @click="addVariable">添加变量</el-button>
      <span class="muted">共 {{ draft.length }} 个变量；变量名不能与字段字典或已有变量重复。</span>
    </div>

    <el-table :data="draft" row-key="id" size="small" border class="variable-table">
      <el-table-column label="变量名" width="170">
        <template #default="{ row }">
          <el-input v-model="row.key" placeholder="如 patient_label" />
        </template>
      </el-table-column>
      <el-table-column label="显示名" width="150">
        <template #default="{ row }">
          <el-input v-model="row.label" placeholder="中文名称" />
        </template>
      </el-table-column>
      <el-table-column label="类型" width="130">
        <template #default="{ row }">
          <el-select v-model="row.type" style="width: 100%">
            <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column label="转换代码" min-width="280">
        <template #default="{ row }">
          <CodeEditor
            v-model="row.code"
            height="100px"
            placeholder="return ctx.data.patient_name + '先生'"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="64" align="center">
        <template #default="{ $index }">
          <el-button link type="danger" @click="removeVariable($index)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="variable-hint">
      示例：<code>return ctx.data.patient_name + '先生'</code>；list/object 类型可直接返回数组或对象，imageList 返回图片 URL 数组。
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="apply">保存变量</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { CustomVariable, FieldType } from '../core/types'
import { uid } from '../core/factory'
import { useReportTemplateStore } from '../store'
import CodeEditor from './CodeEditor.vue'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()
const store = useReportTemplateStore()
const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const draft = ref<CustomVariable[]>([])
const typeOptions: Array<{ label: string; value: FieldType }> = [
  { label: '文本', value: 'text' },
  { label: '多行文本', value: 'multiline' },
  { label: '日期', value: 'date' },
  { label: '数字', value: 'number' },
  { label: '布尔', value: 'boolean' },
  { label: '图片', value: 'image' },
  { label: '多图片', value: 'imageList' },
  { label: '列表', value: 'list' },
  { label: '对象', value: 'object' }
]

watch(
  () => visible.value,
  value => {
    if (value) {
      draft.value = JSON.parse(JSON.stringify(store.template.variables || []))
    }
  }
)

function addVariable() {
  const index = draft.value.length + 1
  draft.value.push({
    id: uid('var'),
    key: `var${index}`,
    label: `变量${index}`,
    type: 'text',
    code: ''
  })
}

function removeVariable(index: number) {
  draft.value.splice(index, 1)
}

function apply() {
  const fieldKeys = new Set(store.dictionary.fields.map(field => field.key.toLowerCase()))
  const seen = new Set<string>()
  for (const variable of draft.value) {
    const key = String(variable.key || '').trim()
    if (!key) {
      ElMessage.warning('变量名不能为空')
      return
    }
    if (!/^[^\s.{}]+$/.test(key)) {
      ElMessage.warning(`变量名「${key}」不能包含空格、点或花括号`)
      return
    }
    const lowerKey = key.toLowerCase()
    if (seen.has(lowerKey) || fieldKeys.has(lowerKey)) {
      ElMessage.warning(`变量名「${key}」与已有变量或字段重复`)
      return
    }
    seen.add(lowerKey)
    if (variable.code?.trim()) {
      try {
        new Function('ctx', `"use strict";\n${variable.code}\n`)
      } catch (error: any) {
        ElMessage.error(`变量「${key}」代码有语法错误：${error.message}`)
        return
      }
    }
  }
  const normalized = draft.value.map(variable => ({
    ...variable,
    key: variable.key.trim(),
    label: variable.label.trim() || variable.key.trim()
  }))
  const saved = store.saveCustomVariables(normalized)
  if (saved) visible.value = false
}
</script>

<style scoped lang="scss">
.variable-help {
  margin-bottom: 12px;

  code {
    padding: 1px 4px;
    border-radius: 3px;
    background: #f4f4f5;
  }
}

.variable-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.muted {
  color: #909399;
  font-size: 12px;
}

.variable-table {
  width: 100%;

  :deep(.el-table__cell) {
    vertical-align: top;
  }
}

.variable-hint {
  margin-top: 8px;
  color: #909399;
  font-size: 12px;
  line-height: 1.6;

  code {
    padding: 1px 4px;
    border-radius: 3px;
    background: #f4f4f5;
  }
}
</style>
