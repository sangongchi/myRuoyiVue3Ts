<template>
  <el-dialog v-model="visible" title="服务端模板库" width="620px" append-to-body destroy-on-close>
    <div class="template-toolbar">
      <span class="hint">模板保存在报告渲染服务的数据库中。</span>
      <el-button size="small" :loading="loading" @click="loadList">刷新</el-button>
    </div>
    <el-table v-loading="loading" :data="templates" height="360" empty-text="暂无服务端模板">
      <el-table-column prop="name" label="模板名称" min-width="200" />
      <el-table-column label="更新时间" width="170">
        <template #default="{ row }">{{ formatTime(row.updatedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="150" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click="loadTemplate(row)">加载</el-button>
          <el-button link type="danger" size="small" @click="removeTemplate(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  deleteServerTemplate,
  getServerTemplate,
  listServerTemplates,
  type ServerTemplateDetail,
  type ServerTemplateSummary
} from '@/api/reportRender'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'load', value: ServerTemplateDetail): void
}>()

const visible = ref(props.modelValue)
const loading = ref(false)
const templates = ref<ServerTemplateSummary[]>([])

watch(
  () => props.modelValue,
  value => {
    visible.value = value
    if (value) void loadList()
  }
)
watch(visible, value => emit('update:modelValue', value))

function formatTime(value: string): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function loadList() {
  loading.value = true
  try {
    templates.value = await listServerTemplates()
  } catch (error: any) {
    ElMessage.error(error.message)
  } finally {
    loading.value = false
  }
}

async function loadTemplate(row: ServerTemplateSummary) {
  try {
    const detail = await getServerTemplate(row.id)
    emit('load', detail)
    visible.value = false
  } catch (error: any) {
    ElMessage.error(error.message)
  }
}

async function removeTemplate(row: ServerTemplateSummary) {
  try {
    await ElMessageBox.confirm(`确定删除模板「${row.name}」吗？`, '删除模板', { type: 'warning' })
    await deleteServerTemplate(row.id)
    ElMessage.success('已删除')
    await loadList()
  } catch (error: any) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error?.message || '删除失败')
  }
}
</script>

<style scoped lang="scss">
.template-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.hint {
  font-size: 12px;
  color: #909399;
}
</style>
