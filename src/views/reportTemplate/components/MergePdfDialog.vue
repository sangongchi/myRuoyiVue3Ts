<template>
  <el-dialog v-model="visible" title="合并 PDF" width="680px" append-to-body destroy-on-close>
    <div class="merge-toolbar">
      <el-button size="small" type="primary" plain @click="chooseFiles">选择 PDF 文件</el-button>
      <span class="hint">按列表顺序合并；页码范围留空表示全部，例如 1-3,5。</span>
    </div>
    <el-table :data="items" height="300" empty-text="请选择需要合并的 PDF">
      <el-table-column type="index" label="#" width="48" />
      <el-table-column prop="file.name" label="文件" min-width="180" show-overflow-tooltip />
      <el-table-column label="页码范围" width="150">
        <template #default="{ row }">
          <el-input v-model="row.range" size="small" placeholder="全部" />
        </template>
      </el-table-column>
      <el-table-column label="顺序" width="120">
        <template #default="{ $index }">
          <el-button link size="small" :disabled="$index === 0" @click="move($index, -1)">上移</el-button>
          <el-button link size="small" :disabled="$index === items.length - 1" @click="move($index, 1)">下移</el-button>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="70">
        <template #default="{ $index }">
          <el-button link type="danger" size="small" @click="items.splice($index, 1)">移除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <div class="merge-footer-line">
      <span>输出文件名</span>
      <el-input v-model="outputName" size="small" placeholder="合并结果" />
    </div>
    <input ref="fileInput" type="file" accept=".pdf,application/pdf" multiple hidden @change="onFiles" />
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" :disabled="items.length === 0" @click="submit">开始合并</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { downloadBlob, mergeServerPdfs } from '@/api/reportRender'

interface MergeItem {
  file: File
  range: string
}

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const visible = ref(props.modelValue)
const fileInput = ref<HTMLInputElement | null>(null)
const items = ref<MergeItem[]>([])
const outputName = ref('合并报告')
const submitting = ref(false)

watch(
  () => props.modelValue,
  value => {
    visible.value = value
    if (value) {
      items.value = []
      submitting.value = false
    }
  }
)
watch(visible, value => emit('update:modelValue', value))

function chooseFiles() {
  fileInput.value?.click()
}

function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || []).filter(file => file.name.toLowerCase().endsWith('.pdf'))
  files.forEach(file => items.value.push({ file, range: '' }))
  if (files.length === 0) ElMessage.warning('请选择 PDF 文件')
  input.value = ''
}

function move(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.value.length) return
  const [item] = items.value.splice(index, 1)
  items.value.splice(target, 0, item)
}

async function submit() {
  if (items.value.length === 0) return
  submitting.value = true
  try {
    const result = await mergeServerPdfs(
      items.value.map(item => item.file),
      items.value.map(item => item.range.trim()),
      outputName.value.trim() || '合并报告'
    )
    downloadBlob(result.blob, result.fileName)
    ElMessage.success('PDF 合并完成')
    visible.value = false
  } catch (error: any) {
    ElMessage.error(error.message || '合并失败')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped lang="scss">
.merge-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.hint {
  font-size: 12px;
  color: #909399;
}

.merge-footer-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  font-size: 13px;
  color: #606266;

  .el-input {
    width: 220px;
  }
}
</style>
